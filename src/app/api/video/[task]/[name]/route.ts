import { videoFile } from "../../../../../lib/video-engine.ts";
import { localOnly, fail } from "../../../../../lib/local-api.ts";
export const runtime = "nodejs";
export async function GET(
  request: Request,
  ctx: { params: Promise<{ task: string; name: string }> },
) {
  try {
    localOnly(request);
    const { task, name } = await ctx.params;
    return await videoFile(task, name, request);
  } catch (e) {
    return fail(e);
  }
}
export const HEAD = GET;
