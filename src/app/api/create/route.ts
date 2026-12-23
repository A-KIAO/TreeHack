import { z } from "zod";
import { generate } from "../../../modules/creation/generate.ts";
import { findAsset } from "../../../modules/creation/records.ts";
import { ideaSchema, planSchema } from "../../../modules/creation/studio.ts";
import { readCatalog } from "../../../lib/batches.ts";
import { sample, workspace } from "../../../lib/workspace.ts";
import {
  localJson,
  LocalError,
  safeResponse,
  fail,
} from "../../../lib/local-api.ts";
import { metric } from "../../../lib/job-store.ts";
import { providers } from "../../../lib/ai-input.ts";
export const runtime = "nodejs";
const assetId = z.string().min(1).max(100);
const auth = {
  provider: z.enum(["deepseek", "qwen"]),
  consent: z.literal(true),
};
const batchId = z.uuid().optional();
const chosen = {
  batchId,
  assetId,
  idea: ideaSchema,
  pick: z.union([z.literal(0), z.literal(1)]),
};
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("ideas"), batchId, assetId, ...auth }),
  z.strictObject({ action: z.literal("plan"), ...chosen, ...auth }),
  z.strictObject({
    action: z.literal("accept"),
    ...chosen,
    plan: planSchema,
    confirmed: z.literal(true),
  }),
  z.strictObject({
    action: z.literal("approve"),
    id: z.string().max(100),
    version: z.int().positive(),
    confirmed: z.literal(true),
  }),
]);
export async function POST(req: Request) {
  let op = "";
  const start = Date.now();
  try {
    const p = schema.safeParse(await localJson(req));
    if (!p.success) throw new LocalError("请检查选题、分镜和确认状态。");
    const input = p.data;
    if (input.action === "approve" || input.action === "accept")
      return safeResponse(workspace(undefined, undefined, input));
    const credential = req.headers.get("authorization");
    if (!credential?.startsWith("Bearer "))
      throw new LocalError("请填写本次调用的 API Key。", 401);
    const a = input.batchId
      ? findAsset(readCatalog(input.batchId), input.assetId, false)
      : findAsset(sample(), input.assetId);
    op = input.action + "-" + providers[input.provider].model;
    const result = await generate(
      a,
      input,
      input.provider,
      credential.slice(7),
    );
    metric(op, null, Date.now() - start, 200, result.tokens);
    return safeResponse(result);
  } catch (e) {
    const response = fail(e);
    if (op) metric(op, null, Date.now() - start, response.status);
    return response;
  }
}
