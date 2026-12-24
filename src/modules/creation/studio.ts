import raw from "./examples.json" with { type: "json" };
import { z } from "zod";
import { mask } from "../../lib/ai-input.ts";
import { LocalError } from "../../lib/local-api.ts";
import type { Asset, Workspace, Scene } from "../../contracts/index.ts";

const line = (n: number) => z.string().trim().min(1).max(n);
const choice = z.union([z.literal(0), z.literal(1)]);
const variant = z
  .strictObject({ title: line(36), cover: line(18), mechanism: line(30) })
  .refine((v) => v.title !== v.cover);
const score = (limits: number[]) =>
  z
    .array(z.int().nonnegative())
    .length(6)
    .refine((a) => a.every((n, i) => n <= limits[i]));
export const rated = z.strictObject({
  audience: line(100),
  claim: line(240),
  reason: line(360),
  limits: line(240),
  variants: z
    .tuple([variant, variant])
    .refine(([a, b]) => a.title !== b.title && a.mechanism !== b.mechanism),
  recommended: choice,
  topicScores: score([20, 25, 20, 15, 10, 10]),
  titleScores: score([25, 20, 20, 15, 10, 10]),
});
export const ideaSchema = rated
  .partial({ topicScores: true, titleScores: true })
  .refine((x) => !!x.topicScores === !!x.titleScores);
