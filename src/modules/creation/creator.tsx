import { useState, useRef, useEffect } from "react";
import {
  BookOpen,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  Layers3,
  FileCheck2,
} from "lucide-react";
import { Modal } from "../../components/ui";
import { providers, type Provider } from "../../lib/ai-input.ts";
import {
  forgetProviderKey,
  loadProviderKey,
  rememberProviderKey,
} from "../../lib/api-key-session.ts";
import {
  assetLabels,
  type Asset,
  type Workspace,
  type Script,
} from "@/contracts";
import {
  cases,
  parts,
  template,
  localIdea,
  formatMaterial,
  scriptBrief,
  makeScenes,
  sum,
  type Idea,
  type Plan,
  type PickTitle,
  type LocalWorkspace,
} from "./studio.ts";

type Done = (w: Workspace) => void;
async function submit(body: object, key?: string, signal?: AbortSignal) {
  const res = await fetch("/api/create", {
    method: "POST",
    signal,
    credentials: "omit",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: "Bearer " + key.trim() } : {}),
    },
    body: JSON.stringify(body),
  });
  const answer = await res.json();
  if (!res.ok) throw Error(answer.error || "本机请求失败，请重试。");
  return answer;
}
function RequestForm({
  asset,
  batchId,
  selection,
  provider,
  setProvider,
  done,
  back,
}: {
  asset: Asset;
  batchId?: string;
  selection?: { idea: Idea; pick: PickTitle };
  provider: Provider;
  setProvider: (p: Provider) => void;
  done: (v: {
    ideas?: Idea[];
    plan?: Plan;
    model: string;
    tokens: number | null;
    elapsedMs: number;
  }) => void;
  back: () => void;
}) {
  const [key, setKey] = useState(""),
    [ok, setOk] = useState(false),
    [waiting, setWaiting] = useState(false),
    [error, setError] = useState("");
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);
  useEffect(() => {
    setKey(loadProviderKey(provider));
  }, [provider]);
  const brief = selection
    ? scriptBrief(asset, selection.idea, selection.pick)
    : undefined;
  const input = brief ?? formatMaterial(asset);
  async function run() {
    if (waiting || !ok || !key.trim()) return;
    const c = new AbortController();
    control.current = c;
    setWaiting(true);
    setError("");
    setOk(false);
    try {
      const reply = await submit(
        {
          action: selection ? "plan" : "ideas",
          assetId: asset.id,
          batchId,
          provider,
          consent: true,
          ...selection,
        },
        key,
        c.signal,
      );
      if (!c.signal.aborted) done(reply);
    } catch (e) {
      if (!c.signal.aborted)
        setError(e instanceof Error ? e.message : "生成失败，请重试。");
    } finally {
      if (!c.signal.aborted) setWaiting(false);
    }
  }
  return (
    <div className="ai-body creator-body">
      <p className="tag">
        {input.theme} · {selection ? "五幕脚本" : "生成 1–3 个选题"}
      </p>
      <label>
        选择模型
        <select
          aria-label="选择模型"
          disabled={waiting}
          value={provider}
          onChange={(e) => {
            setProvider(e.target.value as Provider);
            setKey("");
            setOk(false);
            setError("");
          }}
        >
          {Object.entries(providers).map(([k, p]) => (
            <option key={k} value={k}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {providers[provider].platform} API Key
        <input
          type="password"
          autoComplete="off"
          aria-label="API Key"
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            rememberProviderKey(provider, e.target.value);
          }}
          maxLength={256}
          disabled={waiting}
          placeholder="在当前标签页内记住，关闭标签页清除"
        />
      </label>
      {key && (
        <button
          type="button"
          className="link"
          disabled={waiting}
          onClick={() => {
            forgetProviderKey(provider);
            setKey("");
          }}
        >
          清除本页记住的密钥
        </button>
      )}
      <details className="ai-payload" open>
        <summary>核对发送内容</summary>
        <p>
          {input.assetType && assetLabels[input.assetType]} {input.theme}
        </p>
        {input.question && <p>{input.question}</p>}
        {input.answers.map((a) => (
          <p key={a.n}>
            {a.n} · {a.text}
          </p>
        ))}
        {brief && (
          <>
            <p>
              {brief.title} · {brief.cover}
            </p>
            <p>
              {brief.audience} · {brief.claim}
            </p>
            <p>{brief.limits}</p>
          </>
        )}
      </details>
      <p className="muted">
        本次仅发送以上素材与创作要求。已遮盖常见联系方式，请核对其余隐私。密钥只记在当前标签页，关闭标签页或清除后失效，不写入本机数据库。
      </p>
      <label className="consent">
        <input
          type="checkbox"
          checked={ok}
          onChange={(e) => setOk(e.target.checked)}
          disabled={waiting}
        />
        我已核对并同意发给{providers[provider].platform}
        ，本次费用由密钥账户承担。
      </label>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="ai-actions">
        <button className="plain" onClick={back}>
          返回
        </button>
        <button
          className="primary"
          disabled={!ok || !key.trim() || waiting}
          onClick={run}
        >
          {waiting ? "生成中…" : selection ? "生成脚本" : "生成选题"}
        </button>
      </div>
    </div>
  );
}
function Storyboard({
  scenes,
  visuals,
}: {
  scenes: Script["scenes"];
  visuals: string[];
}) {
  return (
    <div className="story-list">
      {scenes.map((s, i) => (
        <section key={s.id}>
          <div>
            <b>
              0{i + 1}　{parts[i].label}
            </b>
            <small>
              {parts[i].time} 秒 · {["原创", "原创", "直引", "原创", "转述"][i]}
            </small>
          </div>
          {i !== 2 && <strong>{s.caption}</strong>}
          <p>{s.narration}</p>
          <details>
            <summary>画面建议与依据</summary>
            <p>{visuals[i]}</p>
            <p>
              {i === 2 ? "原话" : "相关素材"}　{s.sourceIds.join(" · ")}
            </p>
          </details>
        </section>
      ))}
    </div>
  );
}
function Scores({ idea }: { idea: Idea }) {
  return idea.topicScores && idea.titleScores ? (
    <details className="idea-score">
      <summary>
        AI 预审　选题 {sum(idea.topicScores)}　推荐标题 {sum(idea.titleScores)}
        <span>评分依据</span>
      </summary>
      <p>选题按痛点、认知、实用、逻辑、画面、独立性评分</p>
      <p>{idea.topicScores.join(" / ")}　满分 20 / 25 / 20 / 15 / 10 / 10</p>
      <p>标题按相关、利益、好奇、清晰、差异、兑现评分</p>
      <p>{idea.titleScores.join(" / ")}　满分 25 / 20 / 20 / 15 / 10 / 10</p>
      <p>预审仅供比较，不能预测播放量。</p>
    </details>
  ) : null;
}
type Step = "ideas" | "choose" | "plan" | "review";
export function Creator({
  assets,
  batchId,
  filter,
  done,
  switchSource,
}: {
  assets: Asset[];
  batchId?: string;
  filter: string;
  done: Done;
  switchSource?: () => void;
}) {
  const [id, setId] = useState(
    assets.find((a) => a.id === filter)?.id ?? assets[0].id,
  );
  const [step, setStep] = useState<Step | null>(null);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [index, setIndex] = useState(0);
  const [pick, setPick] = useState<PickTitle>(0);
  const [showCases, setShowCases] = useState(false);
  const [plan, setPlan] = useState<Plan>();
  const [confirmed, setConfirmed] = useState(false),
    [pending, setPending] = useState(false),
    [error, setError] = useState(""),
    [note, setNote] = useState("");
  const [model, setModel] = useState<Provider>("deepseek");
  const example = showCases ? cases[index] : undefined;
  const source = assets.find((a) => a.id === id) ?? assets[0];
  const asset = example?.asset ?? source;
  const idea = example?.idea ?? ideas[index];
  const options = showCases ? cases.map((c) => c.idea) : ideas;
  const original =
    example?.plan && pick === idea.recommended ? example.plan : undefined;
  function start(mode: "case" | "offline" | "ai") {
    setIndex(0);
    setShowCases(mode === "case");
    setPlan(undefined);
    setNote("");
    setError("");
    setConfirmed(false);
    const first = mode === "case" ? cases[0].idea : localIdea(source);
    setIdeas([first]);
    setPick(first.recommended);
    setStep(mode === "ai" ? "ideas" : "choose");
  }
  function review(value: Plan) {
    try {
      makeScenes(asset, value);
      setPlan(value);
      setConfirmed(false);
      setStep("review");
      setError("");
    } catch {
      setError("素材较长，请选择更短的回答或精简脚本。");
      setStep("choose");
    }
  }
  async function accept() {
    if (!confirmed || pending) return;
    setPending(true);
    setError("");
    try {
      done(
        await submit({
          action: "accept",
          assetId: asset.id,
          batchId,
          idea,
          pick,
          plan,
          confirmed,
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败");
      setPending(false);
    }
  }
  const title = step
    ? {
        ideas: "AI 选题",
        choose: showCases ? "创作案例" : "选择标题",
        plan: "AI 起稿",
        review: "审核五幕脚本",
      }[step]
    : "";
  return (
    <>
      <section className="creator-strip">
        <div className="creator-head">
          <span className="creator-icon">
            <Layers3 />
          </span>
          <div>
            <b>从素材到脚本</b>
            <p>
              {batchId
                ? (source.editorNote ??
                  "离线试作无需密钥。使用 AI 前请核对授权和发送内容。")
                : "AI 推荐选题和双标题，选定后再起稿。试用案例无需密钥。"}
            </p>
          </div>
        </div>
        <div className="creator-controls">
          <select
            aria-label="创作素材"
            value={id}
            onChange={(e) => setId(e.target.value)}
          >
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title}
              </option>
            ))}
          </select>
          <button className="primary" onClick={() => start("ai")}>
            <Sparkles />
            AI 选题
          </button>
          <button className="secondary" onClick={() => start("offline")}>
            离线试作
          </button>
          {!batchId && (
            <button className="link" onClick={() => start("case")}>
              <BookOpen size={16} />
              创作案例
            </button>
          )}
          {switchSource && (
            <button className="link" onClick={switchSource}>
              {batchId || source.id.startsWith("pdf-")
                ? "切回模拟问答"
                : "切到课程草稿"}
            </button>
          )}
        </div>
      </section>
      {step && (
        <Modal
          key={step}
          title={title}
          close={() => {
            if (!pending) setStep(null);
          }}
        >
          {step === "ideas" || step === "plan" ? (
            <RequestForm
              batchId={batchId}
              asset={asset}
              selection={step === "plan" ? { idea, pick } : undefined}
              provider={model}
              setProvider={setModel}
              back={() => setStep(step === "plan" ? "choose" : null)}
              done={(reply) => {
                setNote(
                  reply.model +
                    " · " +
                    (reply.elapsedMs / 1000).toFixed(1) +
                    " 秒 · " +
                    (reply.tokens ?? "—") +
                    " tokens",
                );
                if (reply.ideas) {
                  setIdeas(reply.ideas);
                  setIndex(0);
                  setPick(reply.ideas[0].recommended);
                  setStep("choose");
                }
                if (reply.plan) review(reply.plan);
              }}
            />
          ) : (
            <div className="ai-body creator-body">
              {note && <small>{note}</small>}
              {step === "choose" ? (
                <>
                  {options.length > 1 && (
                    <select
                      aria-label="候选选题"
                      value={index}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        setIndex(n);
                        setPick(options[n].recommended);
                        setError("");
                      }}
                    >
                      {options.map((item, i) => (
                        <option value={i} key={i}>
                          {i + 1} / {options.length}　
                          {showCases
                            ? cases[i].asset.title
                            : item.variants[item.recommended].title}
                          {showCases && cases[i].plan ? " · 含分镜" : ""}
                        </option>
                      ))}
                    </select>
                  )}
                  <p className="muted">
                    {example
                      ? "金穗流光 · 课程节选 · PDF 第 " + example.page + " 页"
                      : note
                        ? "模型推荐"
                        : "离线模板"}
                    　{idea.audience}
                  </p>
                  <h3>{idea.claim}</h3>
                  <div className="variants">
                    {idea.variants.map((v, i) => (
                      <label key={i} className={pick === i ? "chosen" : ""}>
                        <input
                          type="radio"
                          name="variant"
                          aria-label={"标题 " + (i ? "B" : "A")}
                          checked={pick === i}
                          onChange={() => setPick(i as PickTitle)}
                        />
                        <span>
                          <small>
                            {i ? "B" : "A"} · {v.mechanism}
                            {idea.recommended === i ? "　推荐" : ""}
                          </small>
                          <b>{v.title}</b>
                          <span>封面　{v.cover}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <Scores idea={idea} />
                  <p>{idea.reason}</p>
                  <details className="ai-payload">
                    <summary>原话依据与创作边界</summary>
                    {asset.answers.map((r) => (
                      <p key={r.messageId}>
                        #{r.messageId}　{r.text}
                      </p>
                    ))}
                    <p>{idea.limits}</p>
                  </details>
                  <div className="ai-actions">
                    <button
                      className="secondary"
                      onClick={() =>
                        review(original ?? template(asset, idea, pick))
                      }
                    >
                      {original ? "查看原版分镜" : "套用五幕模板"}
                    </button>
                    <button className="primary" onClick={() => setStep("plan")}>
                      <Sparkles />
                      AI 起稿
                    </button>
                  </div>
                </>
              ) : (
                plan && (
                  <>
                    <h3>{idea.variants[pick].title}</h3>
                    <p className="muted">
                      {example
                        ? "课程节选 · 第 " + example.page + " 页"
                        : asset.title}
                      　·　封面「{idea.variants[pick].cover}」
                    </p>
                    <p>{idea.limits}</p>
                    <p className="muted">
                      时间为创作建议。渲染引擎按旁白自动拆句，画面建议随发布单保留。
                    </p>
                    <Storyboard
                      scenes={makeScenes(asset, plan)}
                      visuals={plan.visuals}
                    />
                    <label className="consent">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                      />
                      我已核对原话及改写，同意将本稿用于视频制作。
                    </label>
                    <div className="ai-actions">
                      <button
                        className="plain"
                        disabled={pending}
                        onClick={() => setStep("choose")}
                      >
                        返回选题
                      </button>
                      <button
                        className="primary"
                        disabled={!confirmed || pending}
                        onClick={accept}
                      >
                        <FileCheck2 />
                        {pending ? "保存中…" : "采纳并保存"}
                      </button>
                    </div>
                  </>
                )
              )}
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

export function Review({
  data,
  disabled,
  done,
}: {
  data: LocalWorkspace;
  disabled: boolean;
  done: Done;
}) {
  const [open, setOpen] = useState(false),
    [waiting, setWaiting] = useState(false),
    [error, setError] = useState("");
  const c = data.creation;
  if (!c) return null;
  const ready = c.approvedVersion === data.script.version;
  async function confirm() {
    setWaiting(true);
    try {
      done(
        await submit({
          action: "approve",
          id: data.script.id,
          version: data.script.version,
          confirmed: true,
        }),
      );
      setOpen(false);
    } catch {
      setError("审核未完成，请刷新并检查脚本版本。");
    } finally {
      setWaiting(false);
    }
  }
  return (
    <div className="creator-review">
      <div>
        <b>
          {disabled
            ? "修改后需保存并复审"
            : ready
              ? "已审核 · V" + data.script.version
              : "待复审 · V" + data.script.version}
        </b>
        　封面「{c.cover}」
      </div>
      <button
        className="link"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {ready ? "分镜与选题依据" : "审核当前版本"}
        <ArrowRight size={15} />
      </button>
      {open && (
        <Modal
          title={ready ? "创作依据" : "审核当前版本"}
          close={() => {
            if (!waiting) setOpen(false);
          }}
        >
          <div className="ai-body creator-body">
            <p>{c.idea.reason}</p>
            <p>{c.idea.limits}</p>
            <Scores idea={c.idea} />
            <Storyboard scenes={data.script.scenes} visuals={c.visuals} />
            {!ready && (
              <button className="primary" disabled={waiting} onClick={confirm}>
                <CheckCircle2 />
                确认审核通过
              </button>
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </Modal>
      )}
    </div>
  );
}
