import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import {
  LayoutDashboard,
  GalleryVerticalEnd,
  Send,
  HardDrive,
  Files,
  MessagesSquare,
  Layers3,
  Lightbulb,
  Clapperboard,
  FilePenLine,
  Search,
  PanelLeft,
  ChevronRight,
  CodeXml,
  CircleHelp,
  Menu,
  X,
  Download,
  CheckCircle2,
  ChevronDown,
  ArrowRight,
  Database,
} from "lucide-react";
import type { Catalog, Asset, Script, Topic, Workspace } from "@/contracts";
import { Library, Connection, Messages, Sources } from "@/modules/assets/panel";
import { Editor, Topics } from "@/modules/creation/panel";
import { Video } from "@/modules/video/panel";
import { Dashboard, Drafts, type Section } from "./dashboard";
import { CreationGuide, GuideLauncher, isStarter } from "./onboarding";
import { Modal, download } from "./ui";
import type { LookupProps } from "../modules/assets/lookup";
import type { LocalWorkspace } from "../modules/creation/studio.ts";
import type { BatchInfo } from "../modules/assets/intake.ts";
import { sourceLabel } from "@/lib/source-label";

const menu = [
  { id: "home", name: "工作台", icon: LayoutDashboard },
  { id: "drafts", name: "脚本草稿", icon: Files },
  { id: "connection", name: "社群接入", icon: MessagesSquare },
  { id: "assets", name: "内容资产", icon: Layers3 },
  { id: "topics", name: "智能选题", icon: Lightbulb },
  { id: "editor", name: "脚本创作", icon: FilePenLine },
  { id: "video", name: "视频中心", icon: Clapperboard },
  { id: "works", name: "作品库", icon: GalleryVerticalEnd },
  { id: "publish", name: "发布中心", icon: Send },
] as const;
type Dialog =
  | { kind: "help" | "files" }
  | { kind: "search"; summary?: boolean; startId?: string }
  | { kind: "asset"; asset: Asset }
  | { kind: "source"; topicId: string; focus?: string[] };

type Change =
  { action: "save"; script: Script } | { action: "open"; topicId: string };
