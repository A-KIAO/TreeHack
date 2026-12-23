import { useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Download,
  Save,
  Quote,
  Search,
  LockKeyhole,
  FileText,
} from "lucide-react";
import { Cover, download, Heading } from "@/components/ui";
import type { Script, Catalog, Topic, Scene } from "@/contracts";

type TopicActions = {
  data: Catalog;
  open: (t: Topic) => void;
  inspect: (t: Topic) => void;
};
export function Topics({
  data,
  open,
  inspect,
  filter,
  creator,
}: { filter: string; creator?: React.ReactNode } & TopicActions) {
  const [query, setQuery] = useState("");
  const [asset, setAsset] = useState(filter);
  const items = data.topics.items.filter(
    (t) =>
      (asset === "draft"
        ? data.drafts.some((d) => d.topicId === t.id)
        : !asset || t.assetIds.includes(asset)) &&
      [t.title, t.audience, t.reason].some((s) => s.includes(query.trim())),
  );
  return (
    <>
      <Heading
        title="智能选题"
        detail={
          data.messages.source.platform === "shiju_excerpt"
            ? "课程节选 · 点击已采纳的选题继续编辑。"
            : data.batchId
              ? "从本批素材起稿，或继续编辑下方已保存的选题。"
              : "从模拟素材中选择创作方向，点击标题进入分镜编辑。"
        }
      />
      {creator}
      <div className="filters">
        <label className="field flex items-center gap-2">
          <Search size={16} />
          <input
            type="search"
            aria-label="筛选选题"
            placeholder="搜索选题、受众、推荐理由"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          className="field"
          aria-label="筛选素材"
          value={asset}
          onChange={(e) => setAsset(e.target.value)}
        >
          <option value="">全部选题</option>
          <option value="draft">已有草稿</option>
          {data.assets.items.map((a) => (
            <option key={a.id} value={a.id}>
              {a.title}
            </option>
          ))}
        </select>
      </div>
      <div className="cards-grid">
        {items.map((t) => {
          const draft = data.drafts.find((d) => d.topicId === t.id);
          return (
            <article key={t.id} className="card pad flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <Cover topic={t} />
                <span className="muted">{t.audience}</span>
                {draft && (
                  <span className="tag ml-auto">草稿 V{draft.version}</span>
                )}
              </div>
              <h3>
                <button className="topic-title" onClick={() => open(t)}>
                  {t.title}
                </button>
              </h3>
              <p className="text-body flex-1">{t.reason}</p>
              <div className="flex justify-between gap-3">
                <button className="plain" onClick={() => inspect(t)}>
                  <Quote />
                  查看原话
                </button>
                <button className="link" onClick={() => open(t)}>
                  {draft ? "继续编辑" : "以此创作"}
                  <ArrowUpRight />
                </button>
              </div>
            </article>
          );
        })}
      </div>
      {!items.length && (
        <p className="card pad">
          {data.batchId && !data.topics.items.length
            ? "本批尚无已采纳的选题。选择上方素材后，可先离线试作。"
            : "没有匹配的选题，换个关键词或素材试试。"}
        </p>
      )}
    </>
  );
}

const kindLabels = {
  title: "开场标题",
  question: "学员提问",
  quote: "讲师原话",
  steps: "方法步骤",
  ending: "结尾",
};
type EditorProps = {
  review?: React.ReactNode;
  adapted?: boolean;
  actions?: React.ReactNode;
  script: Script;
  title: string;
  dirty: boolean;
  busy: boolean;
  save: () => void;
  onChange: (s: Script) => void;
  inspect: (ids?: string[]) => void;
  video: () => void;
};
export function Editor({
  review,
  adapted,
  actions,
  script,
  title,
  dirty,
  busy,
  save,
  onChange,
  inspect,
  video,
}: EditorProps) {
  function update(
    index: number,
    field: "caption" | "narration",
    value: string,
  ) {
    const scenes = script.scenes.map((s, i) =>
      i === index ? { ...s, [field]: value } : s,
    );
    onChange({ ...script, scenes });
  }
  const valid = script.scenes.every(
    (s) => s.narration.trim() && s.caption.trim(),
  );
  return (
    <>
      <Heading
        title="脚本创作"
        detail={
          "版本 V" +
          script.version +
          " · " +
          script.scenes.length +
          " 个分镜" +
          (dirty ? " · 有未保存的修改" : "")
        }
      >
        <div className="row-actions">
          {actions}
          <button
            className="secondary"
            disabled={dirty}
            onClick={() => download("script", script)}
          >
            <Download /> 导出脚本
          </button>
          <button
            className="primary"
            disabled={busy || !valid || !dirty}
            onClick={save}
          >
            <Save />
            {busy ? "保存中" : "保存草稿"}
          </button>
        </div>
      </Heading>
      <div className="card pad">
        <div className="flex flex-wrap items-center gap-3 justify-between mb-4">
          <h2 className="row-title mb-0!">
            <FileText />
            {title}
          </h2>
          <button className="link" onClick={() => inspect()}>
            <Quote />
            查看原话
          </button>
        </div>
        {review}
        <p className="muted mb-3">
          直引保留讲师原文。修改其他分镜后，请先保存再导出。
        </p>
        {script.scenes.map((s: Scene, i) => (
          <section key={s.id} className="scene">
            <div className="flex items-center gap-2 mb-3">
              <span className="number">{String(i + 1).padStart(2, "0")}</span>
              <b>
                {adapted
                  ? [
                      "原创开场",
                      "原创引入",
                      "讲师原话",
                      "原创示意",
                      "转述收束",
                    ][i]
                  : kindLabels[s.kind]}
              </b>
              {s.kind === "quote" && <LockKeyhole size={14} />}
              <button
                className="source ml-auto"
                onClick={() => inspect(s.sourceIds)}
              >
                {adapted && s.kind !== "quote" ? "相关素材" : "出处"}{" "}
                {s.sourceIds.map((k) => "#" + k).join(" ")}
              </button>
            </div>
            <div className="scene-fields">
              {(["caption", "narration"] as const).map((k) => {
                const field = k === "caption" ? "画面文字" : "旁白";
                return (
                  <label key={k}>
                    {field}
                    <textarea
                      aria-label={"分镜 " + (i + 1) + " " + field}
                      rows={3}
                      value={s[k]}
                      maxLength={3000}
                      readOnly={s.kind === "quote"}
                      disabled={busy}
                      aria-invalid={!s[k].trim()}
                      onChange={(e) => update(i, k, e.target.value)}
                    />
                  </label>
                );
              })}
            </div>
          </section>
        ))}
        <div className="flex items-center gap-3 flex-wrap justify-end mt-5">
          {!valid && <span className="error">画面文字和旁白不能为空</span>}
          {dirty ? (
            <button
              className="primary"
              disabled={!valid || busy}
              onClick={save}
            >
              保存草稿
            </button>
          ) : (
            <button className="primary" onClick={video}>
              查看视频任务 <ArrowRight />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
