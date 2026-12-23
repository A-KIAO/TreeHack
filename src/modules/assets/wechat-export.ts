import { z } from "zod";
import { mask } from "../../lib/ai-input.ts";
import { inspectPair } from "./intake.ts";
import { LocalError } from "../../lib/local-api.ts";
export type ExportRow = {
  id: string;
  time: string;
  person: number;
  text: string;
  kind: "text" | "quote";
  replyTo: string | null;
};
export type Selection = {
  title: string;
  question: string | null;
  answers: string[];
};
const schema = z.object({
  time: z.string().regex(/^\d{4}-\d{2}-\d{2} \d\d:\d\d:\d\d$/),
  sender: z.string(),
  text: z.string(),
  kind: z.string(),
  recalled: z.boolean(),
});
function csvRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? "\n";
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') {
        field += c;
        i++;
      } else quoted = false;
    } else if (c === '"' && !field) quoted = true;
    else if (c === "," || c === "\n") {
      row.push(field);
      field = "";
      if (c === "\n") {
        if (row.length > 1 || row[0]) rows.push(row);
        row = [];
      }
    } else if (c !== "\r") field += c;
  }
  if (quoted || rows.shift()?.join(",") !== "time,sender,kind,text,recalled")
    throw new LocalError(
      "需要带 time、sender、kind、text、recalled 列的微信 CSV。",
    );
  return rows.map((cols) => {
    const [time, sender, kind, text, flag] = cols;
    if (cols.length !== 5 || !/^(true|false)$/i.test(flag))
      throw new LocalError("CSV 列数或撤回标记不正确。");
    return {
      time,
      sender,
      kind,
      text,
      recalled: flag.toLowerCase() === "true",
    };
  });
}
function clean(text: string) {
  return mask(text)
    .replace(/@[^\s@，。！？、：:]+/g, "[提及]")
    .trim();
}
// 导出只有显示名与时间。编号仅对应本文件中的行，不能推断跨批次用户或消息身份。
export function readExport(raw: string, csv: boolean): ExportRow[] {
  const body = raw.replace(/^\uFEFF/, "");
  let values: unknown;
  try {
    values = csv ? csvRows(body) : JSON.parse(body);
  } catch (e) {
    if (e instanceof LocalError) throw e;
    throw new LocalError("请检查微信导出 JSON 的格式。");
  }
  if (!Array.isArray(values))
    throw new LocalError("请选择单个会话的明文 JSON 数组或 CSV。");
  const people = new Map<string, number>();
  const rows: ExportRow[] = [];
  const refs = new Map<string, string | null>();
  const ordered = values
    .map((v, i) => {
      const result = schema.safeParse(v);
      if (!result.success)
        throw new LocalError(
          "第 " + (i + 1) + " 行缺少微信导出字段，或时间、撤回标记无效。",
        );
      return { ...result.data, id: "wx-" + (i + 1) };
    })
    .filter(
      (v) =>
        !v.recalled &&
        v.sender.trim() &&
        (v.kind === "text" || v.kind === "quote") &&
        v.text.trim() &&
        !v.text.startsWith("[已撤回]"),
    )
    .sort((a, b) => a.time.localeCompare(b.time));
  for (const { id, time, sender, text, kind } of ordered) {
    if (kind !== "text" && kind !== "quote") continue;
    const suffix =
      kind === "quote"
        ? text.match(/ ↪(?:(.*?)[:：])?「([\s\S]*)」\s*$/)
        : null;
    if (kind === "quote" && text.includes("↪") && !suffix) continue;
    const plain = (suffix ? text.slice(0, suffix.index) : text).trim();
    if (!plain) continue;
    const key = (person: string, line: string) =>
      JSON.stringify([person, line]);
    const replyTo =
      suffix && !suffix[2].endsWith("…")
        ? (refs.get(key(suffix[1] ?? "", suffix[2].trim())) ?? null)
        : null;
    for (const who of [sender, ""]) {
      const k = key(who, plain);
      refs.set(k, refs.has(k) ? null : id);
    }
    if (!people.has(sender)) people.set(sender, people.size + 1);
    rows.push({
      id,
      time: time.replace(" ", "T") + "+08:00",
      person: people.get(sender)!,
      text: clean(plain),
      kind,
      replyTo,
    });
  }
  if (!rows.length)
    throw new LocalError("没有可用的文字或引用。已跳过撤回和非文字消息。");
  return rows;
}

export function makePair(
  rows: ExportRow[],
  teacher: number,
  picks: Selection[],
  group: string,
  mock: boolean,
) {
  const used = new Set<string>();
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ref = (r: ExportRow) => ({ messageId: r.id, text: r.text });
  const items = picks.map(({ title, question, answers }, i) => {
    const q = question ? byId.get(question) : undefined;
    if (question && !q) throw new LocalError("找不到原问题。");
    const contextIds = q ? [q.id] : [];
    const chosen = rows.filter((r) => answers.includes(r.id));
    if (!chosen.length || chosen.length !== answers.length)
      throw new LocalError("请至少选择一条讲师原话。");
    for (const r of chosen) {
      if (
        r.person !== teacher ||
        r.id === question ||
        used.has(r.id) ||
        (q && r.time < q.time)
      )
        throw new LocalError("请检查讲师、发言顺序及重复选择。");
      if (
        (r.replyTo && !contextIds.includes(r.replyTo)) ||
        (r.kind === "quote" && !r.replyTo && !q)
      )
        throw new LocalError("引用缺少原问题或前一条回复，请核对后选择。");
      contextIds.push(r.id);
    }
    contextIds.forEach((id) => used.add(id));
    return {
      id: "asset-" + (i + 1),
      title: clean(title),
      question: q ? ref(q) : null,
      assetType: q
        ? q.person === teacher
          ? "teacher_self_qa"
          : "student_qa"
        : "teacher_share",
      answers: chosen.map(ref),
      contextIds,
    };
  });
  const messages = rows
    .filter((r) => used.has(r.id))
    .map((r) => ({
      id: r.id,
      kind: r.kind,
      text: r.text,
      time: r.time,
      role: r.person === teacher ? "teacher" : "student",
      speaker: (r.person === teacher ? "讲师" : "学员") + r.person,
      replyTo: r.replyTo && used.has(r.replyTo) ? r.replyTo : null,
    }));
  return inspectPair({
    messages: {
      schemaVersion: 1,
      source: {
        mode: mock ? "mock" : "import",
        platform: "wechat",
        groupName: clean(group),
        groupId: "wechat-export",
      },
      items: messages,
    },
    assets: { schemaVersion: 1, items },
  }).pair;
}
