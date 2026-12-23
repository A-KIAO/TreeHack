import { test } from "node:test";
import assert from "node:assert/strict";
import { previewWorkspace } from "../src/preview/store.ts";
import { readFileSync } from "node:fs";
import { parseBundle } from "../src/contracts/index.ts";
const base = parseBundle(
  Object.fromEntries(
    ["messages", "assets", "topics", "script", "result"].map((k) => [
      k,
      JSON.parse(readFileSync("mocks/" + k + ".json", "utf8")),
    ]),
  ),
);
function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
  };
}
test("预览仅存当前浏览器，重开能恢复，拒绝覆盖旧版本", () => {
  const local = memory(),
    other = memory();
  const first = previewWorkspace(base, local);
  const script = structuredClone(first.script);
  script.scenes[0].caption = "仅当前浏览器可见";
  const saved = previewWorkspace(base, local, { action: "save", script });
  assert.equal(saved.script.version, 2);
  assert.equal(saved.result.scriptVersion, 2);
  assert.deepEqual(previewWorkspace(base, local), saved);
  assert.deepEqual(previewWorkspace(base, other).script, base.script);
  assert.throws(
    () => previewWorkspace(base, local, { action: "save", script }),
    /版本/,
  );
  const next = previewWorkspace(base, local, {
    action: "open",
    topicId: "t02",
  });
  assert.equal(next.drafts.length, 2);
  assert.equal(previewWorkspace(base, local).script.topicId, "t02");
  assert.deepEqual(
    previewWorkspace(base, local, { action: "open", topicId: script.topicId })
      .script,
    saved.script,
  );
});
test("预览不加载真实来源，不接受改写的直引，失败不落盘", () => {
  const local = memory();
  const real = structuredClone(base);
  real.messages.source.mode = "sync";
  assert.throws(() => previewWorkspace(real, local), /模拟/);
  const script = structuredClone(base.script);
  script.scenes[2].caption = "改写后的引文";
  assert.throws(
    () => previewWorkspace(base, local, { action: "save", script }),
    /直引/,
  );
  assert.deepEqual(previewWorkspace(base, local).script, base.script);
  assert.throws(
    () => previewWorkspace(base, local, { action: "open", topicId: "missing" }),
    /选题/,
  );
});
