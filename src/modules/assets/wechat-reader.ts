import { cleanExportText, type ExportRow } from "./wechat-export.ts";

export const wxReadLimit = 8 * 1024 * 1024;

export type WxReadStats = {
  raw: number;
  unique: number;
  kept: number;
  duplicates: number;
  recalled: number;
  nonText: number;
  empty: number;
  linked: number;
};

export type WxReadRows = {
  rows: ExportRow[];
  chat: string;
  chatName: string;
  stats: WxReadStats;
};
export type WxReadSource = {
  platform: "wechat-reader";
  groupId: string;
  name: string;
  mode: "sync" | "import";
};
export type WxReadResponse = {
  rows: ExportRow[];
  source: WxReadSource;
  stats: WxReadStats;
  range?: { since: string; until: string };
};

type Parsed = {
  id: string;
  chat: string;
  chatName: string;
  sender: string;
  kind: string;
  time: string;
  text: string;
  svrid?: string;
  refSvrid?: string;
  recalled: boolean;
  order: number;
};

function record(value: unknown, at: number): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("wx read JSON 第 " + (at + 1) + " 条不是消息对象。");
  return value as Record<string, unknown>;
}

function integer(value: unknown): string | undefined {
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
    return String(value);
  return undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

// wechat-reader 的 --json 输出包含 SQLite 消息编号、svrid 与 extra.ref_svrid。
// 后两者是 64 位整数，不能用会丢精度的 Number 比较。reviver 的 context.source
// 保留原 JSON 文本；沙箱里不支持时退回到原值，只有编号完全相等才建立回复关系。
export function parseWxReadJson(raw: string): unknown[] {
  if (raw.length > wxReadLimit)
    throw new Error("wx read JSON 最多 8 MiB，请缩短读取时间段。");
  let value: unknown;
  try {
    value = JSON.parse(raw.replace(/^\uFEFF/, ""), ((
      key: string,
      item: unknown,
      context?: { source?: string },
    ) => {
      if (
        key &&
        typeof item === "number" &&
        !Number.isSafeInteger(item) &&
        context?.source &&
        /^-?\d+$/.test(context.source)
      )
        return context.source;
      return item;
    }) as (key: string, value: unknown) => unknown);
  } catch {
    throw new Error(
      "wx read JSON 无法解析。请使用 wx read <群名> --since … --until … --all --json 的完整输出。",
    );
  }
  if (!Array.isArray(value) || !value.length)
    throw new Error("wx read JSON 应为非空的消息数组。");
  return value;
}

function isoTime(value: string, at: number): string {
  const local = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})$/.exec(value);
  const iso = local
    ? local[1] + "T" + local[2] + "+08:00"
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
          value,
        )
      ? value
      : "";
  if (!iso || !Number.isFinite(Date.parse(iso)))
    throw new Error("wx read JSON 第 " + (at + 1) + " 条的时间格式不正确。");
  return iso;
}

function extra(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  if (typeof value === "string" && value.trim()) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
        return parsed as Record<string, unknown>;
    } catch {
      /* extra 不是必需的回复关系来源。 */
    }
  }
  return undefined;
}

/**
 * 把 wechat-reader 的 `wx read <会话> --json` 输出转成工作台可复核的行。
 * 编号只在本机读取器档案内有效；原始 sender、wxid 与群标识不写入结果。
 */
