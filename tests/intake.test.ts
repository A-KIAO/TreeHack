import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseBundle, type Asset } from "../src/contracts/index.ts";
import { workspace } from "../src/lib/workspace.ts";
import {
  formatMaterial,
  localIdea,
  template,
} from "../src/modules/creation/studio.ts";
import { renderInput } from "../src/lib/video-engine.ts";
function sample() {
  const read = (k: string) =>
    JSON.parse(readFileSync("mocks/import/" + k + ".json", "utf8"));
  return {
    messages: read("messages"),
    assets: read("assets"),
    topics: read("topics"),
    script: read("script"),
    result: read("result"),
  };
}
test("三类素材可共存，讲师分享保留空问题，自问自答不算学员发问", () => {
  const data = parseBundle(sample());
  assert.equal(data.assets.items[1].question, null);
  assert.equal(
    data.assets.items[1].editorNote,
    "讲师个人经验，不能包装成学员提问。",
  );
  assert.equal(data.messages.items[2].kind, "quote");
  assert.equal(data.assets.items[2].assetType, "teacher_self_qa");
  assert.equal(formatMaterial(data.assets.items[1]).question, null);
});
test("离线问答标题使用完整短问题，第二幕不重复朗读题目", () => {
  const a = parseBundle(sample()).assets.items[0];
  const card = { ...a, title: a.question!.text };
  const idea = localIdea(card);
  assert.equal(idea.variants[0].title, a.question!.text);
  const plan = template(card, idea, 0);
  assert.ok(!plan.pain.narration.includes(a.question!.text));
  assert.doesNotMatch(plan.ending.narration, /？的问题/);
  const share = parseBundle(sample()).assets.items[1];
  const single = localIdea({ ...share, title: share.answers[0].text });
  assert.doesNotMatch(single.variants[0].title, /。，|。卡住/);
});
test("拒绝虚构学员、冒充自答、篡改引用、缺上下文、越界拼接和把其他人插话写入脚本", () => {
  for (const damage of [
    (b: ReturnType<typeof sample>) =>
      (b.assets.items[2].assetType = "student_qa"),
    (b: ReturnType<typeof sample>) => (b.messages.items[7].speaker = "另一人"),
    (b: ReturnType<typeof sample>) =>
      (b.assets.items[1].answers[0].text = "改写"),
    (b: ReturnType<typeof sample>) => (b.assets.items[1].contextIds = ["m05"]),
    (b: ReturnType<typeof sample>) => (b.messages.items[2].replyTo = "m02"),
    (b: ReturnType<typeof sample>) => (b.script.scenes[0].sourceIds = ["m02"]),
    (b: ReturnType<typeof sample>) => (b.assets.items[0].question = null),
    (b: ReturnType<typeof sample>) => (b.assets.items[1].assetType = "other"),
    (b: ReturnType<typeof sample>) =>
      (b.assets.items[1].question = b.assets.items[0].question),
  ]) {
    const data = sample();
    damage(data);
    assert.throws(() => parseBundle(data));
  }
});
function accept(a: Asset, batchId: string) {
  const idea = localIdea(a);
  return {
    action: "accept" as const,
    assetId: a.id,
    batchId,
    idea,
    pick: 0 as const,
    plan: template(a, idea, 0),
  };
}
function setup(t: import("node:test").TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "shiju-ingest-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "local.sqlite");
}
test("同一批重导不建草稿，另一批复用消息号时旧脚本仍能引用原文", async (t) => {
  const { saveBatch, readCatalog, listBatches } =
    await import("../src/lib/batches.ts");
  const file = setup(t);
  const first = sample();
  const a = saveBatch(first, file);
  assert.equal(saveBatch(first, file).id, a.id);
  assert.equal(listBatches(file).length, 1);
  assert.equal(workspace(undefined, file).drafts.length, 1);
  assert.equal(readCatalog(a.id, file).topics.items.length, 0);
  const one = workspace(undefined, file, accept(first.assets.items[1], a.id));
  assert.equal(
    one.script.scenes[2].narration,
    "做复盘时，我会保留修改前后的两个版本。",
  );
  assert.deepEqual(one.script.scenes[0].sourceIds, ["m05"]);
  assert.equal(one.drafts.length, 1);
  const next = sample();
  next.assets.items[1].answers[0].text = next.messages.items[4].text =
    "第二批的讲师原话。";
  const b = saveBatch(next, file);
  assert.notEqual(a.id, b.id);
  const two = workspace(undefined, file, accept(next.assets.items[1], b.id));
  assert.equal(two.script.scenes[2].caption, "第二批的讲师原话。");
  assert.equal(two.drafts.length, 1);
  assert.deepEqual(
    renderInput(two).sources.map((x) => x.source_id),
    ["m05"],
  );
  assert.equal(readCatalog(a.id, file).topics.items.length, 1);
  const old = workspace({ action: "open", topicId: one.script.topicId }, file);
  assert.deepEqual(old.script, one.script);
  assert.deepEqual(old.assets, one.assets);
  assert.equal(old.batchId, a.id);
  assert.equal(workspace(undefined, file).batchId, a.id);
  assert.throws(() =>
    workspace(undefined, file, {
      ...accept(first.assets.items[0], a.id),
      assetId: "pdf-M01",
    }),
  );
  assert.equal(
    workspace({ action: "open", topicId: "t01" }, file).messages.source.mode,
    "mock",
  );
});
test("兼容旧文件须先核对类型，错误信息定位到素材且不暴露原话", async (t) => {
  const { inspectPair } = await import("../src/modules/assets/intake.ts");
  const { saveBatch, listBatches } = await import("../src/lib/batches.ts");
  const file = setup(t);
  const input = sample();
  input.messages.source.mode = "local";
  for (const a of input.assets.items) delete a.assetType;
  const checked = inspectPair(input);
  assert.equal(checked.pair.messages.source.mode, "import");
  assert.deepEqual(
    checked.pair.assets.items.map((x: Asset) => x.assetType),
    ["student_qa", "teacher_share", "teacher_self_qa"],
  );
  assert.equal(checked.inferred, 3);
  assert.equal(checked.local, true);
  const invalid = sample();
  invalid.assets.items[1].answers[0].text = "私密信息";
  assert.throws(
    () => saveBatch(invalid, file),
    (e: Error) =>
      e.message.includes("items.1") && !e.message.includes("私密信息"),
  );
  assert.equal(listBatches(file).length, 0);
});
test("微信单文件只把确认的脱敏材料交给工作台，跨日引用跳过插话，支持三种类型", async () => {
  const { readExport, makePair } =
    await import("../src/modules/assets/wechat-export.ts");
  const raw = readFileSync("mocks/import/wechat-export.json", "utf8");
  const rows = readExport(raw, false);
  assert.equal(rows.length, 7);
  assert.equal(rows[2].replyTo, rows[0].id);
  assert.equal(rows[2].text, "第一次做，先用一个工具就够了。");
  const teacher = rows[2].person;
  const choices = [
    { title: "周报", question: rows[0].id, answers: [rows[2].id, rows[3].id] },
    { title: "复盘", question: null, answers: [rows[4].id] },
    { title: "脚本", question: rows[5].id, answers: [rows[6].id] },
  ];
  const pair = makePair(rows, teacher, choices, "模拟群", true);
  assert.equal(pair.messages.source.mode, "mock");
  assert.deepEqual(
    pair.assets.items.map((a) => a.assetType),
    ["student_qa", "teacher_share", "teacher_self_qa"],
  );
  assert.equal(pair.messages.items.length, 6);
  assert.doesNotMatch(JSON.stringify(pair), /今晚|撤回|学员甲|讲师甲|图片|↪/);
  assert.throws(() =>
    makePair(
      rows,
      teacher,
      [{ ...choices[0], question: rows[1].id }],
      "测试",
      false,
    ),
  );
  assert.throws(() =>
    makePair(
      rows,
      teacher,
      [{ ...choices[0], answers: [rows[1].id] }],
      "测试",
      false,
    ),
  );
});
test("微信 CSV 可处理 BOM、引号和逗号，不猜测截断或重名引用，不读取撤回正文", async () => {
  const { readExport } = await import("../src/modules/assets/wechat-export.ts");
  const csv =
    '\uFEFFtime,sender,kind,text,recalled\r\n2026-12-10 00:01:01,张三,text,"A,""B""",False\r\n2026-12-10 00:01:02,李四,quote,打 13800138000 ↪张三:「A…」,False\r\n2026-12-10 00:01:03,李四,text,隐私,True\r\n';
  const rows = readExport(csv, true);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].text, 'A,"B"');
  assert.equal(rows[1].replyTo, null);
  assert.equal(rows[1].text, "打 [手机号]");
  const sample = JSON.parse(
    readFileSync("mocks/import/wechat-export.json", "utf8"),
  );
  sample.unshift(sample[0]);
  assert.equal(readExport(JSON.stringify(sample), false)[3].replyTo, null);
  assert.throws(() => readExport("{}", false));
  assert.throws(() => readExport(csv.replace("False", "unknown"), true));
});