export function Workbench({
  initial,
  profile,
  preview = false,
  help,
  updateDraft,
  creator,
  imports,
  review,
  rewriteButton,
  videoPage,
  library,
  recent,
  lookup: Lookup,
}: {
  lookup?: ComponentType<LookupProps>;
  initial: Workspace;
  profile: string;
  preview?: boolean;
  help?: ReactNode;
  updateDraft: (input: Change) => Promise<Workspace>;
  imports?: (select: (data: Catalog, duplicate?: boolean) => void) => ReactNode;
  creator?: (
    data: Catalog,
    filter: string,
    done: (w: Workspace) => void,
    switchSource?: () => void,
  ) => ReactNode;
  review?: (
    data: Workspace,
    disabled: boolean,
    done: (w: Workspace) => void,
  ) => ReactNode;
  rewriteButton?: (
    script: Script,
    disabled: boolean,
    apply: (s: Script) => void,
  ) => ReactNode;
  recent?: (go: (page: Section, task?: string) => void) => ReactNode;
  library?: (
    section: "works" | "publish",
    task: string,
    go: (section: Section, task?: string) => void,
    dirty: (v: boolean) => void,
  ) => ReactNode;
  videoPage?: (
    data: Workspace,
    edit: () => void,
    inspect: () => void,
    change: (result: Workspace["result"]) => void,
    go: (section: Section, task?: string) => void,
  ) => ReactNode;
}) {
  const [data, setData] = useState(initial);
  const [browse, setBrowse] = useState<Catalog>();
  const view = browse ?? data;
  const [batchList, setBatchList] = useState<BatchInfo[]>([]);
  const [page, setPage] = useState<Section>("home");
  const [filter, setFilter] = useState("");
  const [modal, setModal] = useState<Dialog | null>(null);
  const [query, setQuery] = useState("");
  const [drawer, setDrawer] = useState(false);
  const [mini, setMini] = useState(false);
  const [draft, setDraft] = useState<Script>(data.script);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const archivePage = page === "works" || page === "publish";
  const [copyDirty, setCopyDirty] = useState(false);
  const dirty =
    copyDirty || JSON.stringify(draft) !== JSON.stringify(data.script);
  const other = (data as LocalWorkspace).alternate;
  const excerpt = view.messages.source.platform === "shiju_excerpt";
  function created(w: Workspace) {
    setData(w);
    setDraft(w.script);
    move("editor");
  }
  const current = data.topics.items.find((t) => t.id === data.script.topicId)!;
  const pageName = menu.find((m) => m.id === page)!.name;

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      if (event.key === "Escape") setDrawer(false);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setQuery("");
        setModal({ kind: "search" });
      }
    };
    const guard = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    window.addEventListener("keydown", shortcut);
    window.addEventListener("beforeunload", guard);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("beforeunload", guard);
    };
  }, [dirty]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3200);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (preview || page !== "assets") return;
    let live = true;
    fetch("/api/materials", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : []))
      .then((list: BatchInfo[]) => {
        if (live) setBatchList(list);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [page, view.batchId, preview]);

  function move(section: Section, f = "") {
    if (!["connection", "assets", "topics"].includes(section))
      setBrowse(undefined);
    setCopyDirty(false);
    setPage(section);
    setFilter(f);
    setDrawer(false);
    setModal(null);
    setError("");
    setNotice("");
    window.scrollTo(0, 0);
  }
  function mayLeave() {
    return (
      !busy &&
      (!dirty || window.confirm("还有修改未保存，确定要放弃并离开吗？"))
    );
  }
  function go(section: Section, f = "") {
    if (section === page && (page === "editor" || (page === "publish" && !f))) {
      setDrawer(false);
      setModal(null);
      return;
    }
    if (!mayLeave()) return;
    setDraft(data.script);
    move(section, f);
  }
  async function update(
    input: Change,
    destination: "editor" | "drafts" = "editor",
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setModal(null);
    try {
      const reply = await updateDraft(input);
      setData(reply);
      setDraft(reply.script);
      if (input.action === "open") move(destination);
      else setNotice("草稿已保存 · V" + reply.script.version);
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法连接本地服务，请稍后再试");
    } finally {
      setBusy(false);
    }
  }
  async function switchBatch(id: string) {
    if (!id || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        "/api/materials?batchId=" + encodeURIComponent(id),
        { cache: "no-store" },
      );
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error ?? "无法读取这一批已存素材。");
      setBrowse(payload);
      move("assets");
      setNotice("已打开已保存批次，可继续核对素材");
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法读取这一批已存素材。");
    } finally {
      setBusy(false);
    }
  }
  function open(t: Topic) {
    if (t.id === current.id) {
      go("editor");
      return;
    }
    if (mayLeave()) void update({ action: "open", topicId: t.id });
  }
  const inspect = (t: Topic, focus?: string[]) =>
    setModal({ kind: "source", topicId: t.id, focus });
  const showAsset = (asset: Asset) => setModal({ kind: "asset", asset });
  const matches = view.topics.items.filter((t) =>
    [t.title, t.reason, t.audience].some((s) =>
      s.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const found = view.assets.items.filter((a) =>
    [a.title, a.question?.text ?? "", ...a.answers.map((x) => x.text)].some(
      (s) => s.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const locate = Lookup
    ? (startId: string) => {
        setQuery("");
        setModal({ kind: "search", startId });
      }
    : undefined;
  const picks =
    modal?.kind === "search" && (matches.length || found.length) ? (
      <>
        {matches.map((t) => (
          <button className="pick" key={t.id} onClick={() => open(t)}>
            <span className="tag">选题</span>
            <span>{t.title}</span>
            <ArrowRight className="ml-auto" size={15} />
          </button>
        ))}
        {found.map((a) => (
          <button className="pick" key={a.id} onClick={() => showAsset(a)}>
            <span className="tag">素材</span>
            <span>{a.title}</span>
            <ArrowRight className="ml-auto" size={15} />
          </button>
        ))}
      </>
    ) : null;
  const close = () => setModal(null);

  return (
    <div
      className={"frame" + (drawer ? " drawer" : "") + (mini ? " mini" : "")}
    >
      {drawer && (
        <button
          className="shade"
          onClick={() => setDrawer(false)}
          aria-label="收起导航"
        />
      )}
      <aside>
        <div className="brand">
          <img
            className="brand-full"
            src="/brand.svg"
            alt="拾句 Studio"
            width="148"
            height="33"
          />
          <img
            className="brand-mark"
            src="/brand-mark.svg"
            alt="拾句 Studio"
            width="44"
            height="30"
          />
          <button
            className="icon phone ml-auto"
            aria-label="关闭导航"
            onClick={() => setDrawer(false)}
          >
            <X />
          </button>
        </div>
        <nav aria-label="主导航">
          {menu
            .filter((m) => library || (m.id !== "works" && m.id !== "publish"))
            .map((m) => (
              <div key={m.id}>
                {m.id === "works" && (
                  <div className="nav-group">成片与交付</div>
                )}
                {m.id === "connection" && (
                  <div className="nav-group">创作流程</div>
                )}
                <button
                  className={"nav-item" + (page === m.id ? " active" : "")}
                  aria-label={m.name}
                  title={m.name}
                  aria-current={page === m.id ? "page" : undefined}
                  onClick={() => go(m.id)}
                >
                  <m.icon />
                  <span>{m.name}</span>
                </button>
              </div>
            ))}
        </nav>
        <div className="nav-footer">
          <button
            className="nav-item"
            title="接口样例"
            aria-label="接口样例"
            onClick={() => {
              setDrawer(false);
              setModal({ kind: "files" });
            }}
          >
            <CodeXml />
            <span>接口样例</span>
          </button>
          <button
            className="nav-item"
            title="使用说明"
            aria-label="使用说明"
            onClick={() => {
              setDrawer(false);
              setModal({ kind: "help" });
            }}
          >
            <CircleHelp />
            <span>使用说明</span>
          </button>
          <div className="profile">
            <span className="avatar">{profile[0]}</span>
            <div>
              <b>{profile}</b>
              <p>{preview ? "仅此浏览器可见" : "本地工作空间"}</p>
            </div>
          </div>
        </div>
      </aside>
      <div className="content">
        <header>
          <button
            className="icon desktop"
            onClick={() => setMini(!mini)}
            aria-label="切换侧栏"
          >
            <PanelLeft />
          </button>
          <button
            className="icon phone"
            onClick={() => setDrawer(true)}
            aria-label="打开导航"
          >
            <Menu />
          </button>
          <span className="crumb">
            {archivePage ? "成片与交付" : "内容创作"} <ChevronRight size={15} />
          </span>
          <b>{pageName}</b>
          <div className="flex-1" />
          {archivePage ? (
            <span className="archive-device">
              <HardDrive size={15} />
              本机工作区
            </span>
          ) : (
            <>
              <button
                className="search-trigger"
                aria-label="打开搜索"
                onClick={() => {
                  setQuery("");
                  setModal({ kind: "search" });
                }}
              >
                <Search size={17} />
                <span>
                  {Lookup ? "搜索原话、素材、选题" : "搜索素材、选题"}
                </span>
                <kbd>Ctrl K</kbd>
              </button>
              <button
                className="mode"
                onClick={() => setModal({ kind: "files" })}
              >
                <i />
                {sourceLabel(view.messages.source)}
                <ChevronDown size={14} />
              </button>
            </>
          )}
        </header>
        <main>
          {error && (
            <div role="alert" className="alert">
              {error}
            </div>
          )}
          {notice && (
            <div className="toast" role="status">
              <CheckCircle2 size={17} />
              {notice}
            </div>
          )}
          {view.batchId && !archivePage && (
            <div className="batch-bar">
              <span>
                {page === "video" ? "当前草稿来源 · " : ""}
                {view.messages.source.groupName} · 批次{" "}
                {view.batchId.slice(0, 8)}
              </span>
              {browse && <span>正在查看素材，采纳后才会新建草稿</span>}
              {page !== "connection" && (
                <button className="link" onClick={() => go("connection")}>
                  切换批次
                </button>
              )}
            </div>
          )}
          {!preview && (
            <CreationGuide
              {...{ page, dirty, busy, data, go }}
              imported={!!view.batchId}
            />
          )}
          {page === "home" && (
            <Dashboard
              recent={recent?.(go)}
              local={!preview}
              starter={!preview && isStarter(data)}
              {...{ data, go, open, inspect }}
            />
          )}
          {archivePage && library?.(page, filter, go, setCopyDirty)}
          {page === "drafts" && (
            <Drafts
              key={data.batchId ?? data.messages.source.groupId}
              {...{ data, open, inspect }}
              create={() => go("topics")}
              switchSource={
                other
                  ? () =>
                      void update({ action: "open", topicId: other }, "drafts")
                  : undefined
              }
            />
          )}
          {page === "connection" && (
            <Connection
              search={
                Lookup
                  ? (summary) => {
                      setQuery("");
                      setModal({ kind: "search", summary });
                    }
                  : undefined
              }
              data={view}
              next={() => go("assets")}
              imports={imports?.((catalog, duplicate) => {
                setBrowse(catalog);
                move("assets");
                if (duplicate) setNotice("这批素材已保存，已打开原批次");
              })}
            />
          )}
          {page === "assets" && (
            <Library
              data={view}
              inspect={showAsset}
              topics={(id) => go("topics", id)}
              batchNav={
                !preview && batchList.length > 0 ? (
                  <section className="wx-batch-switch">
                    <label>
                      已导入批次
                      <select
                        className="field"
                        aria-label="切换已导入批次"
                        value={view.batchId ?? ""}
                        disabled={busy}
                        onChange={(e) => void switchBatch(e.target.value)}
                      >
                        {!view.batchId && (
                          <option value="">当前工作区（未选择已存批次）</option>
                        )}
                        {batchList.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.mode === "mock" ? "模拟" : "导入"} ·{" "}
                            {item.group} · {item.count} 条 ·{" "}
                            {new Date(item.time).toLocaleString("zh-CN")} ·{" "}
                            {item.id.slice(0, 8)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p className="muted">
                      每批独立保存在本机。这里切换只改变当前查看的素材，不会覆盖其他批次。
                    </p>
                  </section>
                ) : undefined
              }
            />
          )}
          {page === "topics" && (
            <Topics
              key={(view.batchId ?? "") + filter}
              data={view}
              {...{ open, inspect, filter }}
              creator={creator?.(
                view,
                filter,
                created,
                !browse && other
                  ? () => void update({ action: "open", topicId: other })
                  : undefined,
              )}
            />
          )}
          {page === "editor" && (
            <Editor
              actions={rewriteButton?.(draft, busy || dirty, setDraft)}
              review={review?.(data, busy || dirty, created)}
              adapted={!!(data as LocalWorkspace).creation}
              {...{ busy, dirty }}
              script={draft}
              onChange={setDraft}
              title={current.title}
              save={() => void update({ action: "save", script: draft })}
              inspect={(ids) => inspect(current, ids)}
              video={() => go("video")}
            />
          )}
          {page === "video" &&
            videoPage &&
            videoPage(
              data,
              () => go("editor"),
              () => inspect(current),
              (result) =>
                setData((old) =>
                  old.script.id === result.scriptId &&
                  old.script.version === result.scriptVersion
                    ? { ...old, result }
                    : old,
                ),
              go,
            )}
          {page === "video" && !videoPage && (
            <Video
              data={data}
              edit={() => go("editor")}
              inspect={() => inspect(current)}
            />
          )}
        </main>
      </div>
      {modal && (
        <Modal
          key={modal.kind}
          close={close}
          title={
            {
              search: "搜索工作区",
              source: "原话与上下文",
              asset: "素材出处",
              help: "使用说明",
              files: "接口样例",
            }[modal.kind]
          }
        >
          {modal.kind === "source" && (
            <Sources
              locate={locate}
              data={view}
              topicId={modal.topicId}
              focus={modal.focus}
            />
          )}
          {modal.kind === "asset" && (
            <Messages
              locate={locate}
              items={view.messages.items.filter((m) =>
                modal.asset.contextIds.includes(m.id),
              )}
              focus={modal.asset.answers.map((a) => a.messageId)}
            />
          )}
          {modal.kind === "files" && (
            <>
              <p className="muted mb-4">
                {view.batchId
                  ? "当前为本机文件批次，下载前请确认授权。"
                  : excerpt
                    ? "课程节选来自团队案例，设问由编导拟写，未连接真实社群。"
                    : "当前为模拟数据，未连接真实社群。"}
                {preview ? "修改仅存当前浏览器，请勿输入真实资料。" : ""}
                {browse
                  ? "当前只导出消息与素材，采纳后可下载相应脚本。"
                  : "下载内容取自当前已保存的工作区。"}
              </p>
              {(["messages", "assets", "topics", "script", "result"] as const)
                .slice(0, browse ? 2 : 5)
                .map((key, i) => (
                  <button
                    className="pick"
                    key={key}
                    onClick={() =>
                      download(
                        key,
                        key === "assets" || key === "messages"
                          ? view[key]
                          : data[key],
                      )
                    }
                  >
                    <Database size={17} />
                    <b>{key}.json</b>
                    <span className="muted">
                      {
                        [
                          "原始消息",
                          "内容素材",
                          "推荐选题",
                          "分镜脚本",
                          "渲染结果",
                        ][i]
                      }
                    </span>
                    <Download size={17} className="ml-auto" />
                  </button>
                ))}
            </>
          )}
          {modal.kind === "help" && (
            <div className="instructions">
              {!preview && <GuideLauncher closeHelp={close} />}
              {help ?? (
                <>
                  <h3>从社群答疑到分镜</h3>
                  <p>
                    在社群接入中查看模拟聊天，在内容资产里对照问题和讲师回答。
                  </p>
                  <p>
                    在「智能选题」选择新题目，到「脚本草稿」查看已保存的脚本、核对出处或继续编辑。
                  </p>
                  <p>
                    在脚本创作中修改画面文字与旁白。保存后会更新版本，视频中心可以导出对应的脚本
                    JSON。
                  </p>
                  <p>
                    当前预览仅使用模拟样例，真实采集、模型生成及视频合成未开放。
                  </p>
                </>
              )}
            </div>
          )}
          {modal.kind === "search" &&
            (Lookup ? (
              <Lookup
                data={view}
                query={query}
                setQuery={setQuery}
                summary={modal.summary}
                startId={modal.startId}
              >
                {picks}
              </Lookup>
            ) : (
              <>
                <label className="field flex gap-2 mb-4 items-center">
                  <Search size={16} />
                  <input
                    type="search"
                    placeholder="搜索素材、原话或选题"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                {picks}
                {!matches.length && !found.length && (
                  <p className="muted">没有找到内容，试试“周报”或“会议”。</p>
                )}
              </>
            ))}
        </Modal>
      )}
    </div>
  );
}
