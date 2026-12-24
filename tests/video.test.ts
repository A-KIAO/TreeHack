import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { workspace } from "../src/lib/workspace.ts";
import * as api from "../src/lib/video-engine.ts";
import { POST } from "../src/app/api/video/route.ts";
const task = "91bd29c5a0d1400c80b721508e992b81";
function engine(
  version = 1,
  missing = false,
  mismatch = "",
  key = task,
  id = "s-t01",
) {
  const base = "/api/jobs/" + key + "/";
  const scriptId = id;
  const completed = {
    status: "completed",
    scriptId: mismatch === "task" ? "wrong" : scriptId,
    scriptVersion: version,
    task_id: key,
    version,
    progress: 100,
    duration: 34.1,
    render_time: 12,
    video_url: base + "video.mp4",
    cover_url: base + "cover.png",
    publish_url: base + "publish.json",
  };
  return async (url: string | URL | Request, opts?: RequestInit) => {
    const dest = new URL(String(url));
    assert.equal(dest.hostname, "127.0.0.1");
    if (dest.pathname === "/api/jobs") {
      return Response.json(
        { status: "queued", progress: 0, task_id: key },
        { status: 202 },
      );
    }
    if (dest.pathname === "/api/preview")
      return Response.json({
        shots: [{ text: "标题", mode: "title" }],
        duration: 34.1,
      });
    if (dest.pathname === "/api/health")
      return Response.json({
        ok: true,
        service: "shiju-motion",
        version: "0.5",
        shared: false,
        auth_required: false,
      });
    if (dest.pathname === base.slice(0, -1)) return Response.json(completed);
    if (missing && dest.pathname.endsWith("cover.png"))
      return new Response(null, { status: 404 });
    const sample = new Uint8Array(
      dest.pathname.endsWith("mp4")
        ? [0, 0, 0, 12, 102, 116, 121, 112, 1, 2, 3, 4]
        : [137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4],
    );
    if (dest.pathname.endsWith("publish.json"))
      return Response.json({
        version,
        scriptId: mismatch === "sheet" ? "other" : scriptId,
        video: "video.mp4",
        cover: "cover.png",
      });
    return new Response(sample, {
      headers: {
        "Content-Length": "12",
        "Content-Type": dest.pathname.endsWith("mp4")
          ? "video/mp4"
          : "image/png",
      },
    });
  };
}
const settings = { theme: "swiss_archive", resolution: "1080p", bgm: false };
function modern(bad = "") {
  let payload: any;
  const send: typeof fetch = async (url, init) => {
    const path = new URL(String(url)).pathname;
    const res = await engine()(url, init);
    if (path.endsWith("/health"))
      return Response.json({ ...(await res.json()), version: "0.7" });
    if (init?.body) payload = JSON.parse(String(init.body));
    if (path.endsWith("/preview"))
      return Response.json({
        ...(await res.json()),
        scriptId: payload.script_id,
        scriptVersion: payload.version,
        theme: payload.theme,
        display_mode: payload.display_mode,
      });
    if (path.endsWith("/" + task))
      return Response.json({
        ...(await res.json()),
        width: bad === "size" ? 720 : 1080,
        height: 1920,
        theme: payload.theme,
        include_bgm: bad === "audio",
        voiceover: false,
        contact_sheet_url: "/api/jobs/" + task + "/contact_sheet.png",
        qa: {
          status: "warn",
          shots_checked: 3,
          static_shots: [1],
          contact_sheet: "contact_sheet.png",
        },
      });
    if (path.endsWith("/publish.json"))
      return Response.json({
        ...(await res.json()),
        ...payload.publish,
        permission: "pending",
        release_status: "internal_test_only",
        contact_sheet: "contact_sheet.png",
        sources: bad === "source" ? [] : payload.sources,
      });
    if (path.endsWith("/contact_sheet.png") && bad === "image")
      return new Response("invalid", {
        headers: { "Content-Type": "image/png", "Content-Length": "7" },
      });
    return res;
  };
  return { send, body: () => payload };
}
test("0.7 预览与成片使用相同配置，分镜总览和警告离线可查", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "motion07-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const file = join(temp, "work.sqlite");
  const { id, version } = workspace(undefined, file).script;
  const mock = modern();
  const run = (action: string) =>
    api.videoAction(
      { action, id, version, display: "caption", settings },
      file,
      mock.send,
    );
  assert.equal(
    (
      await api.videoAction(
        { action: "status", probe: true, id, version },
        file,
        mock.send,
      )
    ).engineVersion,
    "0.7",
  );
  assert.ok((await run("preview")).plan);
  const plan = mock.body();
  assert.equal(plan.theme, settings.theme);
  assert.equal(plan.resolution, "1080p");
  assert.equal(plan.include_bgm, false);
  assert.equal(plan.voiceover, false);
  await run("start");
  assert.deepEqual(mock.body(), plan);
  assert.equal((await run("status")).result.status, "succeeded");
  const [work] = await api.videoHistory(file);
  assert.deepEqual(work.settings, settings);
  assert.deepEqual(work.review?.static_shots, [1]);
  const read = (name: string) =>
    api.videoFile(task, name, new Request("http://localhost/"), file);
  assert.equal(
    (await read("contact_sheet.png")).headers.get("content-type"),
    "image/png",
  );
  const sheet = await (await read("publish.json")).json();
  assert.deepEqual(sheet.render_settings, settings);
  assert.equal(sheet.qa.status, "warn");
});
test("0.7 拒收错误尺寸、声音、来源和损坏的分镜总览", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "motion07-bad-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  for (const issue of ["size", "audio", "source", "image"]) {
    const file = join(temp, issue + ".sqlite");
    const { id, version } = workspace(undefined, file).script;
    const { send } = modern(issue);
    await api.videoAction(
      { action: "start", id, version, settings },
      file,
      send,
    );
    assert.equal(
      (await api.videoAction({ action: "status", id, version }, file, send))
        .result.status,
      "failed",
      issue,
    );
    assert.equal((await api.videoHistory(file)).length, 0);
  }
});
test("切回旧引擎后拒绝新选项，禁止夹带配音请求和未知主题", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "motion05-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const file = join(temp, "work.sqlite");
  const { id, version } = workspace(undefined, file).script;
  const run = (s: unknown) =>
    api.videoAction(
      { action: "start", id, version, settings: s },
      file,
      engine(),
    );
  await assert.rejects(run(settings), /0\.7/);
  await assert.rejects(run({ ...settings, voiceover: true }), /请求无效/);
  await assert.rejects(run({ ...settings, theme: "other" }), /请求无效/);
});
test("预览和生成都先检查服务，避免把脚本送入共享引擎", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "shiju-local-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const file = join(temp, "draft.sqlite");
  const { id, version } = workspace(undefined, file).script;
  for (const action of ["preview", "start"]) {
    const endpoints: string[] = [];
    await assert.rejects(
      api.videoAction({ action, id, version }, file, async (url) => {
        endpoints.push(new URL(String(url)).pathname);
        return Response.json({
          ok: true,
          service: "shiju-motion",
          shared: true,
          auth_required: false,
        });
      }),
      /本机模式/,
    );
    assert.deepEqual(endpoints, ["/api/health"]);
  }
});
test("提交时补标题、绑定脚本版本，三项齐全才能下载，改稿后当前任务重置", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "shiju-videos-"));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const file = join(temp, "draft.sqlite");
  const s = workspace(undefined, file).script;
  const run = (action: string) =>
    api.videoAction({ action, id: s.id, version: s.version }, file, engine());
  const q = await run("start");
  assert.equal(q.result.status, "queued");
  assert.equal(workspace(undefined, file).result.status, "queued");
  const done = await run("status");
  assert.equal(done.result.status, "succeeded");
  assert.match(done.result.files!.video, /^\/api\/video\//);
  assert.equal(workspace(undefined, file).result.status, "succeeded");
  s.scenes[0].caption = "新版本";
  assert.equal(
    workspace({ action: "save", script: s }, file).result.status,
    "idle",
  );
  await assert.rejects(run("status"), /版本/);
});
test("错脚本、错误版本、缺封面均不能标为完成", async (t) => {
  for (const remote of [
    engine(2),
    engine(1, true),
    engine(1, false, "task"),
    engine(1, false, "sheet"),
  ]) {
    const temp = mkdtempSync(join(tmpdir(), "shiju-bad-"));
    t.after(() => rmSync(temp, { recursive: true, force: true }));
    const file = join(temp, "draft.sqlite");
    const { id, version } = workspace(undefined, file).script;
    await api.videoAction({ action: "start", id, version }, file, remote);
    const state = await api.videoAction(
      { action: "status", id, version },
      file,
      remote,
    );
    assert.equal(state.result.status, "failed");
    assert.equal(state.result.files, null);
  }
});

