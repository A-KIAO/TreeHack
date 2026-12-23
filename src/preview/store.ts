import {
  ScriptSchema,
  type Bundle,
  type Script,
  type Workspace,
} from "../contracts/index.ts";
import { bindScript, fromTopic, nextScript, Conflict } from "../lib/drafts.ts";
export type PreviewChange =
  { action: "open"; topicId: string } | { action: "save"; script: Script };
type DraftStorage = Pick<Storage, "getItem" | "setItem">;
const key = "shiju:mock:workspace:v1";
export function previewWorkspace(
  base: Bundle,
  storage: DraftStorage,
  change?: PreviewChange,
): Workspace {
  if (base.messages.source.mode !== "mock" || base.result.status !== "idle")
    throw new Error("仅允许模拟样例与待处理任务");
  const drafts = new Map<string, Script>();
  const raw = storage.getItem(key);
  if (raw) {
    try {
      const stored = ScriptSchema.array()
        .max(base.topics.items.length)
        .parse(JSON.parse(raw));
      for (const script of stored) {
        const expected =
          script.topicId === base.script.topicId
            ? base.script
            : fromTopic(base, script.topicId);
        if (expected.id !== script.id) continue;
        drafts.set(script.topicId, bindScript(base, script).script);
      }
    } catch {
      // Older or broken local data must not prevent opening the preview.
      drafts.clear();
    }
  }
  if (!drafts.has(base.script.topicId))
    drafts.set(base.script.topicId, base.script);
  const recent = [...drafts.values()][0];
  let current = recent;
  if (change?.action === "open")
    current = drafts.get(change.topicId) ?? fromTopic(base, change.topicId);
  if (change?.action === "save") {
    const incoming = ScriptSchema.parse(change.script);
    const old = drafts.get(incoming.topicId);
    if (!old) throw new Conflict("找不到草稿，请刷新后重试");
    current = nextScript(old, incoming);
  }
  const bundle = bindScript(base, current);
  drafts.delete(current.topicId);
  const ordered = [bundle.script, ...drafts.values()];
  if (change) {
    try {
      storage.setItem(key, JSON.stringify(ordered));
    } catch {
      throw new Error("此浏览器无法保存，请允许站点存储后重试。");
    }
  }
  return {
    ...bundle,
    drafts: ordered.map(({ topicId, version }) => ({ topicId, version })),
  };
}
