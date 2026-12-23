import { Conflict } from "./drafts.ts";
export class LocalError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
export function localOnly(request: Request) {
  const host = request.headers.get("host") ?? "";
  const origin = request.headers.get("origin");
  if (
    !/^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]{1,5})?$/i.test(host) ||
    (origin !== null &&
      origin !== "http://" + host &&
      origin !== "https://" + host) ||
    ["cross-site", "same-site"].includes(
      request.headers.get("sec-fetch-site") ?? "",
    )
  )
    throw new LocalError("请从本机工作台发起操作。", 403);
}
export async function localJson(request: Request, limit = 16384) {
  localOnly(request);
  if (
    request.headers.get("content-type")?.split(";")[0].trim() !==
    "application/json"
  )
    throw new LocalError("请发送 JSON。", 415);
  if (Number(request.headers.get("content-length")) > limit)
    throw new LocalError("请求过长。", 413);
  const raw = await request.text();
  if (raw.length > limit) throw new LocalError("请求过长。", 413);
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new LocalError("请求格式无效。");
  }
}
export function safeResponse(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
export function fail(e: unknown) {
  if (e instanceof LocalError)
    return safeResponse({ error: e.message }, e.status);
  if (e instanceof Conflict) return safeResponse({ error: e.message }, 409);
  return safeResponse({ error: "操作没有完成，请检查服务并重试。" }, 502);
}
