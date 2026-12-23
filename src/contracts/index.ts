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
  kind: z.enum(["text", "quote"]).optional(),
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
        question: reference.nullable(),
        assetType: z
          .enum(["student_qa", "teacher_share", "teacher_self_qa"])
          .optional(),
        editorNote: text.optional(),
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

export const MaterialSchema = z
  .object({
    messages: MessagesSchema,
    assets: AssetsSchema,
  })
  .superRefine(({ messages, assets }, ctx) => {
    const raw = new Map(messages.items.map((m) => [m.id, m]));
    const seen = new Set<string>();
    for (const [i, m] of messages.items.entries()) {
      if (seen.has(m.id) || (m.replyTo && !seen.has(m.replyTo)))
        ctx.addIssue({
          code: "custom",
          path: ["messages", "items", i],
          message: "消息编号重复，或回复没有指向本批更早的消息",
        });
      seen.add(m.id);
    }
    const keys = new Set<string>();
    for (const [i, a] of assets.items.entries()) {
      const issue = (message: string) =>
        ctx.addIssue({ code: "custom", path: ["assets", "items", i], message });
      if (keys.has(a.id)) issue("素材编号重复");
      keys.add(a.id);
      const q = a.question;
      const type = a.assetType ?? "student_qa";
      const question = q && raw.get(q.messageId);
      const editorial =
        !a.assetType &&
        messages.source.mode === "import" &&
        messages.source.platform === "shiju_excerpt" &&
        question?.role === "system" &&
        question.id.startsWith("edit-");
      if (type === "teacher_share") {
        if (q !== null) issue("主动分享须保留空问题");
      } else if (
        !question ||
        question.text !== q?.text ||
        (!editorial &&
          question.role !==
            (type === "teacher_self_qa" ? "teacher" : "student"))
      ) {
        issue(
          type === "student_qa" ? "问题与学员原话不符" : "提问角色或原话不符",
        );
      }
      const context = new Set(a.contextIds);
      if (
        a.contextIds.some((k) => !raw.has(k)) ||
        (q && !context.has(q.messageId))
      )
        issue("缺少上下文引用");
      const answers = new Set<string>();
      for (const answer of a.answers) {
        const m = raw.get(answer.messageId);
        if (
          !m ||
          m.role !== "teacher" ||
          m.text !== answer.text ||
          !context.has(m.id) ||
          answers.has(m.id) ||
          m.id === q?.messageId ||
          (type === "teacher_self_qa" && question?.speaker !== m.speaker) ||
          (m.replyTo && m.replyTo !== q?.messageId && !answers.has(m.replyTo))
        ) {
          issue("回答与原话、发言人或回复关系不符");
        }
        answers.add(answer.messageId);
      }
    }
  });
export const BundleSchema = MaterialSchema.safeExtend({
  topics: TopicsSchema,
  script: ScriptSchema,
  result: ResultSchema,
}).superRefine(({ messages, assets, topics, script, result }, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: "custom", message });
  const raw = new Map(messages.items.map((m) => [m.id, m]));
  const cards = new Map(assets.items.map((a) => [a.id, a]));
  const options = new Map(topics.items.map((t) => [t.id, t]));
  if (
    options.size !== topics.items.length ||
    new Set(script.scenes.map((s) => s.id)).size !== script.scenes.length
  )
    issue("同类编号重复");
  for (const t of topics.items)
    if (t.assetIds.some((k) => !cards.has(k))) issue("选题引用了未知素材");
  const topic = options.get(script.topicId);
  if (!topic) issue("脚本的选题不存在");
  const permitted = new Set(
    topic?.assetIds.flatMap((k) => {
      const a = cards.get(k);
      return a
        ? [
            ...(a.question ? [a.question.messageId] : []),
            ...a.answers.map((x) => x.messageId),
          ]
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
  if (result.scriptId !== script.id || result.scriptVersion !== script.version)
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
  batchId?: string;
  drafts: { topicId: string; version: number }[];
};
export type Catalog = Pick<
  Workspace,
  "batchId" | "assets" | "topics" | "drafts" | "messages"
>;
export const assetLabels = {
  student_qa: "学员问答",
  teacher_share: "讲师分享",
  teacher_self_qa: "讲师自问自答",
};
