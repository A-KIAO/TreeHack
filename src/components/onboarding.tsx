import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ArrowRight, Check, ChevronRight, Compass } from "lucide-react";
import type { LocalWorkspace } from "../modules/creation/studio.ts";
import type { Section } from "./dashboard";

const preference = "shiju.guide.v1";
type GuideControls = { open: boolean; setOpen: (open: boolean) => void };
const Guide = createContext<GuideControls | null>(null);

// A fresh browser on a workspace with existing work should never present a sample as the current draft.
export function isStarter(w: LocalWorkspace) {
  return (
    !w.batchId &&
    !w.alternate &&
    w.messages.source.mode === "mock" &&
    w.messages.source.platform === "demo" &&
    w.script.id === "s-t01" &&
    w.script.version === 1 &&
    w.drafts.length === 1 &&
    w.result.status === "idle"
  );
}

export function GuideProvider({
  initial,
  children,
}: {
  initial: LocalWorkspace;
  children: ReactNode;
}) {
  const [open, setVisible] = useState<boolean | null>(null);
  function setOpen(value: boolean) {
    setVisible(value);
    try {
      localStorage.setItem(preference, value ? "on" : "off");
    } catch {
      /* The guide still works in this tab. */
    }
  }
  useEffect(() => {
    let saved = null;
    try {
      saved = localStorage.getItem(preference);
    } catch {
      /* Storage is optional. */
    }
    if (saved === null && isStarter(initial)) setOpen(true);
    else setVisible(saved === "on");
  }, [initial]);
  return (
    <Guide.Provider value={open === null ? null : { open, setOpen }}>
      {children}
    </Guide.Provider>
  );
}

export function GuideLauncher({ closeHelp }: { closeHelp?: () => void }) {
  const guide = useContext(Guide);
  if (!guide || (guide.open && !closeHelp)) return null;
  return (
    <button
      className={closeHelp ? "secondary" : "plain"}
      onClick={() => {
        guide.setOpen(true);
        closeHelp?.();
        requestAnimationFrame(() => {
          const target = document.querySelector<HTMLElement>("[data-guide]");
          target?.focus({ preventScroll: true });
          window.scrollTo({ top: 0, behavior: "instant" });
        });
      }}
    >
      <Compass />
      {closeHelp ? (guide.open ? "返回当前引导" : "开启新手引导") : "新手引导"}
    </button>
  );
}

const steps = ["准备脚本", "生成视频", "找回作品"];
type Step = 1 | 2 | 3;
function Exit({ done = false }: { done?: boolean }) {
  const guide = useContext(Guide);
  return (
    <button
      className={done ? "link" : "plain"}
      onClick={() => guide?.setOpen(false)}
    >
      {done ? (
        <>
          <Check />
          完成引导
        </>
      ) : (
        "跳过引导"
      )}
    </button>
  );
}

export function HomeGuide({ starter, step }: { starter: boolean; step: Step }) {
  const guide = useContext(Guide);
  if (!guide?.open) return null;
  const hints = [
    starter ? "用现成示例或导入素材" : "编辑草稿，核对原话",
    "默认设置即可出片",
    "到作品库回看和下载",
  ];
  return (
    <section
      className="guide-map"
      data-guide=""
      aria-label="新手引导"
      tabIndex={-1}
    >
      <ol>
        {steps.map((label, i) => (
          <li key={label} aria-current={i + 1 === step ? "step" : undefined}>
            <span className="guide-count">
              {i + 1 < step ? <Check size={16} aria-label="已完成" /> : i + 1}
            </span>
            <div>
              <strong>{label}</strong>
              <small>{hints[i]}</small>
            </div>
            {i < 2 && (
              <ChevronRight className="guide-arrow" size={16} aria-hidden />
            )}
          </li>
        ))}
      </ol>
      <Exit />
    </section>
  );
}

export function GuideHint({
  step,
  children,
  action,
  done = false,
}: {
  step: Step;
  children: ReactNode;
  action?: ReactNode;
  done?: boolean;
}) {
  const guide = useContext(Guide);
  if (!guide?.open) return null;
  return (
    <section
      className="guide-hint"
      data-guide=""
      aria-label="新手引导"
      tabIndex={-1}
    >
      <span className="guide-phase">
        <Compass size={16} />
        {step}/3 · {steps[step - 1]}
      </span>
      <div className="guide-note" role="status">
        {children}
      </div>
      {action}
      <Exit done={done} />
    </section>
  );
}

export function CreationGuide({
  page,
  imported,
  dirty,
  busy,
  data,
  go,
}: {
  page: Section;
  imported: boolean;
  dirty: boolean;
  busy: boolean;
  data: LocalWorkspace;
  go: (page: Section) => void;
}) {
  if (page === "editor") {
    if (dirty || busy)
      return (
        <GuideHint step={1}>
          改完先点「保存草稿」。保存后可在「脚本草稿」找回这一版。
        </GuideHint>
      );
    if (data.creation && data.creation.approvedVersion !== data.script.version)
      return (
        <GuideHint step={1}>
          这份脚本改过了。点「审核当前版本」，核对原话和改写后再生成。
        </GuideHint>
      );
    return (
      <GuideHint
        step={1}
        action={
          <button className="link" onClick={() => go("video")}>
            前往视频中心 <ArrowRight />
          </button>
        }
      >
        脚本已保存，核对每一幕的文字后，去视频中心预览分镜。
      </GuideHint>
    );
  }
  const tips = {
    drafts: "按标题或素材找草稿，点「继续编辑」打开已保存的脚本。",
    connection:
      "选择获授权的文件，先核对预览再导入。已有素材也可以从下方查看清洗结果。",
    assets: imported
      ? "先点「查看原话」核对问答，再点同一张卡片上的「选题创作」。"
      : "选一张素材卡，点「查看原话」核对出处，再打开「相关选题」。",
    topics:
      "选好素材后点「离线试作」，再套用五幕模板。核对原话后采纳，无需密钥。",
  };
  if (
    page === "drafts" ||
    page === "connection" ||
    page === "assets" ||
    page === "topics"
  )
    return <GuideHint step={1}>{tips[page]}</GuideHint>;
  return null;
}
