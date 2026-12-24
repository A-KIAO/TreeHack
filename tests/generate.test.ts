import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generate } from "../src/modules/creation/generate.ts";
import type { Asset } from "../src/contracts/index.ts";

const asset = (
  JSON.parse(readFileSync("mocks/assets.json", "utf8")) as {
    items: Asset[];
  }
).items[0];

function reply(value: unknown) {
  return new Response(
    JSON.stringify({
      choices: [
        {
          finish_reason: "stop",
          message: { content: JSON.stringify(value) },
        },
      ],
      usage: { total_tokens: 8 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function stub(t: TestContext, value: unknown) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => reply(value);
  t.after(() => {
    globalThis.fetch = original;
  });
}

test("模型认为素材不适合时不冒充内容违规，给出换素材提示", async (t) => {
  stub(t, { ideas: [] });
  await assert.rejects(
    generate(asset, { action: "ideas" }, "deepseek", "test-key-12345"),
    (e: Error & { status?: number }) =>
      e.status === 502 &&
      /模型没有给出可用选题/.test(e.message) &&
      /不适合创作/.test(e.message) &&
      /原稿未变/.test(e.message) &&
      !/不合规|不符合创作规范/.test(e.message),
  );
});

test("模型输出格式无效时如实提示格式问题", async (t) => {
  stub(t, { ideas: "not-an-array" });
  await assert.rejects(
    generate(asset, { action: "ideas" }, "deepseek", "test-key-12345"),
    (e: Error & { status?: number }) =>
      e.status === 502 && /没有返回可用的选题格式/.test(e.message),
  );
});
