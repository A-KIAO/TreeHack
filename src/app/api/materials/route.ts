import { z } from "zod";
import { listBatches, saveBatch, readCatalog } from "../../../lib/batches.ts";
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
export async function POST(req: Request) {
  try {
    const data = z
      .strictObject({ confirmed: z.literal(true), pair: z.unknown() })
      .safeParse(await localJson(req, fileLimit + 1024));
    if (!data.success)
      throw new LocalError("请先核对来源、授权、脱敏和素材类型。");
    return safeResponse(saveBatch(data.data.pair));
  } catch (e) {
    return fail(e);
  }
}
