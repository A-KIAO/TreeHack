import { z } from "zod";
import {
  MessagesSchema,
  AssetsSchema,
  MaterialSchema,
} from "../../contracts/index.ts";
import { LocalError } from "../../lib/local-api.ts";

export const fileLimit = 2 * 1024 * 1024;
const inputSchema = z.object({
  messages: MessagesSchema.extend({
    source: MessagesSchema.shape.source.extend({
      mode: z.enum(["mock", "import", "sync", "local"]),
    }),
  }),
  assets: AssetsSchema,
});
function invalid(error: z.ZodError): never {
  const first = error.issues[0];
  const reason =
    first.code === "custom" ? first.message : "请检查字段、类型和取值";
  throw new LocalError((first.path.join(".") || "文件") + " · " + reason);
}

export function inspectPair(input: unknown) {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) invalid(parsed.error);
  const { messages, assets } = parsed.data;
  const local = messages.source.mode === "local";
  if (local) messages.source.mode = "import";
  if (
    messages.source.platform === "shiju_excerpt" ||
    assets.items.some((a) => a.id.startsWith("pdf-"))
  )
    throw new LocalError("文件不能使用内置课程的来源或素材编号。");
  const roles = new Map(messages.items.map((m) => [m.id, m.role]));
  let inferred = 0;
  for (const a of assets.items) {
    if (a.assetType) continue;
    inferred++;
    a.assetType = !a.question
      ? "teacher_share"
      : roles.get(a.question.messageId) === "teacher"
        ? "teacher_self_qa"
        : "student_qa";
  }
  const checked = MaterialSchema.safeParse({ messages, assets });
  if (!checked.success) invalid(checked.error);
  return { pair: checked.data, inferred, local };
}
export type BatchInfo = {
  id: string;
  group: string;
  mode: string;
  count: number;
  time: number;
};