const copy = z.strictObject({ caption: line(120), narration: line(180) });
export const planSchema = z.strictObject({
  quote: z.int().positive(),
  hook: copy,
  pain: copy,
  explain: copy,
  ending: copy,
  visuals: z.array(line(300)).length(5),
});
export type Idea = z.infer<typeof ideaSchema>;
export type Plan = z.infer<typeof planSchema>;
export type PickTitle = 0 | 1;
export const parts = [
  { label: "开场", type: "CREATIVE", time: "0–5" },
  { label: "困境", type: "CREATIVE", time: "5–15" },
  { label: "讲师原话", type: "QUOTE", time: "15–29" },
  { label: "示意", type: "CREATIVE", time: "29–48" },
  { label: "收束", type: "PARAPHRASE", time: "48–60" },
] as const;
export type Creation = {
  batchId?: string;
  idea: Idea;
  pick: PickTitle;
  cover: string;
  visuals: string[];
  approvedVersion: number;
  assetId: string;
};
export type LocalWorkspace = Workspace & {
  creation?: Creation;
  alternate?: string;
};
export const cases = raw.map((s) => {
  const asset = {
    id: "pdf-" + s.id,
    title: s.theme,
    question: { messageId: "edit-" + s.id, text: s.question },
    answers: [{ messageId: s.id, text: s.quote }],
    contextIds: ["edit-" + s.id, s.id],
  };
  return {
    asset,
    page: s.page,
    date: s.date,
    time: s.time,
    idea: rated.parse(s.idea),
    plan: s.plan ? planSchema.parse(s.plan) : undefined,
  };
});
export const sum = (a?: number[]) => a?.reduce((x, y) => x + y, 0);
export function formatMaterial(a: Asset) {
  return {
    theme: mask(a.title),
    ...(a.assetType ? { assetType: a.assetType } : {}),
    question: a.question ? mask(a.question.text) : null,
    answers: a.answers.map((r, i) => ({ n: i + 1, text: mask(r.text) })),
  };
}
export function scriptBrief(a: Asset, idea: Idea, pick: PickTitle) {
  return {
    ...formatMaterial(a),
    title: mask(idea.variants[pick].title),
    cover: mask(idea.variants[pick].cover),
    claim: mask(idea.claim),
    audience: mask(idea.audience),
    limits: mask(idea.limits),
  };
}
export function localIdea(a: Asset): Idea {
  const title = [...a.title]
    .slice(0, 15)
    .join("")
    .replace(/[，、。！？,.!?]+$/u, "");
  const subject =
    a.title.length <= 28 ? a.title : [...a.title].slice(0, 16).join("") + "…";
  const importedTitle =
    a.assetType === "teacher_share" ? "讲师分享｜" + subject : subject;
  return {
    audience: "想把方法用到实际任务的人",
    reason: !a.question
      ? "从讲师的分享中挑选一句原话，说明它可以用在什么场景。"
      : "从具体困惑出发，保留一条回答，并给出能马上尝试的小练习。",
    claim: a.answers[0].text.slice(0, 180),
    limits: "只讨论这份素材，不承诺普遍效果。",
    variants: [
      {
        title: a.assetType
          ? importedTitle
          : title + "卡住了，第一步可以做什么？",
        cover: "从哪里开始",
        mechanism: "处境代入",
      },
      {
        title: a.assetType
          ? (importedTitle.startsWith("动手试试｜")
              ? "一次练习｜"
              : "动手试试｜") + subject
          : "把" + title + "拆成一次小练习",
        cover: "今天就试一次",
        mechanism: "行动建议",
      },
    ],
    recommended: 0,
  };
}
export function template(a: Asset, idea: Idea, pick: PickTitle): Plan {
  const v = idea.variants[pick];
  const phrase = [...a.title].slice(0, 20).join("");
  return {
    quote: 1,
    hook: { caption: v.cover, narration: v.title },
    pain: !a.question
      ? {
          caption: "讲师分享",
          narration: "先听听讲师怎么做，再想想这个方法适合什么场景。",
        }
      : a.assetType && v.title.includes(a.question.text)
        ? a.assetType === "teacher_self_qa"
          ? {
              caption: "讲师自问",
              narration: "这是讲师给自己提的问题。听听讲师的回答。",
            }
          : {
              caption: "学员提问",
              narration: "一位学员在群里提出了这个问题。讲师是这样回答的。",
            }
        : a.assetType === "teacher_self_qa"
          ? {
              caption: "讲师自问",
              narration: "讲师问自己，" + a.question.text.slice(0, 80),
            }
          : {
              caption: "你也碰到过吗？",
              narration: "一个常见的困惑是，" + a.question.text.slice(0, 80),
            },
    explain: {
      caption: "做一次小练习",
      narration:
        "试着把这个建议放到你手头的一件事里。写下你想解决的问题，再圈出现在就能动手的那一步。",
    },
    ending: a.assetType
      ? {
          caption: "先试一次，记下结果",
          narration: "试过之后，记下哪一步对你有用，哪一步还需要调整。",
        }
      : {
          caption: phrase + " · 从小处开始",
          narration: "下次遇到" + phrase + "的问题，就从这一步试起。",
        },
    visuals: [
      "封面短句随标题淡入",
      a.question ? "用问号标出具体困惑" : "展示本次分享的主题",
      "高亮讲师原话，标注出处",
      "纸上依次出现问题、行动两栏",
      "定格在勾选框",
    ],
  };
}
export function makeScenes(a: Asset, plan: Plan): Scene[] {
  const ref = a.answers[plan.quote - 1];
  if (!ref) throw new LocalError("原话编号不在选中素材内。");
  const origin = a.id.startsWith("pdf-")
    ? ref.messageId
    : (a.question?.messageId ?? ref.messageId);
  const bodies = [
    plan.hook,
    plan.pain,
    { caption: ref.text, narration: ref.text },
    plan.explain,
    plan.ending,
  ];
  const kinds = ["title", "question", "quote", "steps", "ending"] as const;
  const scenes = bodies.map((b, i) => ({
    ...b,
    id: "S0" + (i + 1),
    kind: kinds[i],
    sourceIds: [i < 2 ? origin : ref.messageId],
  }));
  if ([...scenes.map((s) => s.narration).join("\n")].length > 420)
    throw new LocalError("旁白合计超过 420 字，请精简或更换素材。");
  return scenes;
}
