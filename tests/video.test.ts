import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { workspace } from "../src/lib/workspace.ts";
import * as api from "../src/lib/video-engine.ts";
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
