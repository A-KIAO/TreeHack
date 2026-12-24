"use client";
import { useEffect, useState } from "react";
import type { WxReadResponse, WxReadStats } from "./wechat-reader.ts";

function localDay(offset = 0) {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
function summary(stats: WxReadStats) {
  const skipped = [
    stats.recalled ? `撤回 ${stats.recalled}` : "",
    stats.nonText ? `非文字 ${stats.nonText}` : "",
    stats.empty ? `空内容 ${stats.empty}` : "",
    stats.duplicates ? `重复 ${stats.duplicates}` : "",
  ].filter(Boolean);
  return [
    `可用文字 ${stats.kept} 条`,
    `读取 ${stats.raw} 条`,
    stats.linked ? `已建立 ${stats.linked} 条引用关系` : "",
    skipped.length ? `跳过：${skipped.join("、")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

export function WxReaderPanel({
  disabled,
  onRows,
  onStart,
}: {
  disabled?: boolean;
  onRows: (data: WxReadResponse) => void;
  onStart?: () => void;
}) {
  const [chat, setChat] = useState("");
  const [since, setSince] = useState(() => localDay(-6));
  const [until, setUntil] = useState(() => localDay());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [status, setStatus] = useState<boolean>();
  const [hint, setHint] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/materials/wechat", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!live) return;
        if (res.ok) {
          setStatus(Boolean(data.available));
          if (!data.available) setHint(data.hint ?? "");
        }
      })
      .catch(() => {
        if (live) setHint("无法确认 wechat-reader 的配置状态。");
      });
    return () => {
      live = false;
    };
  }, [refresh]);
  async function send(body: object) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    onStart?.();
    try {
      const res = await fetch("/api/materials/wechat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "读取失败，请稍后重试。");
      const result = data as WxReadResponse;
      onRows(result);
      setNotice(
        `读到「${result.source.name}」：${summary(result.stats)}。请在下方核对群代号、讲师和被引用的原话。`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "读取失败，请稍后重试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="muted">
        调用随包或本机已安装并完成授权读取的 wechat-reader，只执行只读的{" "}
        <code>wx read ... --json</code>，不取密钥、不重启微信、不调用模型。
        Windows 体验包请先按根目录“先读我.txt”运行「连接微信.cmd」。
        读取结果只用于下方的人工复核；时间段按北京时间，单次最多 31 天。
      </p>
      <div className="intake-grid">
        <label>
          微信群名或 wxid
          <input
            className="field"
            name="wechat-reader-chat"
            aria-label="微信群名或 wxid"
            maxLength={120}
            placeholder="填微信里显示的完整群名，或 wxid"
            value={chat}
            onChange={(e) => {
              setChat(e.target.value);
              setNotice("");
            }}
          />
        </label>
        <label>
          开始日期（北京时间）
          <input
            className="field"
            type="date"
            name="wechat-reader-since"
            aria-label="读取开始日期"
            value={since}
            onChange={(e) => setSince(e.target.value)}
          />
        </label>
        <label>
          结束日期（北京时间）
          <input
            className="field"
            type="date"
            name="wechat-reader-until"
            aria-label="读取结束日期"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </label>
      </div>
      <p className="muted">
        微信群显示名可以直接填，不需要先运行 wx find。只有重名或找不到时，才在终端运行读取器的{" "}
        <code>wx find 关键词</code> 查候选；它不是工作台里的按钮。
      </p>
      <div className="row-actions">
        <button
          type="button"
          className="primary"
          disabled={disabled || busy || !chat.trim() || !since || !until}
          onClick={() =>
            void send({
              action: "history",
              chat: chat.trim(),
              since,
              until,
            })
          }
        >
          {busy ? "读取中…" : "读取微信历史"}
        </button>
      </div>
      {status === false && hint && (
        <p className="muted">
          {hint}{" "}
          <button
            type="button"
            className="link"
            onClick={() => {
              setStatus(undefined);
              setHint("");
              setRefresh((value) => value + 1);
            }}
          >
            重新检测
          </button>
        </p>
      )}
      <details>
        <summary>没有直连？导入 wx read 的 JSON 输出</summary>
        <p className="muted">
          也可在已安装读取器的电脑运行{" "}
          <code>wx read &lt;群名&gt; --since … --until … --all --json</code>
          ，把完整 JSON 存为 UTF-8 文件后在这里选择。仍然是先核对、再确认导入。
        </p>
        <label>
          选择 wx read 的 JSON 文件
          <input
            type="file"
            name="wx-read-json"
            accept=".json,application/json"
            disabled={disabled || busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (file.size > 8 * 1024 * 1024) {
                setError("文件最多 8 MiB，请缩短读取日期范围。");
                return;
              }
              void file.text().then(
                (raw) => send({ action: "parse", raw }),
                () => setError("无法读取这个文件。"),
              );
            }}
          />
        </label>
      </details>
      {notice && (
        <p role="status" className="intake-check">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </>
  );
}