test("0.5 按指定模式只发送所选来源，直引保留，未授权的来源不会出现在发布单", (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "shiju-input-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const data = workspace(undefined, join(tmp, "sandbox.db"));
  const x = api.renderInput(data, "caption");
  assert.equal(x.script_id, "s-t01");
  assert.equal(x.display_mode, "caption");
  assert.equal(x.scenes[2].text_kind, "QUOTE");
  assert.equal(x.scenes[2].narration, "先把上周的工作记录找出来。");
  assert.deepEqual(
    x.sources.map((s) => s.source_id),
    ["m02", "m04", "m05"],
  );
  assert.equal(x.publish.scene_sources[2].sceneId, "f03");
  assert.equal(x.publish.display_mode, "caption");
  assert.equal(x.release_status, "internal_test_only");
});
test("两个版本重开后仍能独立播放和查出处，越界、未知文件与其他工作区不可读", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "shiju-archive-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const file = join(tmp, "draft.sqlite");
  const s = workspace(undefined, file).script;
  for (const version of [1, 2]) {
    const send = engine(
      version,
      false,
      "",
      version === 1 ? task : "c".repeat(32),
    );
    for (const action of ["start", "status"])
      await api.videoAction({ action, id: s.id, version }, file, send);
    if (version === 1) {
      s.scenes[0].caption = "换稿第二版";
      workspace({ action: "save", script: s }, file);
    }
  }
  const records = await api.videoHistory(file);
  assert.deepEqual(
    records.map((x) => x.script.version),
    [2, 1],
  );
  assert.equal(records[1].script.scenes[0].caption, "周报难写，缺的是工具吗？");
  assert.equal(records[0].script.scenes[0].caption, "换稿第二版");
  assert.deepEqual(
    records[1].sources.map((m) => m.id),
    ["m02", "m04", "m05"],
  );
  const get = (range: string, name = "video.mp4", db = file, method = "GET") =>
    api.videoFile(
      task,
      name,
      new Request("http://localhost/x?download=1", {
        method,
        headers: { range },
      }),
      db,
    );
  const part = await get("bytes=4-7");
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 4-7/12");
  assert.equal(await part.text(), "ftyp");
  assert.equal((await get("bytes=500-")).status, 416);
  assert.equal((await get("bytes=-3")).headers.get("content-length"), "3");
  assert.equal((await get("", "cover.png", file, "HEAD")).body, null);
  const sheet = await get("", "publish.json");
  assert.equal((await sheet.json()).version, 1);
  assert.match(sheet.headers.get("content-disposition")!, /s-t01-v1/);
  await assert.rejects(get("", "other.json"));
  const other = join(tmp, "other.sqlite");
  workspace(undefined, other);
  await assert.rejects(get("", "video.mp4", other));
});
test("发布文案按成片单独保存和核对，过期写入、串版、伪造权限均拒绝，下载同版发布单", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "shiju-publish-"));
  const file = join(tmp, "publish.sqlite");
  const previous = process.env.WORKBENCH_DB;
  process.env.WORKBENCH_DB = file;
  t.after(() => {
    if (previous === undefined) delete process.env.WORKBENCH_DB;
    else process.env.WORKBENCH_DB = previous;
    rmSync(tmp, { recursive: true, force: true });
  });
  const script = workspace().script;
  const other = "c".repeat(32);
  for (const key of [task, other]) {
    const send = engine(1, false, "", key);
    for (const action of ["start", "status"])
      await api.videoAction({ action, id: script.id, version: 1 }, file, send);
  }
  const history = await api.videoHistory(file);
  assert.equal(history.length, 2);
  const item = history.find((w) => w.task === task)!;
  assert.ok(item.publication?.title);
  assert.ok(
    item.publication.description &&
      item.publication.pinned_comment &&
      item.publication.tags.length,
  );
  assert.equal(item.publication.revision, 0);
  const copy = {
    platform: "小红书",
    title: "两步写完周报",
    description: "先列记录，再梳理结果。",
    tags: ["职场", "周报"],
    pinned_comment: "你会从哪一步开始？",
  };
  const submission = {
    action: "publication",
    task,
    scriptId: script.id,
    version: script.version,
    revision: 0,
    ready: false,
    copy,
  };
  const send = (changes: object = {}, origin = "http://localhost") =>
    POST(
      new Request("http://localhost/api/video", {
        method: "POST",
        headers: {
          host: "localhost",
          origin,
          "content-type": "application/json",
        },
        body: JSON.stringify({ ...submission, ...changes }),
      }),
    );
  assert.equal((await send({}, "https://example.org")).status, 403);
  assert.equal((await send({ task: "a".repeat(32) })).status, 404);
  assert.equal((await send({ version: 2 })).status, 409);
  assert.equal((await send({ scriptId: "wrong" })).status, 409);
  assert.equal(
    (await send({ copy: { ...copy, permission: "granted" } })).status,
    400,
  );
  assert.equal(
    (await send({ ready: true, copy: { ...copy, title: " " } })).status,
    400,
  );
  const save = await send();
  assert.equal(save.status, 200);
  assert.equal((await save.json()).revision, 1);
  assert.equal((await send()).status, 409);
  assert.equal((await send({ revision: 1, ready: true })).status, 200);
  const fresh = await api.videoHistory(file);
  assert.equal(fresh.find((w) => w.task === other)?.publication.revision, 0);
  const updated = fresh.find((w) => w.task === task)!;
  assert.equal(updated.publication.ready, true);
  assert.equal(updated.publication.revision, 2);
  assert.deepEqual(updated.script, script);
  assert.deepEqual(updated.sources, item.sources);
  assert.deepEqual(workspace().script, script);
  const download = async (name: string, method = "GET", range = "") =>
    api.videoFile(
      task,
      name,
      new Request("http://localhost/x?download=1", {
        method,
        headers: { range },
      }),
      file,
    );
  const result = await download("publish.json");
  const bytes = Buffer.from(await result.arrayBuffer());
  const sheet = JSON.parse(bytes.toString());
  assert.equal(sheet.title, copy.title);
  assert.deepEqual(sheet.tags, copy.tags);
  assert.equal(sheet.pinned_comment, copy.pinned_comment);
  assert.equal(sheet.taskId, task);
  assert.equal(sheet.version, 1);
  assert.equal(sheet.scriptId, script.id);
  assert.equal(sheet.copy_reviewed, true);
  assert.ok(!JSON.stringify(sheet).includes("已发布"));
  for (const [key, name] of [
    ["video", "video.mp4"],
    ["cover", "cover.png"],
  ]) {
    const file = await download(name, "HEAD");
    assert.ok(
      file.headers
        .get("content-disposition")
        ?.includes(sheet.download_files[key]),
    );
  }
  assert.equal(
    Number(
      (await download("publish.json", "HEAD")).headers.get("content-length"),
    ),
    bytes.length,
  );
  assert.deepEqual(
    Buffer.from(
      await (await download("publish.json", "GET", "bytes=5-23")).arrayBuffer(),
    ),
    bytes.subarray(5, 24),
  );
  assert.equal(
    (await send({ revision: 2, copy: { ...copy, title: "再次编辑" } })).status,
    200,
  );
  assert.equal(
    (await (await download("publish.json")).json()).copy_reviewed,
    false,
  );
});
test("排队期间切换到新选题，原任务仍可归档且不能覆盖新题", async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), "shiju-queue-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const file = join(tmp, "draft.sqlite");
  const s = workspace(undefined, file).script;
  await api.videoAction(
    { action: "start", id: s.id, version: 1 },
    file,
    engine(),
  );
  workspace({ action: "open", topicId: "t02" }, file);
  const history = await api.videoHistory(file, engine());
  assert.equal(history[0].script.id, "s-t01");
  assert.equal(workspace(undefined, file).result.status, "idle");
});
