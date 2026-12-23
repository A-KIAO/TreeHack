import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const contract = existsSync("src/contracts/index.ts")
  ? await import("../src/contracts/index.ts")
  : null;
function data() {
  assert.ok(contract, "缺少五份样例的联合校验器");
  const input = Object.fromEntries(
    ["messages", "assets", "topics", "script", "result"].map((name) => [
      name,
      JSON.parse(readFileSync("mocks/" + name + ".json", "utf8")),
    ]),
  );
  return contract.parseBundle(input);
}

test("五份样例可连成一条链，保留两段独立的讲师回答", () => {
  const { messages, assets, script, result } = data();
  assert.equal(messages.source.mode, "mock");
  assert.equal(assets.items[0].answers.length, 2);
  assert.equal(result.scriptVersion, script.version);
});
test("拒绝重复标识、无法定位的素材和跨选题引用", () => {
  for (const mutate of [
    (b: ReturnType<typeof data>) => b.messages.items.push(b.messages.items[0]),
    (b: ReturnType<typeof data>) => b.topics.items[0].assetIds.push("absent"),
    (b: ReturnType<typeof data>) => b.script.scenes[0].sourceIds.push("m08"),
    (b: ReturnType<typeof data>) =>
      b.script.scenes[0].sourceIds.push("unknown"),
    (b: ReturnType<typeof data>) => (b.script.scenes[0].narration = "   "),
  ]) {
    const b = data();
    mutate(b);
    assert.throws(
      () => contract!.parseBundle(b),
      /message|asset|scene|source|素材|引用|重复|编号|原话|narration/i,
    );
  }
});
test("拒绝被改写的原话、张冠李戴的师生回复和虚假直引", () => {
  const b = data();
  b.assets.items[0].answers[0].text = "这是未经证实的改写";
  assert.throws(() => contract!.parseBundle(b));
  const c = data();
  c.messages.items.find((x) => x.id === "m04")!.replyTo = "m03";
  assert.throws(() => contract!.parseBundle(c));
  const d = data();
  d.script.scenes.find((x) => x.kind === "quote")!.narration = "杜撰的讲师原话";
  assert.throws(() => contract!.parseBundle(d));
});
test("版本过期或成片、封面、发布单不全时拒绝成功状态", () => {
  const b = data();
  const result = {
    ...b.result,
    status: "succeeded",
    progress: 100,
    files: { video: "v.mp4", cover: "c.png", publish: "p.json" },
  };
  assert.doesNotThrow(() => contract!.parseBundle({ ...b, result }));
  assert.throws(() =>
    contract!.parseBundle({ ...b, result: { ...result, files: null } }),
  );
  assert.throws(() =>
    contract!.parseBundle({ ...b, result: { ...result, scriptVersion: 2 } }),
  );
  assert.throws(() =>
    contract!.parseBundle({
      ...b,
      result: { ...result, status: "failed", error: null },
    }),
  );
});
