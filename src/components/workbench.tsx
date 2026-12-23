"use client";

import { useEffect, useState } from "react";
import {
  LayoutDashboard,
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
import type { Asset, Script, Topic, Workspace } from "@/contracts";
import { Library, Connection, Messages, Sources } from "@/modules/assets/panel";
import { Editor, Topics } from "@/modules/creation/panel";
import { Video } from "@/modules/video/panel";
import { Dashboard, type Section } from "./dashboard";
import { Modal, download } from "./ui";

const menu = [
  { id: "home", name: "工作台", icon: LayoutDashboard },
  { id: "connection", name: "社群接入", icon: MessagesSquare },
  { id: "assets", name: "内容资产", icon: Layers3 },
  { id: "topics", name: "智能选题", icon: Lightbulb },
  { id: "editor", name: "脚本创作", icon: FilePenLine },
  { id: "video", name: "视频中心", icon: Clapperboard },
] as const;
type Dialog =
  | { kind: "search" | "help" | "files" }
  | { kind: "asset"; asset: Asset }
  | { kind: "source"; topicId: string; focus?: string[] };

export function Workbench({ initial }: { initial: Workspace }) {
  const [data, setData] = useState(initial);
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
  const dirty = JSON.stringify(draft) !== JSON.stringify(data.script);
  const current = data.topics.items.find((t) => t.id === data.script.topicId)!;
  const pageName = menu.find((m) => m.id === page)!.name;

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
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

  function move(section: Section, f = "") {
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
    if (section === page && page === "editor") {
      setDrawer(false);
      setModal(null);
      return;
    }
    if (!mayLeave()) return;
    setDraft(data.script);
    move(section, f);
  }
  async function update(
    input:
      { action: "save"; script: Script } | { action: "open"; topicId: string },
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    setModal(null);
    try {
      const response = await fetch("/api/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const reply = await response.json();
      if (!response.ok) throw new Error(reply.error || "操作失败，请重试");
      setData(reply);
      setDraft(reply.script);
      if (input.action === "open") move("editor");
      else setNotice("草稿已保存 · V" + reply.script.version);
    } catch (e) {
      setError(e instanceof Error ? e.message : "无法连接本地服务，请稍后再试");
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
  const matches = data.topics.items.filter((t) =>
    [t.title, t.reason, t.audience].some((s) => s.includes(query.trim())),
  );
  const found = data.assets.items.filter((a) =>
    [a.title, a.question.text, ...a.answers.map((x) => x.text)].some((s) =>
      s.includes(query.trim()),
    ),
  );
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
          <svg
            width="36"
            height="36"
            viewBox="0 0 40 40"
            fill="none"
            aria-hidden
          >
            <path
              d="M3 13C3 7 8 3 14 3H27C33 3 37 8 37 14V25C37 31 33 35 27 35H16L9 39V34C5 32 3 29 3 24Z"
              fill="#425AF8"
            />
            <path d="M11 16L19 12L28 16L19 20Z" fill="white" />
            <path
              d="M11 22L19 26L28 22"
              stroke="white"
              strokeWidth="3.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <strong>拾句</strong>
          <span>Studio</span>
          <button
            className="icon phone ml-auto"
            aria-label="关闭导航"
            onClick={() => setDrawer(false)}
          >
            <X />
          </button>
        </div>
        <nav aria-label="主导航">
          {menu.map((m, i) => (
            <div key={m.id}>
              {i === 1 && <div className="nav-group">创作流程</div>}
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
            <span className="avatar">K</span>
            <div>
              <b>Kiao</b>
              <p>本地工作空间</p>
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
            内容创作 <ChevronRight size={15} />
          </span>
          <b>{pageName}</b>
          <div className="flex-1" />
          <button
            className="search-trigger"
            aria-label="打开搜索"
            onClick={() => {
              setQuery("");
              setModal({ kind: "search" });
            }}
          >
            <Search size={17} />
            <span>搜索素材、选题</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button className="mode" onClick={() => setModal({ kind: "files" })}>
            <i />
            模拟数据
            <ChevronDown size={14} />
          </button>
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
          {page === "home" && <Dashboard {...{ data, go, open, inspect }} />}
          {page === "connection" && (
            <Connection data={data} next={() => go("assets")} />
          )}
          {page === "assets" && (
            <Library
              data={data}
              inspect={showAsset}
              topics={(id) => go("topics", id)}
            />
          )}
          {page === "topics" && (
            <Topics key={filter} {...{ data, open, inspect, filter }} />
          )}
          {page === "editor" && (
            <Editor
              {...{ busy, dirty }}
              script={draft}
              onChange={setDraft}
              title={current.title}
              save={() => void update({ action: "save", script: draft })}
              inspect={(ids) => inspect(current, ids)}
              video={() => go("video")}
            />
          )}
          {page === "video" && (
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
            <Sources data={data} topicId={modal.topicId} focus={modal.focus} />
          )}
          {modal.kind === "asset" && (
            <Messages
              items={data.messages.items.filter((m) =>
                modal.asset.contextIds.includes(m.id),
              )}
              focus={modal.asset.answers.map((a) => a.messageId)}
            />
          )}
          {modal.kind === "files" && (
            <>
              <p className="muted mb-4">
                当前为模拟数据，未连接真实社群。下载内容取自当前已保存的工作区。
              </p>
              {(
                ["messages", "assets", "topics", "script", "result"] as const
              ).map((key, i) => (
                <button
                  className="pick"
                  key={key}
                  onClick={() => download(key, data[key])}
                >
                  <Database size={17} />
                  <b>{key}.json</b>
                  <span className="muted">
                    {
                      [
                        "原始消息",
                        "问答素材",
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
              <h3>从社群答疑到分镜</h3>
              <p>在社群接入中查看模拟聊天，在内容资产里对照问题和讲师回答。</p>
              <p>
                打开智能选题，查看推荐理由和原话。选择一个题目，即可创建样例草稿或继续上次编辑。
              </p>
              <p>
                在脚本创作中修改画面文字与旁白。保存后会更新版本，视频中心可以导出对应的脚本
                JSON。
              </p>
              <p>
                当前演示仅使用自制样例，草稿保存在本机。真实采集、模型生成及视频合成尚未接入。
              </p>
            </div>
          )}
          {modal.kind === "search" && (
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
              {matches.map((t) => (
                <button className="pick" key={t.id} onClick={() => open(t)}>
                  <span className="tag">选题</span>
                  <span>{t.title}</span>
                  <ArrowRight className="ml-auto" size={15} />
                </button>
              ))}
              {found.map((a) => (
                <button
                  className="pick"
                  key={a.id}
                  onClick={() => showAsset(a)}
                >
                  <span className="tag">素材</span>
                  <span>{a.title}</span>
                  <ArrowRight className="ml-auto" size={15} />
                </button>
              ))}
              {!matches.length && !found.length && (
                <p className="muted">没有找到内容，试试“周报”或“会议”。</p>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
