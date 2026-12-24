import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  Copy,
  Download,
  Film,
  FolderOpen,
  LibraryBig,
  Play,
  Search,
  Send,
  SquarePen,
  TriangleAlert,
} from "lucide-react";
import { Heading, download } from "../../components/ui";
import type { Section } from "../../components/dashboard";
import type { Work, Publication, PublicationCopy } from "../../lib/works.ts";
import { Downloads } from "./connected";
import { GuideHint } from "../../components/onboarding";
import { MotionReview } from "./render-options";

type Go = (page: Section, task?: string) => void;
const stamp = (w: Work) =>
  new Date(w.finished).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
const duration = (w: Work) =>
  w.seconds
    ? Math.floor(w.seconds / 60) +
      ":" +
      String(Math.floor(w.seconds % 60)).padStart(2, "0")
    : "竖屏";
const size = (bytes: number) =>
  bytes < 1048576
    ? Math.ceil(bytes / 1024) + " KB"
    : (bytes / 1048576).toFixed(1) + " MB";
const state = (p: Publication) =>
  p.ready ? "已核对" : p.revision ? "草稿" : "待准备";
function Badge({ work }: { work: Work }) {
  const p = work.publication;
  return (
    <span
      className={
        "shelf-status " + (p.ready ? "checked" : p.revision ? "draft" : "")
      }
    >
      {p.ready ? <CheckCircle2 /> : <span />}
      {state(p)}
    </span>
  );
}
async function videoRequest<T>(body: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch("/api/video", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "本机工作台暂时不可用。");
  return data;
}
function useWorks() {
  const [records, setRecords] = useState<Work[]>();
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    videoRequest<Work[]>({ action: "history" }, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setRecords(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [reload]);
  return {
    records,
    setRecords,
    error,
    retry: () => {
      setError(false);
      setReload((i) => i + 1);
    },
  };
}
export function RecentWorks({ go }: { go: Go }) {
  const { records } = useWorks();
  if (!records?.length) return null;
  return (
    <section className="shelf-recent">
      <div className="shelf-heading">
        <h2>最近作品</h2>
        <button className="plain" onClick={() => go("works")}>
          进入作品库 <ArrowRight />
        </button>
      </div>
      <div className="shelf-recents">
        {records.slice(0, 3).map((w) => (
          <button
            className="card"
            key={w.task}
            onClick={() => go("works", w.task)}
          >
            <img src={w.files.cover} alt="" />
            <span>
              <b>{w.title}</b>
              <small>
                V{w.script.version} · {stamp(w)} · {w.task.slice(0, 8)}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    </section>
  );
}
function Blank({ publish, go }: { publish: boolean; go: Go }) {
  return (
    <section className="card shelf-blank">
      <div className="shelf-illustration" aria-hidden="true">
        <div />
        <span>{publish ? <Send /> : <FolderOpen />}</span>
      </div>
      <h2>{publish ? "先生成一条成片" : "还没有保存的成片"}</h2>
      <p>
        {publish
          ? "视频生成后，在这里对照成片整理标题、描述、话题和置顶评论。"
          : "视频生成后会自动归档。以后可以在这里找回每一版成片、封面、发布单和原话。"}
      </p>
      <button className="primary" onClick={() => go("video")}>
        <Clapperboard />
        前往视频中心
      </button>
      <button className="link" onClick={() => go("drafts")}>
        查看脚本草稿 <ArrowRight />
      </button>
    </section>
  );
}
function Sources({ work }: { work: Work }) {
  return (
    <section className="shelf-origins">
      <h2>原稿与出处</h2>
      {work.script.scenes.map((s, i) => {
        const refs = work.sources.filter((m) => s.sourceIds.includes(m.id));
        return (
          <details className="work-scene" key={s.id}>
            <summary>
              {i + 1}　{s.caption}
            </summary>
            <p>旁白　{s.narration}</p>
            {refs.map((m) => (
              <blockquote key={m.id}>
                <small>
                  {s.kind === "quote" ? "讲师原话" : "创作依据"} · {m.speaker} ·{" "}
                  {m.time.slice(0, 16).replace("T", " ")} · {m.id}
                </small>
                <p>{m.text}</p>
              </blockquote>
            ))}
            {refs.length !== s.sourceIds.length && (
              <p className="muted">
                该版本的部分引用未归档，请回到原素材核对。
              </p>
            )}
          </details>
        );
      })}
    </section>
  );
}
function Player({ work, preview = false }: { work: Work; preview?: boolean }) {
  return (
    <div className="shelf-player card">
      <div className="shelf-stage">
        <video
          key={work.task}
          controls
          preload="metadata"
          playsInline
          poster={work.files.cover}
          src={work.files.video}
          aria-label={preview ? "发布成片预览" : "历史成片预览"}
        />
      </div>
      <div className="shelf-caption">
        <div>
          <span>
            脚本 V{work.script.version} ·{" "}
            {work.display === "caption" ? "画面文字" : "旁白文字"}
          </span>
          <span>{duration(work)}</span>
        </div>
        <h2>{work.title}</h2>
        <p>{work.origin}</p>
        <p>
          {stamp(work)} · 作品 {work.task.slice(0, 8)}
        </p>
      </div>
    </div>
  );
}
function WorkDetails({ work, go }: { work: Work; go: Go }) {
  return (
    <div className="shelf-columns">
      <Player work={work} />
      <div className="shelf-body">
        <section className="card shelf-panel">
          <div className="shelf-heading">
            <h2>交付文件</h2>
            <Badge work={work} />
          </div>
          <p className="muted">已归档到本机 · {size(work.bytes)} · 仅供内测</p>
          <Downloads files={work.files} />
          <MotionReview
            key={work.task}
            video={work.files.video}
            settings={work.settings}
            review={work.review}
          />
          <button
            className="plain"
            onClick={() => download("script", work.script)}
          >
            <Download />
            导出此版脚本
          </button>
          <div className="shelf-handoff">
            <span>
              <b>{work.publication.platform} · 发布文案</b>
              <small>{work.publication.title || "未填标题"}</small>
            </span>
            <button
              className="primary"
              onClick={() => go("publish", work.task)}
            >
              准备发布 <ArrowRight />
            </button>
          </div>
        </section>
        <div className="card shelf-panel">
          <Sources work={work} />
        </div>
      </div>
    </div>
  );
}
function useShelfFilters() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("全部");
  const [sort, setSort] = useState("new");
  return { query, setQuery, filter, setFilter, sort, setSort };
}
function Shelf({
  items,
  go,
  filters,
}: {
  items: Work[];
  go: Go;
  filters: ReturnType<typeof useShelfFilters>;
}) {
  const { query, setQuery, filter, setFilter, sort, setSort } = filters;
  const q = query.trim().toLowerCase();
  const matches = items.filter(
    (w) =>
      (filter === "全部" || state(w.publication) === filter) &&
      [
        w.title,
        w.origin,
        w.publication.title,
        w.publication.platform,
        w.task,
        ...w.publication.tags,
        ...w.sources.map((s) => s.text),
      ].some((x) => x.toLowerCase().includes(q)),
  );
  if (sort === "old") matches.reverse();
  if (sort === "title")
    matches.sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
  return (
    <>
      <div className="shelf-toolbar">
        <div className="shelf-tabs" role="group" aria-label="发布文案状态">
          {["全部", "待准备", "草稿", "已核对"].map((label) => (
            <button
              key={label}
              aria-pressed={filter === label}
              onClick={() => setFilter(label)}
            >
              {label}{" "}
              <span>
                {label === "全部"
                  ? items.length
                  : items.filter((w) => state(w.publication) === label).length}
              </span>
            </button>
          ))}
        </div>
        <div className="shelf-search">
          <label className="field">
            <Search size={16} />
            <input
              type="search"
              aria-label="搜索作品"
              placeholder="搜索标题、来源、原话"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="作品排序"
            className="field"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="new">最新生成</option>
            <option value="old">最早生成</option>
            <option value="title">按标题</option>
          </select>
        </div>
      </div>
      {matches.length ? (
        <section className="shelf-grid">
          {matches.map((w) => (
            <article key={w.task} className="work-card card">
              <button
                className="shelf-cover"
                onClick={() => go("works", w.task)}
                aria-label={
                  "预览 " +
                  w.title +
                  " V" +
                  w.script.version +
                  " · " +
                  w.task.slice(0, 8)
                }
              >
                <img src={w.files.cover} loading="lazy" alt="" />
                <span className="shelf-version">脚本 V{w.script.version}</span>
                <span className="shelf-length">
                  <Play size={11} fill="currentColor" />
                  {duration(w)}
                </span>
                <span className="shelf-play">
                  <Play fill="currentColor" />
                </span>
              </button>
              <div className="shelf-info">
                <div className="shelf-heading">
                  <Badge work={w} />
                  <time>
                    {stamp(w)} · {w.task.slice(0, 8)}
                  </time>
                </div>
                <h2 title={w.title}>{w.title}</h2>
                <p>
                  {w.origin} · {size(w.bytes)}
                </p>
                <div className="shelf-ctas">
                  <button
                    className="secondary"
                    onClick={() => go("works", w.task)}
                  >
                    查看作品
                  </button>
                  <button
                    className="link"
                    onClick={() => go("publish", w.task)}
                  >
                    准备发布 <ArrowRight />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </section>
      ) : (
        <section className="card shelf-miss">
          <Search />
          <h2>没有匹配的作品</h2>
          <button
            className="link"
            onClick={() => {
              setQuery("");
              setFilter("全部");
            }}
          >
            清空搜索和筛选
          </button>
        </section>
      )}
    </>
  );
}

function asFields(p: Publication) {
  return {
    platform: p.platform,
    title: p.title,
    description: p.description,
    tags: p.tags.map((t) => "#" + t).join(" "),
    pinned_comment: p.pinned_comment,
  };
}
function PublicationEditor({
  work,
  save,
  dirty,
}: {
  work: Work;
  save: (value: Publication) => void;
  dirty: (v: boolean) => void;
}) {
  const p = work.publication;
  const [fields, setFields] = useState(() => asFields(p));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [clipboard, setClipboard] = useState<{
    text: string;
    failed?: boolean;
  }>();
  const [error, setError] = useState("");
  const changed = JSON.stringify(fields) !== JSON.stringify(asFields(p));
  function update(key: keyof typeof fields, value: string) {
    const next = { ...fields, [key]: value };
    setFields(next);
    dirty(JSON.stringify(next) !== JSON.stringify(asFields(p)));
    setMessage("");
    setClipboard(undefined);
    setError("");
  }
  const tags = Array.from(
    new Set(fields.tags.split(/[，,＃#\s]+/).filter(Boolean)),
  );
  const copy: PublicationCopy = { ...fields, tags };
  const complete =
    Object.values(fields).every((v) => v.trim()) && tags.length > 0;
  const ready = !changed && p.ready;
  async function persist(review: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    setClipboard(undefined);
    try {
      const next = await videoRequest<Publication>({
        action: "publication",
        task: work.task,
        scriptId: work.script.id,
        version: work.script.version,
        revision: p.revision,
        ready: review,
        copy,
      });
      save(next);
      setFields(asFields(next));
      dirty(false);
      setMessage(review ? "已完成本版文案核对" : "文案已保存");
    } catch (e) {
      setError(e instanceof Error ? e.message : "请检查本机工作台。");
    } finally {
      setBusy(false);
    }
  }
  async function copyText(value: string, name: string) {
    setClipboard(undefined);
    try {
      await navigator.clipboard.writeText(value);
      setClipboard({ text: name + "已复制" });
    } catch {
      setClipboard({
        failed: true,
        text: "浏览器没有允许复制，请选中文字手动复制。",
      });
    }
  }
  const text = [
    fields.title,
    fields.description,
    tags.map((t) => "#" + t).join(" "),
  ]
    .filter(Boolean)
    .join("\n\n");
  const platforms = Array.from(
    new Set(
      ["视频号", "抖音", "小红书", "哔哩哔哩", "通用", p.platform].filter(
        Boolean,
      ),
    ),
  );
  return (
    <div className="shelf-columns">
      <div className="shelf-side">
        <Player work={work} preview />
        <details className="shelf-refs card">
          <summary>核对本版原稿与出处</summary>
          <Sources work={work} />
        </details>
      </div>
      <div className="shelf-body">
        <section className="card shelf-panel publish-editor">
          <div className="shelf-heading">
            <h2>发布文案</h2>
            <span className={ready ? "copy-state checked" : "copy-state"}>
              {changed
                ? "修改未保存"
                : ready
                  ? "文案已核对"
                  : p.revision
                    ? "草稿已保存"
                    : "根据成片初拟"}
            </span>
          </div>
          <p className="muted">
            {p.revision
              ? "上次保存于 " + new Date(p.updated).toLocaleString("zh-CN")
              : "已根据归档稿件在本机生成初稿。请核对表述、来源和授权。"}{" "}
          </p>
          <fieldset disabled={busy}>
            <div className="publish-first">
              <label>
                发布平台
                <select
                  aria-label="发布平台"
                  value={fields.platform}
                  onChange={(e) => update("platform", e.target.value)}
                >
                  {platforms.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                发布标题
                <input
                  aria-label="发布标题"
                  value={fields.title}
                  maxLength={120}
                  onChange={(e) => update("title", e.target.value)}
                />
              </label>
            </div>
            <label>
              作品描述
              <textarea
                aria-label="作品描述"
                rows={4}
                value={fields.description}
                maxLength={1200}
                onChange={(e) => update("description", e.target.value)}
              />
            </label>
            <label>
              话题标签
              <input
                aria-label="话题标签"
                value={fields.tags}
                maxLength={410}
                placeholder="输入话题，用空格分隔"
                onChange={(e) => update("tags", e.target.value)}
              />
            </label>
            <small>用空格或 # 分隔，最多 12 个话题，每个不超过 32 字。</small>
            <label>
              置顶评论
              <textarea
                aria-label="置顶评论"
                rows={2}
                maxLength={300}
                value={fields.pinned_comment}
                onChange={(e) => update("pinned_comment", e.target.value)}
              />
            </label>
          </fieldset>
          <div className="publish-note">
            <TriangleAlert size={16} />
            <span>
              仅供内测。核对只记录文案状态，不会授予使用权限或自动发布。
            </span>
          </div>
          {!complete && (
            <p className="muted">
              补全平台、标题、描述、话题和置顶评论后即可确认。也可以先保存草稿。
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="copy-feedback" role="status">
              <Check size={15} />
              {message}
            </p>
          )}
          <div className="shelf-ctas">
            <button
              className="plain"
              disabled={busy || !changed}
              onClick={() => {
                setFields(asFields(p));
                dirty(false);
                setError("");
                setMessage("");
                setClipboard(undefined);
              }}
            >
              还原修改
            </button>
            <button
              className="secondary"
              disabled={busy || (!changed && p.revision > 0)}
              onClick={() => void persist(false)}
            >
              <SquarePen />
              保存文案
            </button>
            <button
              className="primary"
              disabled={busy || !complete || ready}
              onClick={() => void persist(true)}
            >
              <CheckCircle2 />
              确认文案
            </button>
          </div>
        </section>
        <section className="card shelf-panel">
          <div className="shelf-heading">
            <h2>复制与下载</h2>
            <span className="muted">
              脚本 V{work.script.version} · {work.task.slice(0, 8)}
            </span>
          </div>
          <div className="row-actions">
            <button
              className="secondary"
              disabled={!text}
              onClick={() => void copyText(text, "发布文案")}
            >
              <Copy />
              复制发布文案
            </button>
            <button
              className="secondary"
              disabled={!fields.pinned_comment}
              onClick={() => void copyText(fields.pinned_comment, "置顶评论")}
            >
              <Copy />
              复制置顶评论
            </button>
          </div>
          {clipboard && (
            <p
              role={clipboard.failed ? "alert" : "status"}
              className={clipboard.failed ? "error" : "copy-feedback"}
            >
              {!clipboard.failed && <Check size={15} />}
              {clipboard.text}
            </p>
          )}
          {changed ? (
            <p className="muted">保存文案后即可下载本版发布单和成片。</p>
          ) : (
            <Downloads files={work.files} />
          )}
          <p className="muted">
            将视频与封面下载到本机，核对授权后自行到平台发布。评论单独复制。
          </p>
        </section>
      </div>
    </div>
  );
}

export function WorkLibrary({
  section,
  task,
  go,
  dirty,
}: {
  section: "works" | "publish";
  task: string;
  go: Go;
  dirty: (v: boolean) => void;
}) {
  const { records, error, retry, setRecords } = useWorks();
  const filters = useShelfFilters();
  const publish = section === "publish";
  const selected =
    records?.find((w) => w.task === task) ??
    (!task && publish ? records?.[0] : undefined);
  const total = records?.reduce((n, w) => n + w.bytes, 0) ?? 0;
  const title = publish ? "发布中心" : selected ? "作品详情" : "作品库";
  const detail = publish
    ? "以成片为准整理文案，保存到这台电脑。"
    : selected
      ? "查看归档版本，不影响当前草稿。"
      : records?.length
        ? records.length + " 条成片 · 原始文件共 " + size(total) + " · 本机保存"
        : "集中管理成片、封面、文案和出处。";
  return (
    <div className="delivery">
      <Heading title={title} detail={detail}>
        <div className="row-actions">
          {publish && selected && (
            <button
              className="secondary"
              onClick={() => go("works", selected.task)}
            >
              <LibraryBig />
              查看作品
            </button>
          )}
          {!publish && selected && (
            <button className="secondary" onClick={() => go("works")}>
              <ArrowLeft />
              全部作品
            </button>
          )}
          {!publish && (
            <button className="secondary" onClick={() => go("video")}>
              返回当前稿
            </button>
          )}
          {!publish && !selected && !!records?.length && (
            <button className="primary" onClick={() => go("topics")}>
              <Film />
              新建创作
            </button>
          )}
        </div>
      </Heading>
      {records && !error && (
        <GuideHint step={records.length ? 3 : 2} done={!!selected}>
          {!records.length
            ? "先到视频中心生成一条视频。完成后，作品和脚本会一起保存在这里。"
            : !selected
              ? "按标题或原话找作品。同名视频可以对照封面、脚本版本和作品编号。"
              : publish
                ? "核对标题和出处后点「保存文案」。这里保存在本机，发布需自行到目标平台操作。"
                : "打开「原稿与出处」下的分镜，核对原话。还可以下载成片，或到发布中心整理文案。"}
        </GuideHint>
      )}
      {error ? (
        <section className="card shelf-miss" role="alert">
          无法读取本机作品。
          <button className="secondary" onClick={retry}>
            重试
          </button>
        </section>
      ) : !records ? (
        <p role="status">读取本机作品中…</p>
      ) : !records.length ? (
        <Blank {...{ publish, go }} />
      ) : selected ? (
        publish ? (
          <>
            <div className="card publish-switch">
              <Film size={18} />
              <label>
                选择成片
                <select
                  aria-label="选择成片"
                  value={selected.task}
                  onChange={(e) => go("publish", e.target.value)}
                >
                  {records.map((w) => (
                    <option key={w.task} value={w.task}>
                      {w.task.slice(0, 8)} · {w.title} · V{w.script.version} ·{" "}
                      {stamp(w)}
                    </option>
                  ))}
                </select>
              </label>
              <Badge work={selected} />
            </div>
            <PublicationEditor
              key={selected.task}
              work={selected}
              dirty={dirty}
              save={(publication) =>
                setRecords((items) =>
                  items?.map((w) =>
                    w.task === selected.task ? { ...w, publication } : w,
                  ),
                )
              }
            />
          </>
        ) : (
          <WorkDetails work={selected} go={go} />
        )
      ) : task ? (
        <section className="card shelf-miss" role="alert">
          未找到对应成片。
          <button className="link" onClick={() => go("works")}>
            返回作品库
          </button>
        </section>
      ) : (
        <Shelf items={records} go={go} filters={filters} />
      )}
    </div>
  );
}
