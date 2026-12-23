import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Bundle, Script, Topic, Asset } from "../../contracts/index.ts";
import { loadPair } from "../../lib/batches.ts";
import { Conflict } from "../../lib/drafts.ts";
import { LocalError } from "../../lib/local-api.ts";
import {
  cases,
  makeScenes,
  type Creation,
  type Plan,
  type PickTitle,
  type Idea,
} from "./studio.ts";
export type Decision =
  | {
      action: "accept";
      assetId: string;
      batchId?: string;
      idea: Idea;
      pick: PickTitle;
      plan: Plan;
    }
  | { action: "approve"; id: string; version: number };
type RecordEntry = { topic: Topic; creation: Creation };
export function findAsset(
  base: Pick<Bundle, "assets">,
  id: string,
  builtin = true,
): Asset {
  const a =
    base.assets.items.find((x) => x.id === id) ??
    (builtin ? cases.find((c) => c.asset.id === id)?.asset : undefined);
  if (!a) throw new LocalError("找不到关联素材，请重新选择。");
  return a;
}
function useExcerpts(base: Bundle) {
  base.messages = {
    schemaVersion: 1,
    source: {
      mode: "import",
      platform: "shiju_excerpt",
      groupId: "c-v11",
      groupName: "课程节选 · 创作案例",
    },
    items: cases.flatMap((c) => {
      const time = c.date + "T" + c.time + ":00+08:00";
      const answer = c.asset.answers[0];
      return [
        {
          id: c.asset.question.messageId,
          role: "system" as const,
          speaker: "编导设问（拟写）",
          time,
          text: c.asset.question.text,
          replyTo: null,
        },
        {
          id: answer.messageId,
          role: "teacher" as const,
          speaker: "讲师 · PDF 第 " + c.page + " 页",
          time,
          text: answer.text,
          replyTo: null,
        },
      ];
    }),
  };
  base.assets = { schemaVersion: 1, items: cases.map((c) => c.asset) };
  base.topics = { schemaVersion: 1, items: [] };
}
export function admit(
  db: DatabaseSync,
  base: Bundle,
  d: Extract<Decision, { action: "accept" }>,
) {
  const a = d.batchId
    ? findAsset(loadPair(db, d.batchId), d.assetId, false)
    : findAsset(base, d.assetId);
  const id = "c-" + randomUUID();
  const variant = d.idea.variants[d.pick];
  const topic: Topic = {
    id,
    title: variant.title,
    audience: d.idea.audience,
    reason: d.idea.reason,
    assetIds: [a.id],
  };
  const creation: Creation = {
    assetId: a.id,
    batchId: d.batchId,
    idea: d.idea,
    pick: d.pick,
    cover: variant.cover,
    visuals: d.plan.visuals,
    approvedVersion: 1,
  };
  const script: Script = {
    schemaVersion: 1,
    id: "s-" + id,
    topicId: id,
    version: 1,
    scenes: makeScenes(a, d.plan),
  };
  db.prepare("INSERT INTO creations(topic,body) VALUES(?,?)").run(
    id,
    JSON.stringify({ topic, creation }),
  );
  db.prepare("INSERT INTO drafts VALUES(?,?,?,0)").run(
    id,
    1,
    JSON.stringify(script),
  );
  return id;
}
export function selectRecords(db: DatabaseSync, base: Bundle, id: string) {
  const entries = db
    .prepare("SELECT body FROM creations ORDER BY rowid DESC")
    .all()
    .map((r) => JSON.parse(String(r.body)) as RecordEntry);
  const byId = new Map(entries.map((e) => [e.topic.id, e]));
  const entry = byId.get(id);
  const batchId = entry?.creation.batchId;
  function source(key: string) {
    const c = byId.get(key)?.creation;
    return c?.batchId ?? (c?.assetId.startsWith("pdf-") ? "pdf" : "mock");
  }
  if (batchId) {
    Object.assign(base, loadPair(db, batchId));
    base.topics = { schemaVersion: 1, items: [] };
  } else if (source(id) === "pdf") useExcerpts(base);
  const same = (key: string) => source(key) === source(id);
  const alternate = (key: string) =>
    source(key) === (source(id) === "mock" ? "pdf" : "mock");
  base.topics.items = [
    ...entries.filter((e) => same(e.topic.id)).map((e) => e.topic),
    ...base.topics.items,
  ];
  return { entry, same, alternate };
}
export function approve(
  db: DatabaseSync,
  script: Script,
  entry: RecordEntry | undefined,
  d: Extract<Decision, { action: "approve" }>,
) {
  if (!entry || script.id !== d.id || script.version !== d.version)
    throw new Conflict("脚本已更新，请先刷新并重新审核。");
  entry.creation.approvedVersion = script.version;
  db.prepare("UPDATE creations SET body=? WHERE topic=?").run(
    JSON.stringify(entry),
    script.topicId,
  );
}
