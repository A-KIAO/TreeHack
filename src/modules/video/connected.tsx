import { useEffect, useRef, useState } from "react";
import { Clapperboard, Download, Film, FileCheck, ScanEye } from "lucide-react";
import type { Section } from "../../components/dashboard";
import { Heading, download } from "../../components/ui";
import { GuideHint } from "../../components/onboarding";
import type { Result } from "@/contracts";
import type { LocalWorkspace } from "../creation/studio.ts";
import type { VideoReply } from "../../lib/video-engine.ts";
import type { Work } from "../../lib/works.ts";
import { defaults, themeNames, type Settings } from "./styles";
import { MotionReview, RenderOptions } from "./render-options";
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
  const [engineVersion, setEngineVersion] =
    useState<VideoReply["engineVersion"]>();
  const [settings, setSettings] = useState(defaults);
  const [example, setExample] = useState(false);
  const modern = engineVersion === "0.7";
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
  const shots = useRef<HTMLDivElement>(null);
  const task = files?.video.split("/").at(-2);
  useEffect(() => {
    // Keep the render controls and the start of the plan together on shorter laptop screens.
    if (plan) shots.current?.scrollIntoView({ block: "start" });
  }, [plan]);
  useEffect(() => {
    current.current = change;
  }, [change]);
  function update(patch: Partial<Settings>) {
    setSettings((old) => ({ ...old, ...patch }));
    if (patch.theme) setExample(true);
    setResponse((old) => ({ ...old, plan: undefined }));
  }
  async function call(action: "preview" | "start" | "status", probe = false) {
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
          probe,
          ...(modern && action !== "status" ? { settings } : {}),
        }),
      });
      const payload = await res.json();
      if (!alive.current) return;
      if (!res.ok) {
        setError(payload.error || "视频服务暂不可用");
        return;
      }
      if (payload.engineVersion) setEngineVersion(payload.engineVersion);
      if (action === "start") setExample(false);
      if (probe && payload.output) {
        setDisplay(payload.output.display);
        if (payload.output.settings) setSettings(payload.output.settings);
      }
      setResponse((old) => ({
        ...payload,
        output: action === "preview" ? old.output : payload.output,
        plan: payload.plan ?? old.plan,
      }));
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
    void call("status", true);
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!pending || busy || error) return;
    const timer = setTimeout(() => void call("status"), 1400);
    return () => clearTimeout(timer);
  }, [pending, busy, error, response]);
  function nextHint() {
    if (needsReview) return "点「返回改稿」，审核当前版本后再来生成。";
    if (error) return "请查看下方提示。若引擎未连接，启动后再试一次。";
    if (pending) return "请保持工作台运行。生成完成后，视频会自动存入作品库。";
    if (files)
      return "点「查看本条作品」核对成片和原话。重新生成会保留这一条。";
    if (result.status === "failed")
      return "请查看失败原因，修正后点「重试生成」。";
    if (plan)
      return (
        "已拆成 " +
        plan.shots.length +
        " 个镜头。核对下方文字后点「生成视频」。"
      );
    return "直接点「生成视频」即可。想先核对文字和时长，可点「预览分镜」。";
  }
  return (
    <>
      <Heading
        title="视频中心"
        detail={
          "拾句 Motion" +
          (engineVersion ? " " + engineVersion : "") +
          " · 本机渲染 · 9∶16 竖屏"
        }
      >
        <div className="row-actions">
          <button className="secondary" onClick={() => go("works")}>
            作品记录
          </button>
          <button className="secondary" onClick={edit}>
            返回改稿
          </button>
        </div>
      </Heading>
      <GuideHint step={files ? 3 : needsReview ? 1 : 2}>{nextHint()}</GuideHint>
      <section className="card pad render-layout">
        <div className="player-shell motion-player">
          {modern && files && (
            <div className="shelf-tabs" role="group" aria-label="预览内容">
              <button aria-pressed={!example} onClick={() => setExample(false)}>
                本次成片
              </button>
              <button aria-pressed={example} onClick={() => setExample(true)}>
                风格示例
              </button>
            </div>
          )}
          {modern && !pending && (!files || example) ? (
            <figure className="motion-example">
              <img
                width={360}
                height={640}
                src={"/video-styles/" + settings.theme + ".webp"}
                alt={themeNames[settings.theme] + "风格示例"}
              />
              <figcaption>
                {themeNames[settings.theme]} · 模拟文案示例
              </figcaption>
            </figure>
          ) : files ? (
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
              <div className="row-actions">
                <button className="primary" onClick={() => go("works", task)}>
                  查看本条作品
                </button>
                <button
                  className="secondary"
                  onClick={() => go("publish", task)}
                >
                  准备发布
                </button>
              </div>
              <Downloads files={files} />
              <MotionReview
                key={files.video}
                video={files.video}
                settings={response.output?.settings}
                review={response.output?.review}
              />
            </>
          )}
          {modern && (
            <RenderOptions
              disabled={pending || busy}
              settings={settings}
              update={update}
            />
          )}
          <fieldset className="display-choices" disabled={pending || busy}>
            <legend>画面显示内容</legend>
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
          <div className="row-actions render-actions" ref={shots}>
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
          <p className="muted">
            {modern
              ? settings.bgm
                ? "有配乐，无人声。"
                : "静音版。"
              : engineVersion
                ? "有配乐，无人声。"
                : null}
            讲师原话保持不变，成片会自动存入作品库。
          </p>
          <div className="row-actions">
            <b aria-live="polite">
              <FileCheck size={17} />
              {plan
                ? plan.shots.length +
                  " 个镜头 · 预计 " +
                  plan.duration.toFixed(1) +
                  " 秒"
                : display === "caption"
                  ? "画面文字预览"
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
