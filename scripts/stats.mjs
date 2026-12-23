import { DatabaseSync } from "node:sqlite";
import { existsSync } from "node:fs";
import { fileName } from "../src/lib/job-store.ts";
const file = fileName();
if (!existsSync(file)) {
  console.log("还没有工作区记录。");
  process.exit(0);
}
const db = new DatabaseSync(file, { readOnly: true });
try {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((r) => r.name);
  if (tables.includes("metrics")) {
    console.log(
      "最近 30 条接口记录 · 耗时为本机请求耗时，提交成功不等于成片完成",
    );
    console.table(
      db
        .prepare(
          "SELECT time AS 时间UTC, op AS 接口, version AS 版本, code AS 状态码, elapsed AS 耗时毫秒, tokens FROM metrics ORDER BY rowid DESC LIMIT 30",
        )
        .all(),
    );
  }
  if (tables.includes("renders")) {
    console.log(
      "最近 30 条渲染任务 · 片长和渲染耗时来自引擎，任务状态以最近一次查询为准",
    );
    console.table(
      db
        .prepare(
          "SELECT datetime(started/1000,'unixepoch') AS 提交时间UTC, version AS 版本, json_extract(body,'$.result.status') AS 状态, json_extract(body,'$.seconds') AS 片长秒, json_extract(body,'$.renderSeconds') AS 渲染秒 FROM renders ORDER BY started DESC LIMIT 30",
        )
        .all(),
    );
  } else console.log("还没有渲染记录。");
} finally {
  db.close();
}