test("跨批次原话检索按发言人和北京时间过滤，精确回查同号消息，越权和缺失时不回落", async (t) => {
  const { POST } = await import("../src/app/api/materials/route.ts");
  const { saveBatch } = await import("../src/lib/batches.ts");
  const file = setup(t);
  const previous = process.env.WORKBENCH_DB;
  process.env.WORKBENCH_DB = file;
  t.after(() => {
    if (previous === undefined) delete process.env.WORKBENCH_DB;
    else process.env.WORKBENCH_DB = previous;
  });
  const send = (body: object, origin = "http://localhost") =>
    POST(
      new Request("http://localhost/api/materials", {
        method: "POST",
        headers: {
          host: "localhost",
          origin,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );
  const query = {
    action: "search",
    mode: "messages",
    query: "m05",
    speaker: "讲师甲",
    date: "2026-12-21",
    page: 0,
  };
  const a = saveBatch(sample(), file);
  const data = sample();
  data.messages.items[4].text = data.assets.items[1].answers[0].text =
    "第二批的讲师原话。";
  data.messages.items[4].time = "2026-12-21T01:10:00Z";
  const b = saveBatch(data, file);
  const res = await send(query);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  const hits = await res.json();
  assert.equal(hits.total, 2);
  assert.deepEqual(
    hits.rows.map((h: { batchId: string }) => h.batchId),
    [b.id, a.id],
  );
  assert.equal(
    hits.rows[1].focus.text,
    "做复盘时，我会保留修改前后的两个版本。",
  );
  assert.doesNotMatch(JSON.stringify(hits), /今晚有直播/);
  assert.equal(
    (await (await send({ ...query, speaker: "学员乙" })).json()).total,
    0,
  );
  assert.equal(
    (await (await send({ ...query, date: "2026-12-20" })).json()).total,
    0,
  );
  assert.equal((await send({ ...query, date: "2026-02-30" })).status, 400);
  assert.equal((await send({ ...query, page: -1 })).status, 400);
  assert.equal((await send(query, "https://example.org")).status, 403);
  const context = { action: "context", batchId: b.id, messageId: "m05" };
  const detail = await (await send(context)).json();
  assert.equal(
    detail.messages.find((m: { id: string }) => m.id === "m05").text,
    "第二批的讲师原话。",
  );
  assert.equal(detail.links[0].id, "a02");
  assert.equal(detail.links[0].relation, "讲师分享");
  assert.doesNotMatch(JSON.stringify(detail), /今晚有直播|保留修改前后/);
  assert.equal((await send({ ...context, messageId: "missing" })).status, 404);
  assert.equal(
    (
      await send({
        ...context,
        batchId: "00000000-0000-4000-8000-000000000000",
      })
    ).status,
    404,
  );
  assert.equal((await send(context, "https://example.org")).status, 403);
});
test("讨论摘要只取问题和回答，检索可找到插话但不能把它归为回答，跨日引用可定位", async () => {
  const { lookup, contextFor } =
    await import("../src/modules/assets/history.ts");
  const source = parseBundle(sample());
  const query = {
    mode: "summary" as const,
    query: "",
    date: "",
    speaker: "",
    page: 0,
  };
  const report = lookup([source], query);
  assert.equal(report.total, 3);
  assert.deepEqual(
    report.rows.map((h) => h.digest?.type),
    ["student_qa", "teacher_share", "teacher_self_qa"],
  );
  assert.equal(report.rows[1].digest?.question, null);
  assert.equal(report.rows[0].focus.id, "m03");
  assert.equal(report.rows[0].digest?.answer, "第一次做，先用一个工具就够了。");
  assert.equal(lookup([source], { ...query, query: "直播" }).total, 0);
  assert.equal(
    lookup([source], {
      ...query,
      query: "ai",
      speaker: "学员甲",
      date: "2026-12-20",
    }).rows[0].focus.id,
    "m01",
  );
  const hit = lookup([source], { ...query, mode: "messages", query: "直播" });
  assert.equal(hit.rows[0].focus.id, "m02");
  assert.deepEqual(contextFor(source, "m02")?.links, []);
  assert.equal(contextFor(source, "m03")?.messages[0].id, "m01");
  assert.equal(contextFor(source, "absent"), undefined);
  assert.equal(contextFor(source, "m07")?.links[0].relation, "讲师自问");
  assert.equal(contextFor(source, "m08")?.links[0].relation, "讲师自答");
  const all = lookup([source, source], { ...query, mode: "messages" });
  assert.equal(all.total, 16);
  assert.equal(all.rows.length, 12);
  assert.equal(
    lookup([source, source], { ...query, mode: "messages", page: 1 }).rows
      .length,
    4,
  );
});
