import { DatabaseSync } from "node:sqlite";
import type { Message, Script, Result } from "../contracts/index.ts";
import { LocalError } from "./local-api.ts";
import { fileName, initJobs } from "./job-store.ts";
import { z } from "zod";
import type { Settings, Review } from "../modules/video/styles.ts";

export type Snapshot = {
  title: string;
  script: Script;
  sources: Message[];
  origin: string;
  display: "caption" | "narration";
  settings?: Settings;
  review?: Review;
};
type Archived = Snapshot & {
  task: string;
  finished: number;
  seconds?: number;
  files: NonNullable<Result["files"]>;
};
const copySchema = z.strictObject({
  platform: z.string().trim().max(32),
  title: z.string().trim().max(120),
  description: z.string().trim().max(1200),
  tags: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(32)
        .regex(/^[^#\s，,]+$/),
    )
    .max(12),
  pinned_comment: z.string().trim().max(300),
});
export type PublicationCopy = z.infer<typeof copySchema>;
export type Publication = PublicationCopy & {
  revision: number;
  ready: boolean;
  updated: number;
};
export type Work = Archived & { publication: Publication; bytes: number };
const revisionRequest = z.strictObject({
  action: z.literal("publication"),
  task: z.string().regex(/^[a-f0-9]{32}$/),
  scriptId: z.string().min(1).max(100),
  version: z.int().positive(),
  revision: z.int().nonnegative(),
  ready: z.boolean(),
  copy: copySchema,
});
// 旧作按归档时的版本生成本地建议，首次保存前不写入数据库。
function initialCopy(w: Archived, sheet: Record<string, unknown>): Publication {
  const lines = w.script.scenes
    .filter((s) => s.kind !== "quote")
    .map((s) => (w.display === "caption" ? s.caption : s.narration));
  const source = [w.title, ...lines].join(" ");
  const tags = [
    "周报",
    "复盘",
    "写作",
    "演讲",
    "沟通",
    "职场",
    "学习",
    "短视频",
    "AI",
    "效率",
    "脚本",
    "会议",
    "知识管理",
  ]
    .filter((t) => source.includes(t))
    .slice(0, 3);
  if (!tags.length) tags.push("知识分享");
  const fallback = lines
    .filter((l) => l !== w.title)
    .slice(0, 2)
    .join(" ")
    .slice(0, 1200);
  const str = (v: unknown, def: string, max: number) =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : def;
  const originalTags = copySchema.shape.tags.safeParse(sheet.tags);
  return {
    platform: str(sheet.platform, "视频号", 32),
    title: str(sheet.title, w.title.slice(0, 120), 120),
    description: str(sheet.description, fallback || w.title, 1200),
    tags:
      originalTags.success && originalTags.data.length
        ? originalTags.data
        : tags,
    pinned_comment: str(
      sheet.pinned_comment,
      "你在实际尝试时，最想先解决哪个问题？",
      300,
    ),
    revision: 0,
    updated: 0,
    ready: false,
  };
}
export function savePublication(
  input: unknown,
  file = fileName(),
): Publication {
  const parsed = revisionRequest.safeParse(input);
  if (!parsed.success) throw new LocalError("请检查平台、文案长度和话题格式。");
  const { copy, ready, scriptId, version, task, revision } = parsed.data;
  if (
    ready &&
    (!copy.platform ||
      !copy.title ||
      !copy.description ||
      !copy.tags.length ||
      !copy.pinned_comment)
  )
    throw new LocalError(
      "完成核对前，请补全平台、标题、描述、话题和置顶评论。",
    );
  const db = new DatabaseSync(file, { timeout: 3000 });
  try {
    initJobs(db);
    db.exec("BEGIN IMMEDIATE");
    const row = db
      .prepare(
        "SELECT w.snapshot, p.revision FROM works w LEFT JOIN publications p ON p.task=w.task WHERE w.task=?",
      )
      .get(task);
    if (!row) throw new LocalError("本机没有这条成片。", 404);
    const w: Archived = JSON.parse(String(row.snapshot));
    if (
      w.script.id !== scriptId ||
      w.script.version !== version ||
      Number(row.revision ?? 0) !== revision
    )
      throw new LocalError(
        "作品版本或文案已变化，请复制当前修改后重新打开。",
        409,
      );
    const value = {
      ...copy,
      ready,
      updated: Date.now(),
      revision: revision + 1,
    };
    db.prepare(
      "INSERT INTO publications(task,revision,body) VALUES(?,?,?) ON CONFLICT(task) DO UPDATE SET revision=excluded.revision,body=excluded.body",
    ).run(task, value.revision, JSON.stringify(value));
    db.exec("COMMIT");
    return value;
  } finally {
    db.close();
  }
}
export type Media = {
  video: Buffer;
  cover: Buffer;
  publish: Buffer;
  contact?: Buffer;
};

export function saveWork(db: DatabaseSync, work: Archived, data: Media) {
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
  if (data.contact)
    db.prepare("INSERT INTO contact_sheets(task,image) VALUES(?,?)").run(
      work.task,
      data.contact,
    );
}
export function listWorks(db: DatabaseSync): Work[] {
  return db
    .prepare(
      `SELECT w.snapshot, length(w.video)+length(w.cover)+length(w.publish)+coalesce(length(c.image),0) AS bytes,
      p.body, CASE WHEN p.body IS NULL THEN CAST(w.publish AS TEXT) END AS original
      FROM works w LEFT JOIN publications p ON w.task=p.task LEFT JOIN contact_sheets c ON c.task=w.task ORDER BY w.finished DESC,w.rowid DESC`,
    )
    .all()
    .map((r) => {
      const archived: Archived = JSON.parse(String(r.snapshot));
      const publication: Publication = r.body
        ? JSON.parse(String(r.body))
        : initialCopy(archived, JSON.parse(String(r.original)));
      return { ...archived, publication, bytes: Number(r.bytes) };
    });
}
function downloadName(w: Archived, name: string) {
  return (
    "shiju-" + w.script.id + "-v" + w.script.version + "-" + w.task + "-" + name
  );
}
function exportSheet(db: DatabaseSync, w: Archived) {
  const row = db
    .prepare(
      "SELECT CAST(w.publish AS TEXT) AS original,p.body FROM works w LEFT JOIN publications p ON p.task=w.task WHERE w.task=?",
    )
    .get(w.task)!;
  const original = JSON.parse(String(row.original));
  const p: Publication = row.body
    ? JSON.parse(String(row.body))
    : initialCopy(w, original);
  return Buffer.from(
    JSON.stringify(
      {
        ...original,
        scriptId: w.script.id,
        version: w.script.version,
        taskId: w.task,
        ...(w.settings && w.review
          ? { render_settings: w.settings, qa: w.review }
          : {}),
        platform: p.platform,
        title: p.title,
        description: p.description,
        tags: p.tags,
        pinned_comment: p.pinned_comment,
        copy_reviewed: p.ready,
        copy_revision: p.revision,
        download_files: {
          video: downloadName(w, "video.mp4"),
          cover: downloadName(w, "cover.png"),
          ...(w.review
            ? { contact_sheet: downloadName(w, "contact_sheet.png") }
            : {}),
        },
      },
      null,
      2,
    ),
  );
}
const files = new Map([
  ["video.mp4", ["video", "video/mp4"]],
  ["cover.png", ["cover", "image/png"]],
  ["contact_sheet.png", ["image", "image/png"]],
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
  const tables =
    column === "image" ? "works JOIN contact_sheets USING(task)" : "works";
  const row = db
    .prepare(
      "SELECT snapshot,length(" +
        column +
        ") AS size FROM " +
        tables +
        " WHERE task=?",
    )
    .get(task);
  if (!row)
    throw new LocalError("没有找到已归档的作品。请在原工作区核对任务。", 404);
  const work: Archived = JSON.parse(String(row.snapshot));
  const sheet = column === "publish" ? exportSheet(db, work) : null;
  const size = sheet?.length ?? Number(row.size);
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
      'attachment; filename="' + downloadName(work, name) + '"',
    );
  const count = end - start + 1;
  headers.set("Content-Length", String(count));
  const body =
    request.method === "HEAD"
      ? null
      : sheet
        ? sheet.subarray(start, end + 1)
        : (db
            .prepare(
              "SELECT substr(" +
                column +
                ",?,?) AS bytes FROM " +
                tables +
                " WHERE task=?",
            )
            .get(start + 1, count, task)!.bytes as Uint8Array<ArrayBuffer>);
  return new Response(body, { status: range ? 206 : 200, headers });
}
