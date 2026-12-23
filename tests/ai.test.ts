import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { POST } from "../src/app/api/rewrite/route.ts";
import type { Script } from "../src/contracts/index.ts";
import * as api from "../src/lib/rewrite.ts";
const sample = () =>
  JSON.parse(readFileSync("mocks/script.json", "utf8")) as Script;
const key = "example-not-a-real-test-password";
const reply = (edits: unknown) =>
  Response.json({
    choices: [
      {
        finish_reason: "stop",
        message: { content: JSON.stringify({ edits }) },
      },
    ],
    usage: { prompt_tokens: 131, completion_tokens: 31, total_tokens: 162 },
  });
const edit = {
  n: 1,
  caption: "从周报说起",
  narration: "今天先打开你的工作记录。",
};
test("选千问只请求百炼北京地址，使用非思考模式且不转给其他供应商", async () => {
  let attempts = 0;
  const result = await api.rewrite(
    key,
    sample(),
    "spoken",
    async (url, init) => {
      attempts++;
      assert.equal(
        String(url),
        "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
      );
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model, "qwen-plus");
      assert.equal(body.enable_thinking, false);
      assert.equal(body.thinking, undefined);
      return reply([edit]);
    },
    "qwen",
  );
  assert.equal(attempts, 1);
  assert.equal(result.model, "qwen-plus");
});
test("只提交已确认的脱敏分镜，锁住编号、原话和来源，结果不直接保存", async () => {
  const s = sample();
  s.scenes[0].caption = "联系 13800138000 或 test@example.com";
  const r = await api.rewrite(key, s, "concise", async (url, init) => {
    assert.equal(String(url), "https://api.deepseek.com/chat/completions");
    assert.equal(init?.redirect, "error");
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer " + key,
    );
    const body = String(init?.body);
    for (const value of [
      key,
      "test@example.com",
      "13800138000",
      "sourceIds",
      "学员甲",
      "groupId",
    ])
      assert.ok(!body.includes(value));
    assert.equal(JSON.parse(body).model, "deepseek-flash");
    return reply([edit]);
  });
  assert.equal(r.script.scenes[0].caption, edit.caption);
  assert.deepEqual(r.script.scenes[2], s.scenes[2]);
  assert.deepEqual(r.script.scenes[0].sourceIds, s.scenes[0].sourceIds);
  assert.equal(r.tokens, 162);
  assert.equal(r.script.version, s.version);
  assert.notEqual(s.scenes[0].caption, edit.caption);
  assert.ok(!JSON.stringify(r).includes(key));
});
test("模型不能改写直引、编造分镜、夹带密钥或返回空内容", async () => {
  for (const edits of [
    [{ ...edit, n: 3 }],
    [{ ...edit, n: 89 }],
    [edit, edit],
    [{ ...edit, caption: key }],
    [],
  ]) {
    await assert.rejects(
      api.rewrite(key, sample(), "concise", async () => reply(edits)),
      /返回|分镜|直引|校验/,
    );
  }
  for (const code of [401, 402, 429, 503]) {
    await assert.rejects(
      api.rewrite(
        key,
        sample(),
        "concise",
        async () => new Response(key, { status: code }),
      ),
      (error: Error) => !error.message.includes(key) && !!error.message,
    );
  }
});
test("本机接口拒绝跨站、未同意及过期版本。成功和失败只保留统计数据", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "shiju-rewrite-"));
  const file = join(temp, "case.sqlite");
  const original = process.env.WORKBENCH_DB;
  process.env.WORKBENCH_DB = file;
  t.after(() => {
    if (original === undefined) delete process.env.WORKBENCH_DB;
    else process.env.WORKBENCH_DB = original;
    rmSync(temp, { recursive: true, force: true });
  });
  const origin = "http://127.0.0.1:3000";
  const input = {
    id: sample().id,
    version: 1,
    consent: true,
    style: "spoken",
    provider: "qwen",
  };
  const send = (data: object, from = origin) =>
    POST(
      new Request(origin + "/api/rewrite", {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          origin: from,
          "Content-Type": "application/json",
          authorization: "Bearer " + key,
        },
        body: JSON.stringify(data),
      }),
    );
  const mock = t.mock.method(globalThis, "fetch", async () => reply([edit]));
  assert.equal((await send(input, "https://example.com")).status, 403);
  assert.equal((await send({ ...input, consent: false })).status, 400);
  assert.equal((await send({ ...input, version: 2 })).status, 409);
  assert.equal(mock.mock.callCount(), 0);
  assert.equal((await send(input)).status, 200);
  mock.mock.mockImplementation(async () => new Response(key, { status: 401 }));
  const err = await send(input);
  assert.equal(err.status, 401);
  assert.ok(!(await err.text()).includes(key));
  assert.equal(mock.mock.callCount(), 2);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const entries = db
      .prepare(
        "SELECT op,code,tokens FROM metrics WHERE code IN (200,401) ORDER BY rowid",
      )
      .all()
      .map((row) => ({ ...row }));
    assert.deepEqual(entries, [
      { op: "qwen-plus", code: 200, tokens: 162 },
      { op: "qwen-plus", code: 401, tokens: null },
    ]);
    assert.ok(!readFileSync(file).includes(key));
    assert.ok(!readFileSync(file).includes(edit.narration));
  } finally {
    db.close();
  }
});
