import { DatabaseSync } from "node:sqlite";
import { initJobs, readJob, fileName } from "./job-store.ts";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
  parseBundle,
  ScriptSchema,
  type Bundle,
  type Script,
} from "../contracts/index.ts";

import { bindScript, Conflict, fromTopic, nextScript } from "./drafts.ts";
import {
  admit,
  selectRecords,
  approve,
  type Decision,
} from "../modules/creation/records.ts";
import type { LocalWorkspace } from "../modules/creation/studio.ts";
export { Conflict };

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read") }),
  z.object({ action: z.literal("open"), topicId: z.string().min(1).max(100) }),
  z.object({ action: z.literal("save"), script: ScriptSchema }),
]);
export function sample() {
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

export function workspace(
  input: unknown = { action: "read" },
  file = fileName(),
  decision?: Decision,
): LocalWorkspace {
  const request = Action.parse(input);
  const base = sample();
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 3000 });
  try {
    initJobs(db);
    db.exec(`CREATE TABLE IF NOT EXISTS creations(topic TEXT PRIMARY KEY,body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS drafts (
      topic TEXT PRIMARY KEY, version INTEGER NOT NULL, body TEXT NOT NULL, position INTEGER NOT NULL
    ); BEGIN IMMEDIATE;`);
    const insert = db.prepare("INSERT OR IGNORE INTO drafts VALUES(?,?,?,?)");
    insert.run(base.script.topicId, 1, JSON.stringify(base.script), 1);
    const get = db.prepare("SELECT body FROM drafts WHERE topic=?");
    const current = db
      .prepare("SELECT topic FROM drafts ORDER BY position DESC LIMIT 1")
      .get()!;
    const id =
      decision?.action === "accept"
        ? admit(db, base, decision)
        : request.action === "open"
          ? request.topicId
          : request.action === "save"
            ? request.script.topicId
            : String(current.topic);
    const { entry, same, alternate } = selectRecords(db, base, id);
    const row = get.get(id);
    if (!row && request.action !== "open")
      throw new Conflict("找不到草稿，请刷新后重试");
    let script: Script = row
      ? ScriptSchema.parse(JSON.parse(String(row.body)))
      : fromTopic(base, id);
    if (request.action === "save") {
      const update = request.script;
      if (
        entry &&
        (script.scenes.length !== update.scenes.length ||
          script.scenes.some((s, i) => {
            const u = update.scenes[i];
            return (
              s.id !== u.id ||
              s.kind !== u.kind ||
              JSON.stringify(s.sourceIds) !== JSON.stringify(u.sourceIds)
            );
          }))
      )
        throw new Conflict("不能更改已审核的分镜结构和引用。");
      const revised = nextScript(script, update);
      if (script !== revised) {
        script = revised;
        const change = db
          .prepare(
            "UPDATE drafts SET version=?, body=? WHERE topic=? AND version=?",
          )
          .run(script.version, JSON.stringify(script), id, update.version);
        if (!change.changes) throw new Conflict("版本冲突");
      }
    }
    if (decision?.action === "approve") approve(db, script, entry, decision);
    const bundle = bindScript(base, script);
    const job = readJob(db, script);
    if (job) bundle.result = job.result;
    if (!row) insert.run(id, script.version, JSON.stringify(script), 0);
    if (request.action !== "read" || decision?.action === "accept")
      db.prepare(
        "UPDATE drafts SET position=(SELECT MAX(position) FROM drafts)+1 WHERE topic=?",
      ).run(id);
    const drafts = db
      .prepare("SELECT topic,version FROM drafts ORDER BY position DESC")
      .all()
      .map((d) => ({ topicId: String(d.topic), version: Number(d.version) }));
    db.exec("COMMIT");
    return {
      ...bundle,
      batchId: entry?.creation.batchId,
      drafts: drafts.filter((d) => same(d.topicId)),
      ...(entry ? { creation: entry.creation } : {}),
      alternate: drafts.find((d) => alternate(d.topicId))?.topicId,
    };
  } finally {
    // Closing an uncommitted connection rolls back all writes, including validation failures.
    db.close();
  }
}
