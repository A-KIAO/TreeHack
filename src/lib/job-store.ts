import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { ResultSchema, type Script, type Result } from "../contracts/index.ts";
export const fileName = () =>
  process.env.WORKBENCH_DB || join(process.cwd(), ".data", "workbench.sqlite");
export type Job = {
  snapshot?: import("./works.ts").Snapshot;
  task: string;
  started: number;
  finished?: number;
  seconds?: number;
  renderSeconds?: number;
  result: Result;
};
export function initJobs(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS renders (
  id TEXT NOT NULL,version INTEGER NOT NULL,task TEXT PRIMARY KEY,started INTEGER NOT NULL,body TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS renders_by_script ON renders(id,version,started);
  CREATE TABLE IF NOT EXISTS works (task TEXT PRIMARY KEY,finished INTEGER NOT NULL,snapshot TEXT NOT NULL,video BLOB NOT NULL,cover BLOB NOT NULL,publish BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS contact_sheets (task TEXT PRIMARY KEY REFERENCES works(task),image BLOB NOT NULL);
  CREATE TABLE IF NOT EXISTS publications (task TEXT PRIMARY KEY REFERENCES works(task), revision INTEGER NOT NULL, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS metrics (time TEXT NOT NULL,op TEXT NOT NULL,version INTEGER,elapsed INTEGER NOT NULL,code INTEGER NOT NULL,tokens INTEGER);`);
}
export function readJob(db: DatabaseSync, s: Script): Job | undefined {
  const row = db
    .prepare(
      "SELECT body FROM renders WHERE id=? AND version=? ORDER BY started DESC,rowid DESC LIMIT 1",
    )
    .get(s.id, s.version);
  if (!row) return;
  const data = JSON.parse(String(row.body));
  return { ...data, result: ResultSchema.parse(data.result) };
}
export function writeJob(db: DatabaseSync, job: Job) {
  const r = ResultSchema.parse(job.result);
  db.prepare(
    "INSERT INTO renders(id,version,task,started,body) VALUES(?,?,?,?,?) ON CONFLICT(task) DO UPDATE SET body=excluded.body WHERE renders.id=excluded.id AND renders.version=excluded.version",
  ).run(
    r.scriptId,
    r.scriptVersion,
    job.task,
    job.started,
    JSON.stringify(job),
  );
}
export function metric(
  op: string,
  version: number | null,
  elapsed: number,
  code: number,
  tokens: number | null = null,
) {
  let db;
  try {
    db = new DatabaseSync(fileName(), { timeout: 1000 });
    initJobs(db);
    db.prepare("INSERT INTO metrics VALUES(?,?,?,?,?,?)").run(
      new Date().toISOString(),
      op,
      version,
      elapsed,
      code,
      tokens,
    );
  } catch {
    /* Do not log request bodies or fail a completed user action. */
  } finally {
    db?.close();
  }
}
