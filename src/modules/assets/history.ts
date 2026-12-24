import type { Asset, Catalog, Message } from "../../contracts/index.ts";

export type Archive = Pick<Catalog, "messages" | "assets" | "batchId">;
export type Filters = {
  mode: "messages" | "summary";
  query: string;
  speaker: string;
  date: string;
  page: number;
};
export const pageSize = 12;
type Origin = {
  batchId?: string;
  groupName: string;
  mode: string;
  excerpt: boolean;
};
export type Hit = Origin & {
  focus: Message;
  digest?: {
    id: string;
    title: string;
    type: NonNullable<Asset["assetType"]>;
    question: string | null;
    answer: string;
    count: number;
  };
};
export type Results = { rows: Hit[]; total: number; batches: number };

export function localTime(time: string) {
  return new Date(Date.parse(time) + 8 * 3600_000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
}
function source(c: Archive): Origin {
  const { groupName, mode, platform } = c.messages.source;
  return {
    batchId: c.batchId,
    groupName,
    mode,
    excerpt: platform === "shiju_excerpt",
  };
}
function kind(a: Asset) {
  return a.assetType ?? (a.question ? "student_qa" : "teacher_share");
}

// Each search walks the normalized imports one at a time. Only a single page of matches leaves this function.
export function lookup(catalogs: Iterable<Archive>, filter: Filters): Results {
  const q = filter.query.trim().toLowerCase();
  const speaker = filter.speaker.trim().toLowerCase();
  const start = filter.page * pageSize;
  const rows: Hit[] = [];
  let batches = 0,
    total = 0;
  const eligible = (m: Message) =>
    (!speaker || m.speaker.toLowerCase().includes(speaker)) &&
    (!filter.date || localTime(m.time).startsWith(filter.date));
  const matches = (m: Message) =>
    !q ||
    (q.startsWith("#") && m.id.toLowerCase() === q.slice(1)) ||
    [m.id, m.text, m.speaker].some((s) => s.toLowerCase().includes(q));
  for (const c of catalogs) {
    batches++;
    const origin = source(c);
    function add(m: Message, digest?: Hit["digest"]) {
      if (total++ >= start && rows.length < pageSize)
        rows.push({ ...origin, focus: m, digest });
    }
    if (filter.mode === "messages") {
      for (const m of c.messages.items) if (eligible(m) && matches(m)) add(m);
      continue;
    }
    const byId = new Map(c.messages.items.map((m) => [m.id, m]));
    for (const a of c.assets.items) {
      // Nearby messages (including interruptions) are never promoted to evidence.
      const answers = a.answers.map((r) => byId.get(r.messageId)!);
      const question = a.question ? byId.get(a.question.messageId) : undefined;
      const candidates = question ? [...answers, question] : answers;
      const titleMatches = !!q && a.title.toLowerCase().includes(q);
      const focus =
        candidates.find((m) => eligible(m) && matches(m)) ??
        (titleMatches ? candidates.find(eligible) : undefined);
      if (!focus) continue;
      const answer = focus === question ? answers[0] : focus;
      add(focus, {
        id: a.id,
        title: a.title,
        type: kind(a),
        question: question?.text ?? null,
        answer: answer.text,
        count: answers.length,
      });
    }
  }
  return { batches, total, rows };
}

function relation(a: Asset, id: string, excerpt: boolean) {
  const question = a.question?.messageId === id;
  if (!question && !a.answers.some((m) => m.messageId === id))
    return "仅作上下文";
  if (excerpt) return question ? "编导设问" : "课程原话";
  if (kind(a) === "teacher_share") return "讲师分享";
  if (kind(a) === "teacher_self_qa") return question ? "讲师自问" : "讲师自答";
  return question ? "学员提问" : "讲师回答";
}
export function contextFor(c: Archive, id: string) {
  const items = c.messages.items;
  const index = items.findIndex((m) => m.id === id);
  if (index < 0) return;
  const start = Math.max(0, index - 2),
    end = Math.min(index + 3, items.length);
  const links = c.assets.items
    .filter((a) => a.contextIds.includes(id))
    .map((a) => ({
      id: a.id,
      title: a.title,
      type: kind(a),
      relation: relation(a, id, c.messages.source.platform === "shiju_excerpt"),
      question: a.question?.messageId ?? null,
      answers: a.answers.map((m) => m.messageId),
    }));
  return {
    ...source(c),
    target: id,
    position: index + 1,
    total: items.length,
    messages: items.slice(start, end),
    links,
  };
}
export type Nearby = NonNullable<ReturnType<typeof contextFor>>;
