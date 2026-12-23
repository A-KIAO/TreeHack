import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
  parseBundle,
  ScriptSchema,
  type Bundle,
  type Workspace,
  type Script,
} from "../contracts/index.ts";

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read") }),
  z.object({ action: z.literal("open"), topicId: z.string().min(1).max(100) }),
  z.object({ action: z.literal("save"), script: ScriptSchema }),
]);
export class Conflict extends Error {}
function sample() {
  return parseBundle(
    Object.fromEntries(
      ["messages", "assets", "topics", "script", "result"].map((k) => [
        k,
        JSON.parse(
          readFileSync(join(process.cwd(), "mocks", k + ".json"), "utf8"),
        ),
      ]),
    ),
  );
}

// 供 C 替换的确定性起稿示例。只复用原始问答，不调用模型。
function fromTopic(base: Bundle, topicId: string): Script {
  const topic = base.topics.items.find((t) => t.id === topicId);
  if (!topic) throw new Conflict("选题不存在，请刷新后重试");
  const cards = topic.assetIds.map((id) =>
    base.assets.items.find((a) => a.id === id)!,
  );
  const q = cards[0].question;
  const answers = cards.flatMap((a) => a.answers);
  return {
    schemaVersion: 1,
    id: "s-" + topicId,
    topicId,
    version: 1,
    scenes: [
      {
        id: "start",
        kind: "title",
        caption: topic.title,
        narration: topic.title,
        sourceIds: [q.messageId],
      },
      {
        id: "question",
        kind: "question",
        caption: q.text,
        narration: q.text,
        sourceIds: [q.messageId],
      },
      ...answers.map((a, i) => ({
        id: "quote-" + i,
        kind: "quote" as const,
        caption: a.text,
        narration: a.text,
        sourceIds: [a.messageId],
      })),
      {
        id: "end",
        kind: "ending",
        caption: "轮到你试试了",
        narration: "今天就挑一件事，试试这个方法。",
        sourceIds: [answers[0].messageId],
      },
    ],
  };
}

export function workspace(
  input: unknown = { action: "read" },
  file = process.env.WORKBENCH_DB ||
    join(process.cwd(), ".data", "workbench.sqlite"),
): Workspace {
  const request = Action.parse(input);
  const base = sample();
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 3000 });
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS drafts (
      topic TEXT PRIMARY KEY, version INTEGER NOT NULL, body TEXT NOT NULL, position INTEGER NOT NULL
    ); BEGIN IMMEDIATE;`);
    const insert = db.prepare("INSERT OR IGNORE INTO drafts VALUES(?,?,?,?)");
    insert.run(base.script.topicId, 1, JSON.stringify(base.script), 1);
    const get = db.prepare("SELECT body FROM drafts WHERE topic=?");
    const current = db
      .prepare("SELECT topic FROM drafts ORDER BY position DESC LIMIT 1")
      .get()!;
    const id =
      request.action === "open"
        ? request.topicId
        : request.action === "save"
          ? request.script.topicId
          : String(current.topic);
    const row = get.get(id);
    if (!row && request.action !== "open")
      throw new Conflict("找不到草稿，请刷新后重试");
    let script: Script = row
      ? ScriptSchema.parse(JSON.parse(String(row.body)))
      : fromTopic(base, id);
    if (request.action === "save") {
      const update = request.script;
      if (script.id !== update.id || script.version !== update.version)
        throw new Conflict("草稿版本已变化，请先复制改动并刷新页面");
      if (JSON.stringify(script.scenes) !== JSON.stringify(update.scenes)) {
        script = { ...update, version: script.version + 1 };
        const change = db
          .prepare(
            "UPDATE drafts SET version=?, body=? WHERE topic=? AND version=?",
          )
          .run(script.version, JSON.stringify(script), id, update.version);
        if (!change.changes) throw new Conflict("版本冲突");
      }
    }
    const result =
      base.result.scriptId === script.id &&
      base.result.scriptVersion === script.version
        ? base.result
        : {
            ...base.result,
            scriptId: script.id,
            scriptVersion: script.version,
            status: "idle",
            progress: 0,
            files: null,
            error: null,
          };
    const bundle = parseBundle({ ...base, script, result });
    if (!row) insert.run(id, script.version, JSON.stringify(script), 0);
    if (request.action !== "read")
      db.prepare(
        "UPDATE drafts SET position=(SELECT MAX(position) FROM drafts)+1 WHERE topic=?",
      ).run(id);
    const drafts = db
      .prepare("SELECT topic,version FROM drafts ORDER BY position DESC")
      .all()
      .map((d) => ({ topicId: String(d.topic), version: Number(d.version) }));
    db.exec("COMMIT");
    return { ...bundle, drafts };
  } finally {
    // Closing an uncommitted connection rolls back all writes, including validation failures.
    db.close();
  }
}
