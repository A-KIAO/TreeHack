import { videoAction, videoHistory } from "../../../lib/video-engine.ts";
import { localJson, safeResponse, fail } from "../../../lib/local-api.ts";
import { metric } from "../../../lib/job-store.ts";
import { savePublication } from "../../../lib/works.ts";
export const runtime = "nodejs";
export async function POST(request: Request) {
  const start = Date.now();
  let op = "video";
  try {
    const input = await localJson(request);
    if (
      input &&
      typeof input === "object" &&
      "action" in input &&
      input.action === "publication"
    ) {
      op = "publication";
      return safeResponse(savePublication(input));
    }
    if (
      input &&
      typeof input === "object" &&
      "action" in input &&
      typeof input.action === "string" &&
      ["preview", "status", "start"].includes(input.action)
    )
      op += "-" + input.action;
    if (
      input &&
      typeof input === "object" &&
      "action" in input &&
      input.action === "history"
    )
      return safeResponse(await videoHistory());
    const answer = await videoAction(input);
    if (op !== "video-status")
      metric(op, answer.result.scriptVersion, Date.now() - start, 200);
    return safeResponse(answer);
  } catch (e) {
    const response = fail(e);
    metric(op, null, Date.now() - start, response.status);
    return response;
  }
}
