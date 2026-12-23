import { ZodError } from "zod";
import { Conflict, workspace } from "../../../lib/workspace.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function send(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
function run(input: unknown) {
  try {
    return send(workspace(input));
  } catch (error) {
    if (error instanceof Conflict) return send({ error: error.message }, 409);
    if (error instanceof ZodError)
      return send({ error: "数据校验失败，请检查分镜内容和引用。" }, 400);
    console.error("Workspace failed", error);
    return send({ error: "无法访问本地工作区，请检查数据库和样例文件。" }, 500);
  }
}
export function GET() {
  return run({ action: "read" });
}
export async function POST(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    return send({ error: "请使用 JSON" }, 415);
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return send({ error: "仅允许本地工作台操作" }, 403);
  let body;
  try {
    body = await request.json();
  } catch {
    return send({ error: "无法解析 JSON" }, 400);
  }
  return run(body);
}
