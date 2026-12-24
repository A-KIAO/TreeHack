import { z } from "zod";
import {
  listBatches,
  saveBatch,
  readCatalog,
  searchBatches,
  batchContext,
} from "../../../lib/batches.ts";
import {
  fail,
  localJson,
  localOnly,
  LocalError,
  safeResponse,
} from "../../../lib/local-api.ts";
import { fileLimit } from "../../../modules/assets/intake.ts";
export const runtime = "nodejs";
export async function GET(req: Request) {
  try {
    localOnly(req);
    const id = new URL(req.url).searchParams.get("batchId");
    if (id === null) return safeResponse(listBatches());
    if (!z.uuid().safeParse(id).success) throw new LocalError("批次编号无效。");
    return safeResponse(readCatalog(id));
  } catch (e) {
    return fail(e);
  }
}
const lookupRequest = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("search"),
    mode: z.enum(["messages", "summary"]),
    query: z.string().max(240),
    speaker: z.string().max(100),
    date: z.union([z.literal(""), z.iso.date()]),
    page: z.int().min(0).max(1000000),
  }),
  z.strictObject({
    action: z.literal("context"),
    batchId: z.uuid(),
    messageId: z.string().regex(/^[\w-]{1,100}$/),
  }),
]);

export async function POST(req: Request) {
  try {
    const input = await localJson(req, fileLimit + 1024);
    if (input && typeof input === "object" && "action" in input) {
      const parsed = lookupRequest.safeParse(input);
      if (!parsed.success)
        throw new LocalError("请检查检索条件、批次和消息编号。");
      const params = parsed.data;
      return safeResponse(
        params.action === "search"
          ? searchBatches(params)
          : batchContext(params.batchId, params.messageId),
      );
    }
    const data = z
      .strictObject({ confirmed: z.literal(true), pair: z.unknown() })
      .safeParse(input);
    if (!data.success)
      throw new LocalError("请先核对来源、授权、脱敏和素材类型。");
    return safeResponse(saveBatch(data.data.pair));
  } catch (e) {
    return fail(e);
  }
}
