import { parseBundle, type Bundle, type Script } from "../contracts/index.ts";
export class Conflict extends Error {}
// 供 C 替换的确定性起稿示例。只复用原始问答，不调用模型。
export function fromTopic(base: Bundle, topicId: string): Script {
  const topic = base.topics.items.find((t) => t.id === topicId);
  if (!topic) throw new Conflict("选题不存在，请刷新后重试");
  const cards = topic.assetIds.map((id) =>
    base.assets.items.find((a) => a.id === id)!,
  );
  const q = cards[0].question;
  const answers = cards.flatMap((a) => a.answers);
  return {
    schemaVersion: 1,
    id: "s-" + topicId,
    topicId,
    version: 1,
    scenes: [
      {
        id: "start",
        kind: "title",
        caption: topic.title,
        narration: topic.title,
        sourceIds: [(q ?? answers[0]).messageId],
      },
      ...(q
        ? [
            {
              id: "question",
              kind: "question" as const,
              caption: q.text,
              narration: q.text,
              sourceIds: [q.messageId],
            },
          ]
        : []),
      ...answers.map((a, i) => ({
        id: "quote-" + i,
        kind: "quote" as const,
        caption: a.text,
        narration: a.text,
        sourceIds: [a.messageId],
      })),
      {
        id: "end",
        kind: "ending",
        caption: "轮到你试试了",
        narration: "今天就挑一件事，试试这个方法。",
        sourceIds: [answers[0].messageId],
      },
    ],
  };
}

export function nextScript(current: Script, update: Script): Script {
  if (
    current.id !== update.id ||
    current.topicId !== update.topicId ||
    current.version !== update.version
  )
    throw new Conflict("草稿版本已变化，请先复制改动并刷新页面");
  if (JSON.stringify(current.scenes) === JSON.stringify(update.scenes))
    return current;
  return { ...update, version: current.version + 1 };
}
export function bindScript(base: Bundle, script: Script) {
  const result =
    base.result.scriptId === script.id &&
    base.result.scriptVersion === script.version
      ? base.result
      : {
          ...base.result,
          scriptId: script.id,
          scriptVersion: script.version,
          status: "idle",
          progress: 0,
          files: null,
          error: null,
        };
  return parseBundle({ ...base, script, result });
}
