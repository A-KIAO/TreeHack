import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { workspace } from "./workspace.ts";
import {
  listWorks,
  readMedia,
  saveWork,
  type Snapshot,
  type Media,
} from "./works.ts";
import {
  initJobs,
  fileName,
  readJob,
  writeJob,
  type Job,
} from "./job-store.ts";
import { LocalError } from "./local-api.ts";
import { type Result } from "../contracts/index.ts";
import { parts, type LocalWorkspace } from "../modules/creation/studio.ts";
import { sourceLabel } from "./source-label.ts";
const legacy = process.env.WORKBENCH_LEGACY === "1";
const port = legacy ? "8765" : process.env.WORKBENCH_ENGINE_PORT || "8766";
if (!/^\d{1,5}$/.test(port)) throw Error("无效端口");
const engine = "http://127.0.0.1:" + port + "/api";
const ref = z.strictObject({
  action: z.enum(["preview", "start", "status"]),
  display: z.enum(["narration", "caption"]).default("narration"),
  id: z.string().max(100),
  version: z.int().positive(),
});
const names = ["video.mp4", "cover.png", "publish.json"];
const jobId = /^[a-f0-9]{32}$/;
const conflict = () => new LocalError("脚本版本已切换，请刷新后再试。", 409);
export function renderInput(
  w: LocalWorkspace,
  display: Snapshot["display"] = "narration",
) {
  const title = w.topics.items.find((t) => t.id === w.script.topicId)!.title;
  if ([...title].length > 36)
    throw new LocalError("视频标题最多 36 字，请先缩短选题。");
  const lines = w.script.scenes.map((s) =>
    display === "caption" ? s.caption : s.narration,
  );
  if ([...lines.join("\n")].length > 800)
    throw new LocalError("视频正文最多 800 字，请先精简。");
  const sources = selected(w).map((m) => ({
    source_id: m.id,
    speaker: m.role === "teacher" ? "讲师" : "学员",
    date: m.time.slice(0, 10),
    ...(m.speaker.match(/PDF 第 (\d+) 页/)
      ? { page: Number(m.speaker.match(/PDF 第 (\d+) 页/)![1]) }
      : {}),
  }));
  const cover_text = w.creation?.cover;
  return {
    title,
    script_id: w.script.id,
    version: w.script.version,
    display_mode: display,
    cover_text,
    theme: "editorial_warm",
    hero_style: "split",
    release_status: "internal_test_only",
    permission: "pending",
    publish: {
      cover_text,
      script_id: w.script.id,
      display_mode: display,
      scene_sources: w.script.scenes.map(({ id, sourceIds }) => ({
        sceneId: id,
        messageIds: sourceIds,
      })),
      ...(w.creation
        ? {
            storyboard: w.script.scenes.map((s, i) => ({
              scene: s.id,
              type: parts[i].type,
              planned_seconds: parts[i].time,
              visual: w.creation!.visuals[i],
              caption: s.caption,
              source_ids: s.sourceIds,
            })),
          }
        : {}),
    },
    scenes: w.script.scenes.map((s, i) => ({
      ...s,
      text_kind:
        s.kind === "quote" ? "QUOTE" : w.creation ? parts[i].type : "CREATIVE",
    })),
    sources,
  };
}
function selected(w: LocalWorkspace) {
  const ids = new Set(w.script.scenes.flatMap((s) => s.sourceIds));
  return w.messages.items.filter((m) => ids.has(m.id));
}
async function call(path: string, send: typeof fetch, init: RequestInit = {}) {
  try {
    return await send(engine + path, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new LocalError(
      "无法连接本机视频引擎，请运行 npm run engine 后重试。",
      503,
    );
  }
}
async function json(path: string, send: typeof fetch, input?: unknown) {
  const res = await call(
    path,
    send,
    input
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        }
      : {},
  );
  if (!res.ok)
    throw new LocalError(
      res.status === 400
        ? "视频文案不符合要求，请检查长度，0.5 版拆句后最多 32 句。"
        : res.status === 429
          ? "渲染队列已满，请稍后再试。"
          : "视频引擎未能接收任务，请检查运行状态。",
      res.status === 400 ? 400 : 502,
    );
  return await res.json();
}
async function requireLocalEngine(send: typeof fetch) {
  const health = await json("/health", send);
  if (
    health.service !== "shiju-motion" ||
    health.ok !== true ||
    health.shared !== false ||
    health.auth_required !== false
  )
    throw new LocalError("请启动本机模式的拾句视频引擎。");
  if (health.version !== (legacy ? "0.3" : "0.5"))
    throw new LocalError("引擎版本不匹配，请检查启动目录。");
}
const previewSchema = z.object({
  duration: z.number().positive(),
  shots: z
    .array(z.object({ text: z.string(), mode: z.string() }))
    .min(1)
    .max(33),
});
const starts = new Set<string>();
function failed(j: Job, why: string): Job {
  return {
    ...j,
    finished: Date.now(),
    result: {
      ...j.result,
      status: "failed",
      progress: 0,
      files: null,
      error: why,
    },
  };
}
async function poll(
  job: Job,
  send: typeof fetch,
): Promise<{ next: Job; media?: Media }> {
  const reject = (why: string) => ({ next: failed(job, why) });
  const path = "/jobs/" + job.task;
  const res = await call(path, send);
  if (res.status === 404) return reject("引擎中的任务已过期，请重新生成。");
  if (!res.ok) throw new LocalError("引擎状态暂不可用，请稍后重试。", 502);
  const state = await res.json();
  if (state.task_id !== job.task) return reject("视频任务编号不匹配。");
  if (state.status === "failed")
    return reject("引擎渲染失败，请检查本机环境和渲染日志。");
  if (state.status === "queued" || state.status === "rendering") {
    const progress =
      state.status === "queued"
        ? 0
        : Math.max(0, Math.min(99, Math.round(Number(state.progress) || 0)));
    return {
      next: {
        ...job,
        result: { ...job.result, status: state.status, progress },
      },
    };
  }
  if (
    state.status !== "completed" ||
    state.version !== job.result.scriptVersion ||
    (!legacy &&
      (state.scriptId !== job.result.scriptId ||
        state.scriptVersion !== job.result.scriptVersion)) ||
    state.progress !== 100
  )
    return reject("成片状态或脚本版本不符，请核对。");
  const [video, cover, publish] = names.map((name) => path + "/" + name);
  if (
    [state.video_url, state.cover_url, state.publish_url].some(
      (url, i) => url !== "/api" + path + "/" + names[i],
    )
  )
    return reject("视频引擎返回的文件位置不匹配。");
  const [v, c, p] = await Promise.all([
    call(video, send),
    call(cover, send),
    call(publish, send),
  ]);
  if (
    !v.ok ||
    !c.ok ||
    !p.ok ||
    !(Number(v.headers.get("content-length")) > 0) ||
    !(Number(c.headers.get("content-length")) > 0) ||
    !v.headers.get("content-type")?.startsWith("video/mp4") ||
    !c.headers.get("content-type")?.startsWith("image/png")
  )
    return reject("视频、封面或发布单缺失，无法完成交付。");
  const sheet = await p.json().catch(() => null);
  if (
    sheet?.version !== job.result.scriptVersion ||
    (!legacy && sheet?.scriptId !== job.result.scriptId) ||
    sheet.video !== "video.mp4" ||
    sheet.cover !== "cover.png"
  )
    return reject("发布单版本或文件不匹配。");
  const [mp4, png] = await Promise.all([v.arrayBuffer(), c.arrayBuffer()]);
  const media = {
    video: Buffer.from(mp4),
    cover: Buffer.from(png),
    publish: Buffer.from(JSON.stringify(sheet, null, 2)),
  };
  if (
    media.video.length !== Number(v.headers.get("content-length")) ||
    media.cover.length !== Number(c.headers.get("content-length")) ||
    media.video.toString("ascii", 4, 8) !== "ftyp" ||
    !media.cover
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return reject("下载的成片或封面不完整，请重新生成。");
  const root = "/api/video/" + job.task + "/";
  return {
    media,
    next: {
      ...job,
      finished: job.finished ?? Date.now(),
      seconds: typeof state.duration === "number" ? state.duration : undefined,
      renderSeconds:
        typeof state.render_time === "number" ? state.render_time : undefined,
      result: {
        ...job.result,
        status: "succeeded",
        progress: 100,
        error: null,
        files: {
          video: root + names[0],
          cover: root + names[1],
          publish: root + names[2],
        },
      },
    },
  };
}
export type VideoReply = {
  result: Result;
  plan?: z.infer<typeof previewSchema>;
  seconds?: number;
  renderSeconds?: number;
  elapsedMs?: number;
};
export async function videoAction(
  input: unknown,
  file = fileName(),
  send: typeof fetch = fetch,
): Promise<VideoReply> {
  const v = ref.safeParse(input);
  if (!v.success) throw new LocalError("视频请求无效。");
  const { action, id, version, display } = v.data;
  if (legacy && display === "caption" && action !== "status")
    throw new LocalError("旧引擎仅支持按旁白显示，请选择旁白模式。");
  const load = () => {
    const w = workspace(undefined, file);
    if (w.script.id !== id || w.script.version !== version) throw conflict();
    return w;
  };
  const w = load();
  if (
    action === "start" &&
    w.creation &&
    w.creation.approvedVersion !== version
  )
    throw new LocalError("请先审核当前版本的脚本。", 409);
  if (action === "preview") {
    await requireLocalEngine(send);
    const preview = await json("/preview", send, renderInput(w, display));
    if (
      !legacy &&
      (preview.scriptId !== id || preview.scriptVersion !== version)
    )
      throw conflict();
    const plan = previewSchema.parse(preview);
    load();
    return { result: w.result, plan };
  }
  const db = new DatabaseSync(file, { timeout: 3000 });
  const lock = JSON.stringify([file, id, version]);
  let locked = false;
  try {
    let job = readJob(db, w.script);
    const previous = job?.task;
    if (action === "start") {
      if (job && ["queued", "rendering"].includes(job.result.status))
        return { result: job.result };
      if (starts.has(lock)) throw new LocalError("任务正在提交。", 409);
      starts.add(lock);
      locked = true;
      const payload = renderInput(w, display);
      await requireLocalEngine(send);
      const started = Date.now();
      const ack = await json("/jobs", send, payload);
      if (
        typeof ack.task_id !== "string" ||
        !jobId.test(ack.task_id) ||
        ack.status !== "queued"
      )
        throw new LocalError("引擎返回的任务编号无效。", 502);
      job = {
        task: ack.task_id,
        snapshot: {
          title: payload.title,
          script: w.script,
          origin:
            w.messages.source.groupName +
            (w.batchId
              ? " · " +
                sourceLabel(w.messages.source) +
                " " +
                w.batchId.slice(0, 8)
              : ""),
          display,
          sources: selected(w),
        },
        started,
        result: {
          schemaVersion: 1,
          scriptId: id,
          scriptVersion: version,
          status: "queued",
          progress: 0,
          error: null,
          files: null,
        },
      };
    } else {
      if (!job) return { result: w.result };
      if (!job.finished) job = await advance(db, job, send);
    }
    load();
    const latest = readJob(db, w.script);
    if (latest?.task !== previous) throw conflict();
    if (action === "status" && latest?.finished && !job.finished)
      return { result: latest.result };
    if (action === "start") writeJob(db, job);
    return {
      result: job.result,
      seconds: job.seconds,
      renderSeconds: job.renderSeconds,
      elapsedMs: (job.finished ?? Date.now()) - job.started,
    };
  } finally {
    if (locked) starts.delete(lock);
    db.close();
  }
}
async function advance(db: DatabaseSync, job: Job, send: typeof fetch) {
  if (job.finished) return job;
  const { next, media } = await poll(job, send);
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare("SELECT body FROM renders WHERE task=?")
      .get(job.task);
    if (!row) throw conflict();
    const existing: Job = JSON.parse(String(row.body));
    if (existing.finished) return existing;
    if (next.result.files && media && next.snapshot) {
      saveWork(
        db,
        {
          ...next.snapshot,
          finished: next.finished!,
          task: next.task,
          seconds: next.seconds,
          files: next.result.files,
        },
        media,
      );
    }
    writeJob(db, next);
    db.exec("COMMIT");
    return next;
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
}
export async function videoHistory(
  file = fileName(),
  send: typeof fetch = fetch,
) {
  const db = new DatabaseSync(file, { timeout: 3000 });
  try {
    initJobs(db);
    const pending = db
      .prepare(
        "SELECT body FROM renders WHERE json_extract(body,'$.result.status') IN ('queued','rendering') AND json_extract(body,'$.snapshot') IS NOT NULL ORDER BY started DESC LIMIT 10",
      )
      .all();
    for (const row of pending) {
      try {
        await advance(db, JSON.parse(String(row.body)), send);
      } catch (e) {
        if (!(e instanceof LocalError && e.status === 503)) throw e;
        break;
      }
    }
    return listWorks(db);
  } finally {
    db.close();
  }
}
export async function videoFile(
  task: string,
  name: string,
  request: Request,
  file = fileName(),
) {
  const db = new DatabaseSync(file, { timeout: 3000 });
  try {
    initJobs(db);
    return readMedia(db, task, name, request);
  } finally {
    db.close();
  }
}