export function readWxReadJson(raw: string): WxReadRows {
  const items = parseWxReadJson(raw);
  const messages = new Map<string, Parsed>();
  const byId = new Map<string, string>();
  let chat = "";
  let chatName = "";
  let duplicates = 0;

  items.forEach((value, at) => {
    const row = record(value, at);
    const id = integer(row.id);
    const kind = text(row.kind);
    const originalTime = text(row.time);
    const rowChat = text(row.chat);
    // 读取器会把图片、表情、系统消息等非文字消息的 text 写成 null。
    // 这些记录本来就要跳过，不能因为它们的 text 不是字符串而拒绝整批。
    const readable = kind === "text" || kind === "quote";
    const sender = text(row.sender)?.trim() ?? "";
    const rawText = typeof row.text === "string" ? row.text : "";
    if (
      !id ||
      !kind ||
      !rowChat ||
      (readable && (!sender || !originalTime || typeof row.text !== "string"))
    )
      throw new Error(
        "wx read JSON 第 " +
          (at + 1) +
          " 条缺少 id、chat、kind，或文字消息缺少 sender、time、text。",
      );
    if (chat && rowChat !== chat)
      throw new Error("单次读取只能包含一个会话，请按群分别读取。");
    chat ||= rowChat;
    chatName ||= text(row.chat_name)?.trim() ?? "";
    const svrid = integer(row.svrid);
    const inExtra = extra(row.extra);
    const refSvrid = integer(inExtra?.ref_svrid);
    const time = originalTime ? isoTime(originalTime, at) : "";
    const recalledAt = integer(row.recalled_at);
    const refused =
      Boolean(recalledAt && Number(recalledAt) > 0) ||
      row.recalled === true ||
      rawText.trim() === "[已撤回]";
    const key = svrid ? "s:" + svrid : "i:" + id;
    const previous = messages.get(key);
    if (previous) {
      if (
        previous.sender !== sender ||
        previous.kind !== kind ||
        previous.time !== time ||
        previous.text !== rawText
      )
        throw new Error(
          "wx read JSON 第 " + (at + 1) + " 条与同编号消息冲突，请重新读取。",
        );
      previous.recalled ||= refused;
      duplicates++;
      return;
    }
    const sameId = byId.get(id);
    if (sameId && sameId !== key)
      throw new Error("wx read JSON 中同一消息编号出现了冲突的 svrid。");
    byId.set(id, key);
    messages.set(key, {
      id,
      chat: rowChat,
      chatName,
      sender,
      kind,
      time,
      text: rawText,
      svrid,
      refSvrid,
      recalled: refused,
      order: at,
    });
  });

  const stats: WxReadStats = {
    raw: items.length,
    unique: messages.size,
    kept: 0,
    duplicates,
    recalled: 0,
    nonText: 0,
    empty: 0,
    linked: 0,
  };
  const kept: Parsed[] = [];
  for (const message of messages.values()) {
    if (message.recalled) {
      stats.recalled++;
      continue;
    }
    if (message.kind !== "text" && message.kind !== "quote") {
      stats.nonText++;
      continue;
    }
    message.text = cleanExportText(message.text);
    if (!message.text) {
      stats.empty++;
      continue;
    }
    kept.push(message);
  }
  if (!kept.length)
    throw new Error(
      "这个时间段没有可用的文字消息。请核对会话、日期和读取器覆盖范围。",
    );
  kept.sort(
    (a, b) => Date.parse(a.time) - Date.parse(b.time) || a.order - b.order,
  );
  const exportId = new Map<string, string>();
  for (const message of kept) {
    const id = "wxr-" + message.id;
    if (exportId.has(id))
      throw new Error("wx read JSON 的消息编号重复，无法建立稳定引用。");
    exportId.set(message.id, id);
    if (message.svrid) exportId.set("s:" + message.svrid, id);
  }
  const people = new Map<string, number>();
  const rows: ExportRow[] = kept.map((message) => {
    if (!people.has(message.sender))
      people.set(message.sender, people.size + 1);
    const replyTo = message.refSvrid
      ? (exportId.get("s:" + message.refSvrid) ?? null)
      : null;
    if (replyTo) stats.linked++;
    return {
      id: exportId.get(message.id)!,
      time: message.time,
      person: people.get(message.sender)!,
      text: message.text,
      kind: message.kind === "quote" ? "quote" : "text",
      replyTo,
    };
  });
  stats.kept = rows.length;
  return { rows, chat, chatName: chatName || chat, stats };
}
