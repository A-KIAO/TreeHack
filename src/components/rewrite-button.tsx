import { useState, useRef, useEffect } from "react";
import { Sparkles, KeyRound, ShieldCheck } from "lucide-react";
import { Modal } from "./ui";
import {
  providers,
  styles,
  brief,
  type Provider,
  type RewriteScope,
  type Style,
} from "../lib/ai-input.ts";
import {
  forgetProviderKey,
  loadProviderKey,
  rememberProviderKey,
} from "../lib/api-key-session.ts";
import { ScriptSchema, type Script } from "@/contracts";

function inScope(original: Script, next: Script, scope: RewriteScope) {
  return (
    original.id === next.id &&
    original.topicId === next.topicId &&
    original.version === next.version &&
    original.scenes.length === next.scenes.length &&
    original.scenes.every((s, i) => {
      const changed = next.scenes[i];
      if (
        s.id !== changed.id ||
        s.kind !== changed.kind ||
        JSON.stringify(s.sourceIds) !== JSON.stringify(changed.sourceIds)
      )
        return false;
      if (s.kind !== "quote" && (scope === "all" || scope === i + 1))
        return true;
      return s.caption === changed.caption && s.narration === changed.narration;
    })
  );
}
export function RewriteButton({
  script,
  disabled,
  apply,
}: {
  script: Script;
  disabled: boolean;
  apply: (script: Script) => void;
}) {
  const [open, setOpen] = useState(false);
  const firstEditable = script.scenes.findIndex((s) => s.kind !== "quote") + 1;
  const [scope, setScope] = useState<RewriteScope>(firstEditable);
  const material = open ? brief(script, scope) : [];
  const [provider, setProvider] = useState<Provider>("deepseek");
  const [style, setStyle] = useState<Style>("concise");
  const [key, setKey] = useState("");
  const [consent, setConsent] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    script: Script;
    model: string;
    tokens: number | null;
    elapsedMs: number;
  } | null>(null);
  const control = useRef<AbortController | null>(null);
  const selected = providers[provider];
  useEffect(() => {
    setKey(loadProviderKey(provider));
  }, [provider]);
  function reset() {
    control.current?.abort();
    control.current = null;
    setKey(loadProviderKey(provider));
    setConsent(false);
    setResult(null);
    setError("");
    setWaiting(false);
  }
  function close() {
    reset();
    setOpen(false);
  }
  async function run() {
    if (!consent || !key.trim() || waiting || disabled || !material.length)
      return;
    const c = new AbortController();
    control.current = c;
    setWaiting(true);
    setError("");
    try {
      const response = await fetch("/api/rewrite", {
        method: "POST",
        credentials: "omit",
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + key.trim(),
        },
        body: JSON.stringify({
          id: script.id,
          version: script.version,
          scope,
          style,
          provider,
          consent,
        }),
        signal: c.signal,
      });
      const payload = await response.json();
      if (c.signal.aborted) return;
      if (!response.ok) {
        setError(payload.error || "未生成建议，请稍后再试。");
        return;
      }
      const parsed = ScriptSchema.safeParse(payload.script);
      if (!parsed.success || !inScope(script, parsed.data, scope)) {
        setError("建议超出改稿范围或版本已变化，已保留原稿。");
        return;
      }
      if (
        script.scenes.every(
          (s, i) =>
            s.caption === parsed.data.scenes[i].caption &&
            s.narration === parsed.data.scenes[i].narration,
        )
      ) {
        setError("模型没有给出不同的内容，可换个方向再试。");
        return;
      }
      setResult({ ...payload, script: parsed.data });
    } catch {
      if (!c.signal.aborted) setError("请求没有完成，请检查本机服务。");
    } finally {
      if (!c.signal.aborted) {
        setConsent(false);
        setWaiting(false);
      }
    }
  }
  return (
    <>
      <button
        className="secondary ai-trigger"
        disabled={disabled || !firstEditable}
        title={
          !firstEditable
            ? "讲师直引已锁定"
            : disabled
              ? "先保存当前修改"
              : "基于已保存版本生成建议"
        }
        onClick={() => {
          setScope(firstEditable);
          setKey(loadProviderKey(provider));
          setOpen(true);
        }}
      >
        <Sparkles />
        AI 改稿
      </button>
      {open && (
        <Modal title={result ? "审核修改建议" : "AI 改稿"} close={close}>
          <div className="ai-body">
            {result ? (
              <>
                <p className="tag">
                  {selected.name} · {(result.elapsedMs / 1000).toFixed(1)} 秒 ·{" "}
                  {result.tokens ?? "未返回"} tokens
                </p>
                <p>
                  {scope === "all"
                    ? "仅替换下列内容，讲师直引和来源保持不变。"
                    : `仅替换分镜 ${scope}，其他分镜和出处保持不变。`}
                  采纳后仍需保存。
                </p>
                {result.script.scenes.map((s, i) => {
                  const old = script.scenes[i];
                  if (
                    !old ||
                    old.kind === "quote" ||
                    (s.caption === old.caption && s.narration === old.narration)
                  )
                    return null;
                  return (
                    <section className="edit-compare" key={s.id}>
                      <b>分镜 {i + 1}</b>
                      {(["caption", "narration"] as const).map(
                        (k) =>
                          old[k] !== s[k] && (
                            <div key={k}>
                              <small>
                                {k === "caption" ? "画面文字" : "旁白"}
                              </small>
                              <p className="old">{old[k]}</p>
                              <p className="new">{s[k]}</p>
                            </div>
                          ),
                      )}
                    </section>
                  );
                })}
                <div className="ai-actions">
                  <button className="secondary" onClick={close}>
                    保留原稿
                  </button>
                  <button
                    className="primary"
                    onClick={() => {
                      apply(result.script);
                      close();
                    }}
                  >
                    采纳到草稿
                  </button>
                </div>
              </>
            ) : (
              <>
                <label>
                  改稿范围
                  <select
                    aria-label="改稿范围"
                    disabled={waiting}
                    value={scope}
                    onChange={(e) => {
                      reset();
                      setScope(
                        e.target.value === "all"
                          ? "all"
                          : Number(e.target.value),
                      );
                    }}
                  >
                    {script.scenes.map((s, i) => (
                      <option
                        key={s.id}
                        value={i + 1}
                        disabled={s.kind === "quote"}
                      >
                        分镜 {i + 1} ·{" "}
                        {s.kind === "quote"
                          ? "讲师原话（锁定）"
                          : Array.from(s.caption).slice(0, 24).join("")}
                      </option>
                    ))}
                    <option value="all">整稿 · 跳过讲师原话</option>
                  </select>
                </label>
                <p className="muted">
                  {scope === "all"
                    ? `将发送 ${material.length} 幕的文字，讲师直引除外。`
                    : `只发送分镜 ${scope} 的画面文字和旁白，其他分镜保持不变。`}
                </p>
                <div className="ai-selects">
                  <label>
                    选择模型
                    <select
                      aria-label="选择模型"
                      value={provider}
                      disabled={waiting}
                      onChange={(e) => {
                        reset();
                        setProvider(e.target.value as Provider);
                      }}
                    >
                      {Object.entries(providers).map(([id, p]) => (
                        <option value={id} key={id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    改稿方向
                    <select
                      aria-label="改稿方向"
                      value={style}
                      disabled={waiting}
                      onChange={(e) => {
                        setStyle(e.target.value as Style);
                        setConsent(false);
                      }}
                    >
                      {Object.entries(styles).map(([id, s]) => (
                        <option key={id} value={id}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="key-label">
                  <span>
                    <KeyRound size={16} />
                    {selected.platform} API Key
                  </span>
                  <input
                    aria-label="API Key"
                    type="password"
                    autoComplete="off"
                    placeholder="粘贴本次调用的密钥"
                    disabled={waiting}
                    maxLength={256}
                    value={key}
                    onChange={(e) => {
                      setKey(e.target.value);
                      rememberProviderKey(provider, e.target.value);
                    }}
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
                <p className="muted">
                  只在本机转发给所选平台。密钥只记在当前标签页，关闭标签页或清除后失效，不写入工作台数据库。
                </p>
                <details className="ai-payload">
                  <summary>查看将发送的分镜文字 · V{script.version}</summary>
                  <p>
                    仅提交以下内容和改稿要求。已遮盖常见手机、邮箱，请自行核查其余隐私。
                  </p>
                  {material.map((s) => (
                    <section key={s.n}>
                      <b>分镜 {s.n}</b>
                      <p>画面文字 · {s.caption}</p>
                      <p>旁白 · {s.narration}</p>
                    </section>
                  ))}
                </details>
                <label className="consent">
                  <input
                    type="checkbox"
                    disabled={waiting}
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>
                    我已核对内容并同意发送给{selected.platform}
                    ，费用由本次密钥所属账户承担。
                  </span>
                </label>
                {error && (
                  <p role="alert" className="error">
                    {error}
                  </p>
                )}
                <div className="ai-actions">
                  <span className="muted">
                    <ShieldCheck size={16} />
                    原稿保持不变
                  </span>
                  <button
                    className="primary"
                    onClick={run}
                    disabled={!key.trim() || !consent || waiting}
                  >
                    {waiting ? "生成中…" : "生成建议"}
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
