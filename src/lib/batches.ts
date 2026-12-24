import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { Catalog, Topic } from "../contracts/index.ts";
import { inspectPair, type BatchInfo } from "../modules/assets/intake.ts";
import {
  lookup,
  contextFor,
  type Archive,
  type Filters,
} from "../modules/assets/history.ts";
import { LocalError } from "./local-api.ts";
import { fileName } from "./job-store.ts";

function withBatches<T>(file: string, run: (db: DatabaseSync) => T) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file, { timeout: 3000 });
  try {
    db.exec(
      "CREATE TABLE IF NOT EXISTS material_batches(id TEXT PRIMARY KEY, time INTEGER NOT NULL, body TEXT NOT NULL)",
    );
    return run(db);
  } finally {
    db.close();
  }
}
export function saveBatch(input: unknown, file = fileName()) {
  const body = JSON.stringify(inspectPair(input).pair);
  return withBatches(file, (db) => {
    db.exec("BEGIN IMMEDIATE");
    const old = db
      .prepare("SELECT id FROM material_batches WHERE body=?")
      .get(body);
    const id = old ? String(old.id) : randomUUID();
    if (!old)
      db.prepare("INSERT INTO material_batches VALUES(?,?,?)").run(
        id,
        Date.now(),
        body,
      );
    db.exec("COMMIT");
    return { id, duplicate: !!old };
  });
}
export function listBatches(file = fileName()): BatchInfo[] {
  return withBatches(file, (db) =>
    db
      .prepare(
        `SELECT id,time,json_extract(body,'$.messages.source.groupName') AS name,
   json_extract(body,'$.messages.source.mode') AS mode,json_array_length(body,'$.assets.items') AS n
   FROM material_batches ORDER BY rowid DESC`,
      )
      .all()
      .map((r) => ({
        id: String(r.id),
        time: Number(r.time),
        group: String(r.name),
        mode: String(r.mode),
        count: Number(r.n),
      })),
  );
}
export function loadPair(db: DatabaseSync, id: string) {
  const row = db
    .prepare("SELECT body FROM material_batches WHERE id=?")
    .get(id);
  if (!row) throw new LocalError("未找到这批素材，请从社群接入重新选择。", 404);
  return inspectPair(JSON.parse(String(row.body))).pair;
}
export function readCatalog(id: string, file = fileName()): Catalog {
  return withBatches(file, (db) => {
    const pair = loadPair(db, id);
    const ready = db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='creations'",
      )
      .get();
    const rows = ready
      ? db
          .prepare(
            `SELECT c.topic,c.body,d.version FROM creations c JOIN drafts d ON d.topic=c.topic
      WHERE json_extract(c.body,'$.creation.batchId')=? ORDER BY d.position DESC`,
          )
          .all(id)
      : [];
    return {
      ...pair,
      batchId: id,
      topics: {
        schemaVersion: 1,
        items: rows.map((r) => JSON.parse(String(r.body)).topic as Topic),
      },
      drafts: rows.map((r) => ({
        topicId: String(r.topic),
        version: Number(r.version),
      })),
    };
  });
}
export function searchBatches(filters: Filters, file = fileName()) {
  return withBatches(file, (db) => {
    function* imports(): Generator<Archive> {
      const statement = db.prepare(
        "SELECT id,body FROM material_batches ORDER BY rowid DESC",
      );
      for (const row of statement.iterate()) {
        // saveBatch stores the validated pair, without draft or video data.
        const pair = JSON.parse(String(row.body));
        yield { ...pair, batchId: String(row.id) };
      }
    }
    return lookup(imports(), filters);
  });
}

export function batchContext(
  batchId: string,
  messageId: string,
  file = fileName(),
) {
  return withBatches(file, (db) => {
    const context = contextFor(
      { ...loadPair(db, batchId), batchId },
      messageId,
    );
    if (!context) throw new LocalError("这批记录中没有找到该消息。", 404);
    return context;
  });
}
