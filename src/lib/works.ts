import { DatabaseSync } from "node:sqlite";
import type { Message, Script, Result } from "../contracts/index.ts";
import { LocalError } from "./local-api.ts";

export type Snapshot = {
  title: string;
  script: Script;
  sources: Message[];
  origin: string;
  display: "caption" | "narration";
};
export type Work = Snapshot & {
  task: string;
  finished: number;
  seconds?: number;
  files: NonNullable<Result["files"]>;
};
export type Media = { video: Buffer; cover: Buffer; publish: Buffer };

export function saveWork(db: DatabaseSync, work: Work, data: Media) {
  db.prepare(
    "INSERT OR IGNORE INTO works(task,finished,snapshot,video,cover,publish) VALUES(?,?,?,?,?,?)",
  ).run(
    work.task,
    work.finished,
    JSON.stringify(work),
    data.video,
    data.cover,
    data.publish,
  );
}
export function listWorks(db: DatabaseSync): Work[] {
  return db
    .prepare("SELECT snapshot FROM works ORDER BY finished DESC,rowid DESC")
    .all()
    .map((r) => JSON.parse(String(r.snapshot)));
}
const files = new Map([
  ["video.mp4", ["video", "video/mp4"]],
  ["cover.png", ["cover", "image/png"]],
  ["publish.json", ["publish", "application/json"]],
]);

// Only fixed columns from the table above reach SQL. A seek reads just the requested bytes.
export function readMedia(
  db: DatabaseSync,
  task: string,
  name: string,
  request: Request,
) {
  const entry = files.get(name);
  if (!entry || !/^[a-f0-9]{32}$/.test(task))
    throw new LocalError("文件不存在。", 404);
  const [column, type] = entry;
  const row = db
    .prepare(
      "SELECT snapshot,length(" + column + ") AS size FROM works WHERE task=?",
    )
    .get(task);
  if (!row)
    throw new LocalError("没有找到已归档的作品。请在原工作区核对任务。", 404);
  const work: Work = JSON.parse(String(row.snapshot));
  const size = Number(row.size);
  const headers = new Headers({
    "Content-Type": type,
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  });
  const range = request.headers.get("range");
  let start = 0,
    end = size - 1;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && (m[1] || m[2])) {
      start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      if (m[1] && m[2]) end = Math.min(end, Number(m[2]));
    } else start = size;
    if (start > end || start >= size) {
      headers.set("Content-Range", "bytes */" + size);
      return new Response(null, { status: 416, headers });
    }
    headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  if (new URL(request.url).searchParams.get("download") === "1")
    headers.set(
      "Content-Disposition",
      'attachment; filename="shiju-' +
        work.script.id +
        "-v" +
        work.script.version +
        "-" +
        name +
        '"',
    );
  const count = end - start + 1;
  headers.set("Content-Length", String(count));
  const body =
    request.method === "HEAD"
      ? null
      : (db
          .prepare(
            "SELECT substr(" +
              column +
              ",?,?) AS bytes FROM works WHERE task=?",
          )
          .get(start + 1, count, task)!.bytes as Uint8Array<ArrayBuffer>);
  return new Response(body, { status: range ? 206 : 200, headers });
}
