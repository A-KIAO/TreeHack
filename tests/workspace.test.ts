import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const api = existsSync("src/lib/workspace.ts")
  ? await import("../src/lib/workspace.ts")
  : null;

function open(t: TestContext) {
  assert.ok(api, "需要 SQLite 草稿工作区");
  const dir = mkdtempSync(join(tmpdir(), "fde-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const db = join(dir, "test.db");
  const service = api;
  return (input: unknown = { action: "read" }) => service.workspace(input, db);
}

test("切换选题可创建独立脚本，重开数据库能恢复并选择已有版本", (t) => {
  const run = open(t);
  const first = run();
  assert.equal(first.drafts.length, 1);
  const next = run({ action: "open", topicId: "t02" });
  assert.equal(next.script.topicId, "t02");
  assert.equal(
    next.script.scenes[1].narration,
    "AI 写出来的文案总有一股机器味，怎么改？",
  );
  assert.equal(run().script.id, next.script.id);
  const old = run({ action: "open", topicId: first.script.topicId });
  assert.deepEqual(old.script, first.script);
  assert.equal(old.drafts.length, 2);
  assert.throws(() => run({ action: "open", topicId: "no" }), /选题/);
  assert.equal(run().drafts.length, 2);
});
test("改稿更新版本、重置渲染状态，另一个窗口提交旧版本会被拦截", (t) => {
  const run = open(t);
  const { script } = run();
  const edited = structuredClone(script);
  edited.scenes[0].caption = "周报能怎么写";
  const saved = run({ action: "save", script: edited });
  assert.equal(saved.script.version, 2);
  assert.equal(saved.result.scriptVersion, 2);
  assert.equal(saved.result.status, "idle");
  assert.equal(saved.result.files, null);
  assert.throws(() => run({ action: "save", script }), /版本/);
  assert.equal(run().script.scenes[0].caption, "周报能怎么写");
});
test("未修改的保存不增版本，拒绝非法原话、冒用选题和未知动作", (t) => {
  const run = open(t);
  const { script } = run();
  assert.equal(run({ action: "save", script }).script.version, 1);
  assert.throws(() =>
    run({ action: "save", script: { ...script, topicId: "t02" } }),
  );
  script.scenes[2].caption = "我没有这么说过";
  assert.throws(() => run({ action: "save", script }), /原话/);
  assert.throws(() => run({ action: "override" }));
  assert.equal(run().script.version, 1);
});
