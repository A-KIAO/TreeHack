import { z } from "zod";

const id = z.string().regex(/^[\w-]{1,100}$/);
const text = z.string().trim().min(1).max(3000);
const ids = z
  .array(id)
  .min(1)
  .refine((values) => new Set(values).size === values.length, "编号重复");
const header = { schemaVersion: z.literal(1) };
const message = z.object({
  id,
  speaker: text,
  time: z.iso.datetime({ offset: true }),
  text,
  replyTo: id.nullable(),
  role: z.enum(["teacher", "student", "system"]),
});
export const MessagesSchema = z.object({
  ...header,
  source: z.object({
    mode: z.enum(["mock", "import", "sync"]),
    platform: id,
    groupId: id,
    groupName: text,
  }),
  items: z.array(message).min(1),
});

const reference = z.object({ messageId: id, text });
export const AssetsSchema = z.object({
  ...header,
  items: z
    .array(
      z.object({
        id,
        title: text,
        question: reference,
        answers: z.array(reference).min(1),
        contextIds: ids,
      }),
    )
    .min(1),
});
export const TopicsSchema = z.object({
  ...header,
  items: z
    .array(
      z.object({
        id,
        title: text,
        reason: text,
        audience: text,
        assetIds: ids,
      }),
    )
    .min(1),
});
export const SceneSchema = z.object({
  id,
  kind: z.enum(["title", "question", "quote", "steps", "ending"]),
  caption: text,
  narration: text,
  sourceIds: ids,
});
export const ScriptSchema = z.object({
  ...header,
  id,
  topicId: id,
  version: z.int().positive(),
  scenes: z.array(SceneSchema).min(1).max(40),
});
export const ResultSchema = z
  .object({
    ...header,
    scriptId: id,
    scriptVersion: z.int().positive(),
    status: z.enum(["idle", "queued", "rendering", "succeeded", "failed"]),
    progress: z.int().min(0).max(100),
    files: z.object({ video: text, cover: text, publish: text }).nullable(),
    error: text.nullable(),
  })
  .superRefine((r, ctx) => {
    const success = r.status === "succeeded";
    if (
      success !== !!r.files ||
      success !== (r.progress === 100) ||
      ((r.status === "idle" || r.status === "queued") && r.progress !== 0) ||
      (r.status === "failed") !== !!r.error
    )
      ctx.addIssue({
        code: "custom",
        message: "进度、文件或错误与渲染状态不符",
      });
  });

export const BundleSchema = z
  .object({
    messages: MessagesSchema,
    assets: AssetsSchema,
    topics: TopicsSchema,
    script: ScriptSchema,
    result: ResultSchema,
  })
  .superRefine(({ messages, assets, topics, script, result }, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    function index<T extends { id: string }>(items: T[]) {
      const map = new Map(items.map((item) => [item.id, item]));
      if (map.size !== items.length) issue("同类编号重复");
      return map;
    }
    const raw = index(messages.items),
      cards = index(assets.items),
      options = index(topics.items);
    index(script.scenes);
    for (const m of messages.items) {
      if (m.replyTo && (!raw.has(m.replyTo) || m.replyTo === m.id))
        issue("回复引用不存在或指向自身");
    }
    for (const a of assets.items) {
      const question = raw.get(a.question.messageId);
      if (question?.role !== "student" || question.text !== a.question.text)
        issue("问题与学员原话不符");
      if (
        a.contextIds.some((k) => !raw.has(k)) ||
        !a.contextIds.includes(a.question.messageId)
      )
        issue("缺少上下文引用");
      const answers = new Set(a.answers.map((x) => x.messageId));
      if (answers.size !== a.answers.length) issue("回答编号重复");
      for (const answer of a.answers) {
        const m = raw.get(answer.messageId);
        if (
          m?.role !== "teacher" ||
          m.text !== answer.text ||
          !a.contextIds.includes(m.id) ||
          (m.replyTo &&
            m.replyTo !== a.question.messageId &&
            !answers.has(m.replyTo))
        )
          issue("回答与原话或回复关系不符");
      }
    }
    for (const t of topics.items)
      if (t.assetIds.some((k) => !cards.has(k))) issue("选题引用了未知素材");
    const topic = options.get(script.topicId);
    if (!topic) issue("脚本的选题不存在");
    const permitted = new Set(
      topic?.assetIds.flatMap((k) => {
        const a = cards.get(k);
        return a
          ? [a.question.messageId, ...a.answers.map((x) => x.messageId)]
          : [];
      }),
    );
    for (const s of script.scenes) {
      if (s.sourceIds.some((k) => !permitted.has(k)))
        issue("分镜引用超出选题的素材范围");
      if (s.kind === "quote") {
        const m = raw.get(s.sourceIds[0]);
        if (
          s.sourceIds.length !== 1 ||
          m?.role !== "teacher" ||
          s.narration !== m.text ||
          s.caption !== m.text
        )
          issue("直引分镜需要保留一条完整讲师原话");
      }
    }
    if (
      result.scriptId !== script.id ||
      result.scriptVersion !== script.version
    )
      issue("成片与脚本版本不一致");
  });

export type Bundle = z.infer<typeof BundleSchema>;
export type Script = Bundle["script"];
export type Scene = Script["scenes"][number];
export type Message = Bundle["messages"]["items"][number];
export type Asset = Bundle["assets"]["items"][number];
export type Topic = Bundle["topics"]["items"][number];
export type Result = Bundle["result"];
export function parseBundle(input: unknown): Bundle {
  return BundleSchema.parse(input);
}
export type Workspace = Bundle & {
  drafts: { topicId: string; version: number }[];
};
