import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { POST } from "../src/app/api/rewrite/route.ts";
import type { Script } from "../src/contracts/index.ts";
import * as api from "../src/lib/rewrite.ts";
import { workspace } from "../src/lib/workspace.ts";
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
    "all",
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
  const r = await api.rewrite(key, s, "concise", "all", async (url, init) => {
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
      api.rewrite(key, sample(), "concise", "all", async () => reply(edits)),
      /返回|分镜|直引|校验/,
    );
  }
  for (const code of [401, 402, 429, 503]) {
    await assert.rejects(
      api.rewrite(
        key,
        sample(),
        "concise",
        "all",
        async () => new Response(key, { status: code }),
      ),
      (error: Error) => !error.message.includes(key) && !!error.message,
    );
  }
});
test("按幕改写只发送所选的脱敏文字，拦截越界建议，整稿也不发送讲师直引", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "shiju-scope-"));
  const original = process.env.WORKBENCH_DB;
  process.env.WORKBENCH_DB = join(temp, "case.sqlite");
  t.after(() => {
    if (original === undefined) delete process.env.WORKBENCH_DB;
    else process.env.WORKBENCH_DB = original;
    rmSync(temp, { recursive: true, force: true });
  });
  const edited = sample();
  edited.scenes[1].narration = "联系 13800138000 或 test@example.com";
  edited.scenes[4].narration = "这是讲师手改的结尾。";
  const saved = workspace({ action: "save", script: edited }).script;
  const send = (scope: unknown) =>
    POST(
      new Request("http://localhost/api/rewrite", {
        method: "POST",
        headers: {
          host: "localhost",
          "Content-Type": "application/json",
          authorization: "Bearer " + key,
        },
        body: JSON.stringify({
          id: saved.id,
          version: saved.version,
          provider: "deepseek",
          style: "spoken",
          consent: true,
          scope,
        }),
      }),
    );
  const inputs: unknown[] = [];
  let response = [{ ...edit, n: 2 }];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: unknown, init?: RequestInit) => {
      const messages = JSON.parse(String(init?.body)).messages;
      inputs.push(JSON.parse(messages[1].content));
      return reply(response);
    },
  );
  for (const invalid of [undefined, null, 0, 3, 6, 1.5, "1", "", false])
    assert.equal((await send(invalid)).status, 400);
  assert.equal(inputs.length, 0);
  const result = await send(2);
  assert.equal(result.status, 200);
  assert.deepEqual(inputs[0], [
    {
      n: 2,
      kind: "question",
      caption: saved.scenes[1].caption,
      narration: "联系 [手机号] 或 [邮箱]",
    },
  ]);
  const changed = (await result.json()).script;
  const expected = structuredClone(saved);
  expected.scenes[1].caption = edit.caption;
  expected.scenes[1].narration = edit.narration;
  assert.deepEqual(changed, expected);
  for (const invalid of [
    [edit],
    [edit, { ...edit, n: 2 }],
    [{ ...edit, n: 3 }],
  ]) {
    response = invalid;
    assert.equal((await send(2)).status, 502);
  }
  response = [edit, { ...edit, n: 4 }];
  const all = await send("all");
  assert.equal(all.status, 200);
  const data = (await all.json()).script;
  assert.equal(data.scenes[3].caption, edit.caption);
  assert.deepEqual(data.scenes[2], saved.scenes[2]);
  assert.deepEqual(
    (inputs.at(-1) as { n: number }[]).map((s) => s.n),
    [1, 2, 4, 5],
  );
  assert.ok(!JSON.stringify(inputs).includes(saved.scenes[2].narration));
  assert.deepEqual(workspace().script, saved);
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
    scope: "all",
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
