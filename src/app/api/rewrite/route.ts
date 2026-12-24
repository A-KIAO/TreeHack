import { z } from "zod";
import { workspace } from "../../../lib/workspace.ts";
import { rewrite } from "../../../lib/rewrite.ts";
import { metric } from "../../../lib/job-store.ts";
import { providers } from "../../../lib/ai-input.ts";
import {
  localJson,
  LocalError,
  safeResponse,
  fail,
} from "../../../lib/local-api.ts";
export const runtime = "nodejs";
const input = z.strictObject({
  id: z.string().max(100),
  version: z.int().positive(),
  scope: z.union([z.literal("all"), z.int().min(1).max(40)]),
  style: z.enum(["concise", "spoken", "action"]),
  provider: z.enum(["deepseek", "qwen"]),
  consent: z.literal(true),
});
export async function POST(request: Request) {
  try {
    const parsed = input.safeParse(await localJson(request));
    if (!parsed.success)
      throw new LocalError("请明确选择改稿范围并确认发送内容与费用。");
    const auth = request.headers.get("authorization");
    if (!auth?.startsWith("Bearer "))
      throw new LocalError("请填写 API Key。", 401);
    const { script } = workspace();
    const { id, version, style } = parsed.data;
    if (id !== script.id || version !== script.version)
      throw new LocalError("脚本版本已变化，请刷新后重新确认。", 409);
    const provider = parsed.data.provider;
    const start = Date.now();
    try {
      const reply = await rewrite(
        auth.slice(7),
        script,
        style,
        parsed.data.scope,
        fetch,
        provider,
      );
      metric(reply.model, version, Date.now() - start, 200, reply.tokens);
      return safeResponse(reply);
    } catch (e) {
      const response = fail(e);
      metric(
        providers[provider].model,
        version,
        Date.now() - start,
        response.status,
      );
      return response;
    }
  } catch (e) {
    return fail(e);
  }
}
