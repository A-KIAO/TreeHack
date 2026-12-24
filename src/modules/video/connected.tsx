import { useEffect, useRef, useState } from "react";
import { Clapperboard, Download, Film, FileCheck, ScanEye } from "lucide-react";
import type { Section } from "../../components/dashboard";
import { Heading, download } from "../../components/ui";
import type { Result } from "@/contracts";
import type { LocalWorkspace } from "../creation/studio.ts";
import type { VideoReply } from "../../lib/video-engine.ts";
import type { Work } from "../../lib/works.ts";
const names = {
  idle: "等待渲染",
  queued: "排队中",
  rendering: "渲染中",
  succeeded: "已完成",
  failed: "生成失败",
};
export function ConnectedVideo({
  data,
  edit,
  inspect,
  change,
  go,
}: {
  go: (section: Section, task?: string) => void;
  data: LocalWorkspace;
  edit: () => void;
  inspect: () => void;
  change: (result: Result) => void;
}) {
  const { script, result } = data;
  const needsReview =
    data.creation && data.creation.approvedVersion !== script.version;
  const [response, setResponse] = useState<VideoReply>({ result });
  const [display, setDisplay] = useState<"narration" | "caption">("narration");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = useRef(change);
  const alive = useRef(true);
  const active = useRef(false);
  const { plan, seconds, renderSeconds } = response;
  const pending = result.status === "queued" || result.status === "rendering";
  const title = data.topics.items.find((t) => t.id === script.topicId)!.title;
  const files = result.files;
  useEffect(() => {
    current.current = change;
  }, [change]);
  async function call(action: "preview" | "start" | "status") {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: script.id,
          version: script.version,
          action,
          display,
        }),
      });
      const payload = await res.json();
      if (!alive.current) return;
      if (!res.ok) {
        setError(payload.error || "视频服务暂不可用");
        return;
      }
      setResponse((old) => ({ ...payload, plan: payload.plan ?? old.plan }));
      current.current(payload.result);
    } catch {
      if (alive.current) setError("请求失败，请检查本机工作台。");
    } finally {
      active.current = false;
      if (alive.current) setBusy(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    void call("status");
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!pending || busy || error) return;
    const timer = setTimeout(() => void call("status"), 1400);
    return () => clearTimeout(timer);
  }, [pending, busy, error, response]);
  return (
    <>
      <Heading title="视频中心" detail="拾句 Motion · 本机渲染 · 720 × 1280">
        <div className="row-actions">
          <button className="secondary" onClick={() => go("works")}>
            作品记录
          </button>
          <button className="secondary" onClick={edit}>
            返回改稿
          </button>
        </div>
      </Heading>
      <section className="card pad render-layout">
        <div className="player-shell">
          {files ? (
            <video
              controls
              playsInline
              preload="metadata"
              poster={files.cover}
              src={files.video}
              aria-label="成片预览"
            />
          ) : (
            <div className="poster">
              <Clapperboard size={54} />
              <strong>{pending ? result.progress + "%" : "9 : 16"}</strong>
              <span>{names[result.status]}</span>
            </div>
          )}
        </div>
        <div className="render-detail">
          <div className="row-actions">
            <span className="tag">
              <Film size={15} />
              {names[result.status]}
            </span>
            <span className="muted">
              脚本 V{script.version} · {script.scenes.length} 幕
            </span>
          </div>
          <h2>{title}</h2>
          {needsReview && (
            <p className="error">脚本已修改，请返回改稿并审核当前版本。</p>
          )}
          {data.creation && (
            <p className="muted">
              封面建议「{data.creation.cover}
              」和分镜设计随发布单保存。画面保留引用出处。
            </p>
          )}
          {pending && (
            <progress aria-label="渲染进度" max={100} value={result.progress} />
          )}
          {error || result.error ? (
            <p className="error" role="alert">
              {error || result.error}
            </p>
          ) : null}
          {files && (
            <>
              <p className="muted">
                {seconds !== undefined
                  ? "片长 " + seconds.toFixed(1) + " 秒"
                  : ""}
                {renderSeconds !== undefined
                  ? " · 渲染 " + renderSeconds.toFixed(1) + " 秒"
                  : ""}
              </p>
              <button
                className="primary"
                onClick={() => go("publish", files.video.split("/").at(-2))}
              >
                准备发布
              </button>
              <Downloads files={files} />
            </>
          )}
          <fieldset className="display-choices" disabled={pending || busy}>
            <legend>下一次生成时显示</legend>
            {(["narration", "caption"] as const).map((k, i) => (
              <label key={k}>
                <input
                  type="radio"
                  name="screen"
                  checked={display === k}
                  onChange={() => {
                    setDisplay(k);
                    setResponse((old) => ({ ...old, plan: undefined }));
                  }}
                />
                {i ? "画面文字" : "旁白文字"}
              </label>
            ))}
          </fieldset>
          <p className="muted">
            保留讲师原话，含背景音乐，无人声。成片自动存入本机作品库。
          </p>
          <div className="row-actions">
            {!pending && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void call("preview")}
              >
                <ScanEye />
                预览分镜
              </button>
            )}
            {pending ? (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => void call("status")}
              >
                刷新进度
              </button>
            ) : (
              <button
                className={files ? "secondary" : "primary"}
                disabled={busy || needsReview}
                onClick={() => void call("start")}
              >
                <Clapperboard />
                {files
                  ? "重新生成"
                  : result.status === "failed"
                    ? "重试生成"
                    : "生成视频"}
              </button>
            )}
            <button
              className="plain"
              onClick={() => download("script", script)}
            >
              导出脚本
            </button>
          </div>
          <div className="row-actions">
            <b>
              <FileCheck size={17} />
              {plan
                ? plan.shots.length +
                  " 个镜头 · 预计 " +
                  plan.duration.toFixed(1) +
                  " 秒"
                : "脚本旁白"}
            </b>
            <button className="link" onClick={inspect}>
              查看原话
            </button>
          </div>
          <ol className="scene-list">
            {(plan
              ? plan.shots.map((s) => s.text)
              : script.scenes.map((s) =>
                  display === "narration" ? s.narration : s.caption,
                )
            ).map((t, i) => (
              <li key={i}>
                <span>{i + 1}</span>
                {t}
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
export function Downloads({ files }: { files: Work["files"] }) {
  return (
    <div className="row-actions">
      {(
        [
          ["video", "视频"],
          ["cover", "封面"],
          ["publish", "发布单"],
        ] as const
      ).map(([k, n]) => (
        <a
          key={k}
          className={k === "video" ? "primary" : "secondary"}
          href={files[k] + "?download=1"}
          download
        >
          <Download size={16} />
          下载{n}
        </a>
      ))}
    </div>
  );
}
