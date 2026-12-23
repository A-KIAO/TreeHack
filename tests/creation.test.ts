import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workspace } from "../src/lib/workspace.ts";
import { parseBundle } from "../src/contracts/index.ts";
import { renderInput, videoAction } from "../src/lib/video-engine.ts";
import { POST } from "../src/app/api/create/route.ts";
import {
  cases,
  formatMaterial,
  makeScenes,
  template,
  localIdea,
} from "../src/modules/creation/studio.ts";
function setup(t: import("node:test").TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "shiju-c-"));
  const before = process.env.WORKBENCH_DB;
  const file = join(dir, "draft.sqlite");
  process.env.WORKBENCH_DB = file;
  t.after(() => {
    if (before) process.env.WORKBENCH_DB = before;
    else delete process.env.WORKBENCH_DB;
    rmSync(dir, { recursive: true, force: true });
  });
  return { file, w: workspace() };
}
const key = "test-creation-not-a-secret";
function post(data: object) {
  return POST(
    new Request("http://127.0.0.1:3000/api/create", {
      method: "POST",
      headers: {
        host: "127.0.0.1:3000",
        origin: "http://127.0.0.1:3000",
        "content-type": "application/json",
        authorization: "Bearer " + key,
      },
      body: JSON.stringify(data),
    }),
  );
}
test("案例保留双标题、五幕和原话，采纳后独立成稿，切换样例不会串来源", async (t) => {
  const { w } = setup(t);
  assert.equal(cases.length, 5);
  assert.equal(cases.filter((c) => c.plan).length, 2);
  for (const c of cases) {
    assert.equal(c.idea.variants.length, 2);
    for (const pick of [0, 1] as const) {
      const plan = c.plan ?? template(c.asset, c.idea, pick);
      const scenes = makeScenes(c.asset, plan);
      assert.equal(scenes.length, 5);
      assert.equal(scenes[2].caption, c.asset.answers[0].text);
      assert.equal(scenes[2].narration, c.asset.answers[0].text);
    }
  }
  const c = cases[0];
  const input = {
    action: "accept",
    assetId: c.asset.id,
    idea: c.idea,
    pick: 0,
    plan: c.plan,
  };
  assert.equal((await post(input)).status, 400);
  assert.equal(workspace().drafts.length, 1);
  const res = await post({ ...input, confirmed: true });
  assert.equal(res.status, 200);
  const created = await res.json();
  assert.equal(created.messages.source.platform, "shiju_excerpt");
  assert.ok(
    !created.messages.items.some((x: { role: string }) => x.role === "student"),
  );
  assert.equal(created.topics.items[0].title, "AI写得越漂亮，你就越会思考吗？");
  assert.equal(created.creation.approvedVersion, 1);
  assert.equal(created.creation.cover, "文字≠思考");
  assert.equal(created.script.scenes[2].sourceIds[0], "M01");
  assert.equal(created.script.scenes[0].sourceIds[0], "M01");
  assert.equal(created.script.scenes[2].caption.startsWith("讲师原话"), false);
  assert.deepEqual(workspace().script, created.script);
  parseBundle(created);
  const wrongSource = structuredClone(created);
  wrongSource.messages.source.platform = "demo";
  assert.throws(() => parseBundle(wrongSource), /问题与学员原话不符/);
  const fabricated = structuredClone(created.script);
  fabricated.scenes[2].caption = fabricated.scenes[2].narration = "篡改引文";
  assert.throws(
    () => workspace({ action: "save", script: fabricated }),
    /完整讲师原话/,
  );
  assert.deepEqual(workspace().script, created.script);
  const engine = renderInput(created);
  assert.equal(engine.publish?.cover_text, "文字≠思考");
  assert.equal(engine.publish.storyboard?.[0].type, "CREATIVE");
  const back = workspace({ action: "open", topicId: w.script.topicId });
  assert.deepEqual(back.script, w.script);
  assert.equal(back.messages.source.mode, "mock");
  assert.ok(!back.topics.items.find((t) => t.id === created.script.topicId));
  const changed = structuredClone(created.script);
  changed.scenes[0].narration = "换一个开场。";
  const next = workspace({ action: "save", script: changed });
  assert.equal(next.script.version, 2);
  await assert.rejects(
    videoAction({ action: "start", id: next.script.id, version: 2 }),
    /审核/,
  );
  assert.equal(
    (
      await post({
        action: "approve",
        id: next.script.id,
        version: 1,
        confirmed: true,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await post({
        action: "approve",
        id: next.script.id,
        version: 2,
        confirmed: true,
      })
    ).status,
    200,
  );
  assert.equal(workspace().creation?.approvedVersion, 2);
});
test("素材起稿仅请求所选模型，落库前拒绝改写原话、越界引用和重复标题", async (t) => {
  const { w, file } = setup(t);
  const a = w.assets.items[0];
  const idea = {
    ...localIdea(a),
    topicScores: [19, 21, 17, 13, 9, 9],
    titleScores: [22, 17, 18, 13, 9, 8],
  };
  const plan = template(a, idea, 1);
  const calls: string[] = [];
  let result: unknown = { ideas: [idea] };
  t.mock.method(
    globalThis,
    "fetch",
    async (url: unknown, init: RequestInit) => {
      calls.push(String(url));
      const body = String(init.body);
      assert.ok(
        !body.includes(key) &&
          !body.includes("学员甲") &&
          !body.includes("会议纪要"),
      );
      return Response.json({
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify(result) },
          },
        ],
        usage: { total_tokens: 123 },
      });
    },
  );
  const input = { assetId: a.id, provider: "deepseek", consent: true };
  assert.equal(
    (await post({ ...input, action: "ideas", consent: false })).status,
    400,
  );
  assert.equal(calls.length, 0);
  const choices = await post({ ...input, action: "ideas" });
  assert.equal(choices.status, 200);
  assert.equal(
    (await choices.json()).ideas[0].variants[1].title,
    idea.variants[1].title,
  );
  result = plan;
  const draft = await post({
    ...input,
    action: "plan",
    idea,
    pick: 1,
    provider: "qwen",
  });
  assert.equal(draft.status, 200);
  assert.equal((await draft.json()).plan.hook.caption, plan.hook.caption);
  assert.deepEqual(
    calls.map((x) => new URL(x).hostname),
    ["api.deepseek.com", "dashscope.aliyuncs.com"],
  );
  assert.equal(workspace().drafts.length, 1);
  const accept = {
    assetId: a.id,
    action: "accept",
    confirmed: true,
    idea,
    pick: 1,
    plan,
  };
  for (const bad of [
    { ...plan, quote: 99 },
    { ...plan, narration: "伪造直引" },
    { ...plan, hook: { ...plan.hook, sourceIds: ["m07"] } },
  ]) {
    assert.equal((await post({ ...accept, plan: bad })).status, 400);
  }
  assert.equal(
    (
      await post({
        ...accept,
        idea: { ...idea, variants: [idea.variants[0], idea.variants[0]] },
      })
    ).status,
    400,
  );
  const created = await (await post(accept)).json();
  assert.equal(created.script.scenes[2].caption, "先把上周的工作记录找出来。");
  assert.deepEqual(created.script.scenes[2].sourceIds, ["m04"]);
  assert.equal(
    created.topics.items.find(
      (v: { id: string }) => v.id === created.script.topicId,
    ).title,
    idea.variants[1].title,
  );
  assert.equal(created.drafts.length, 2);
  assert.ok(!readFileSync(file).includes(key));
  assert.ok(
    !JSON.stringify(
      formatMaterial({
        ...a,
        question: { ...a.question!, text: "联系 13800138000" },
      }),
    ).includes("13800138000"),
  );
});
