import { z } from "zod";
import {
  LocalError,
  fail,
  localJson,
  localOnly,
  safeResponse,
} from "../../../../lib/local-api.ts";
import {
  readWechatHistory,
  readerSource,
  readerStatus,
} from "../../../../lib/wechat-reader.ts";
import {
  readWxReadJson,
  wxReadLimit,
} from "../../../../modules/assets/wechat-reader.ts";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const history = z.strictObject({
  action: z.literal("history"),
  chat: z.string().trim().min(1).max(120),
  since: day,
  until: day,
});
const parse = z.strictObject({
  action: z.literal("parse"),
  raw: z.string().min(2).max(wxReadLimit),
});
const reply = z.discriminatedUnion("action", [history, parse]);

function realDay(value: string) {
  const time = Date.parse(value + "T00:00:00Z");
  return (
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}
function checkedDates(a: string, b: string) {
  if (!realDay(a) || !realDay(b))
    throw new LocalError("请输入有效的开始和结束日期。");
  const days =
    Math.round(
      (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000,
    ) + 1;
  if (days < 1) throw new LocalError("结束日期不能早于开始日期。");
  if (days > 31) throw new LocalError("单次最多读取 31 天，请分段读取。");
}
function answer(
  result: ReturnType<typeof readWxReadJson>,
  mode: "sync" | "import",
  range?: { since: string; until: string },
) {
  return {
    rows: result.rows,
    source: readerSource(result, mode),
    stats: result.stats,
    ...(range ? { range } : {}),
  };
}

export async function GET(request: Request) {
  try {
    localOnly(request);
    return safeResponse(readerStatus());
  } catch (e) {
    return fail(e);
  }
}

export async function POST(request: Request) {
  try {
    const parsed = reply.safeParse(
      await localJson(request, wxReadLimit * 3 + 4096),
    );
    if (!parsed.success)
      throw new LocalError(
        "请检查微信群名、开始/结束日期，或 wx read 的 JSON 输出。",
      );
    if (parsed.data.action === "history") {
      checkedDates(parsed.data.since, parsed.data.until);
      const result = await readWechatHistory(parsed.data);
      return safeResponse(
        answer(result, "sync", {
          since: parsed.data.since,
          until: parsed.data.until,
        }),
      );
    }
    try {
      return safeResponse(answer(readWxReadJson(parsed.data.raw), "import"));
    } catch (e) {
      if (e instanceof LocalError) throw e;
      if (e instanceof Error) throw new LocalError(e.message, 400);
      throw e;
    }
  } catch (e) {
    return fail(e);
  }
}
