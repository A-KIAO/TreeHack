import { useState } from "react";
import {
  Search,
  ArrowRight,
  MessagesSquare,
  Layers3,
  Lightbulb,
  FilePenLine,
  Plus,
  ChevronRight,
  Clock3,
  PanelsTopLeft,
  Clapperboard,
  FileUp,
  Quote,
  ArrowUpRight,
} from "lucide-react";
import { Heading, Cover } from "./ui";
import { HomeGuide, GuideLauncher } from "./onboarding";
import type { LocalWorkspace } from "../modules/creation/studio.ts";
import type { Workspace, Topic } from "@/contracts";

export type Section =
  | "home"
  | "drafts"
  | "connection"
  | "assets"
  | "topics"
  | "editor"
  | "video"
  | "works"
  | "publish";
export function Dashboard({
  recent,
  local = false,
  starter = false,
  data,
  go,
  open,
  inspect,
}: {
  recent?: React.ReactNode;
  local?: boolean;
  starter?: boolean;
  data: LocalWorkspace;
  go: (s: Section, task?: string) => void;
  open: (t: Topic) => void;
  inspect: (t: Topic) => void;
}) {
  const { messages, assets, topics, drafts, script } = data;
  const { result, creation } = data;
  const ready = !creation || creation.approvedVersion === script.version;
  const pending = result.status === "queued" || result.status === "rendering";
  const task = result.files?.video.split("/").at(-2);
  const next = task
    ? "查看本条作品"
    : pending
      ? "查看生成进度"
      : result.status === "failed"
        ? "返回视频中心重试"
        : "前往视频中心";
  const topic = topics.items.find((t) => t.id === script.topicId)!;
  const stats = [
    {
      icon: MessagesSquare,
      tone: "blue",
      label:
        messages.source.platform === "shiju_excerpt"
          ? "节选及设问"
          : "社群消息",
      value: messages.items.length,
      to: "connection",
    },
    {
      icon: Layers3,
      tone: "mint",
      label: "内容素材",
      value: assets.items.length,
      to: "assets",
    },
    {
      icon: Lightbulb,
      tone: "amber",
      label: "推荐选题",
      value: topics.items.length,
      to: "topics",
    },
    {
      icon: FilePenLine,
      tone: "purple",
      label: "脚本草稿",
      value: drafts.length,
      to: "drafts",
    },
  ] as const;
  const related = topics.items.filter((t) => t.id !== topic.id);
  const importButton = local && (
    <button className="secondary" onClick={() => go("connection")}>
      <FileUp /> 导入自己的素材
    </button>
  );
  return (
    <>
      <Heading title="工作台">
        <div className="row-actions">
          {local && <GuideLauncher />}
          {starter ? (
            <button
              className="secondary"
              title="打开示例脚本"
              onClick={() => go("editor")}
            >
              <FilePenLine /> 继续编辑
            </button>
          ) : (
            <button className="primary" onClick={() => go("topics")}>
              <Plus />
              新建创作
            </button>
          )}
        </div>
      </Heading>
      <section className={local ? "hero home-local" : "hero"}>
        {starter ? (
          <div className="hero-copy">
            <span className="eyebrow">
              <MessagesSquare /> 内置示例 · 模拟群聊
            </span>
            <h2>把群聊里的好回答做成短视频</h2>
            <p>
              已备好{script.scenes.length}
              幕周报脚本，试做无需密钥。也可以用自己的素材起稿。
            </p>
            <div className="home-actions">
              <button className="primary" onClick={() => go("video")}>
                <Clapperboard /> 用示例做视频
              </button>
              {importButton}
            </div>
          </div>
        ) : (
          <div className="hero-copy">
            <span className="eyebrow">
              <Clock3 />{" "}
              {local && task
                ? "已存入作品库"
                : local && pending
                  ? "视频生成中"
                  : local && !ready
                    ? "修改后待复审"
                    : "最近编辑"}
            </span>
            <h2>{topic.title}</h2>
            <p>
              {messages.source.groupName}
              <i />
              {script.scenes.length} 个分镜
              <i />
              草稿 V{script.version}
            </p>
            <div className={local ? "home-actions" : undefined}>
              {local && ready && (
                <button
                  className="primary"
                  onClick={() => (task ? go("works", task) : go("video"))}
                >
                  <Clapperboard />
                  {next}
                </button>
              )}
              <button
                className={
                  local ? (ready ? "secondary" : "primary") : undefined
                }
                onClick={() => go("editor")}
              >
                继续编辑 <ArrowRight />
              </button>
              {importButton}
            </div>
          </div>
        )}
      </section>
      {local && (
        <HomeGuide
          starter={starter}
          step={task ? 3 : starter || !ready ? 1 : 2}
        />
      )}
      <div className="stats">
        {stats.map((s) => (
          <button className="card stat" key={s.label} onClick={() => go(s.to)}>
            <span className={"tile " + s.tone}>
              <s.icon />
            </span>
            <span className="stat-copy">
              <span>{s.label}</span>
              <b>{s.value}</b>
            </span>
            <ChevronRight className="chevron" />
          </button>
        ))}
      </div>
      {recent}
      <section className="card suggestions">
        <div className="flex items-center justify-between px-6 py-5">
          <h2>推荐选题</h2>
          <button className="plain" onClick={() => go("topics")}>
            全部选题 <ArrowRight />
          </button>
        </div>
        <div className="topic-row topic-head">
          <span>选题名称</span>
          <span>关联素材</span>
          <span>目标受众</span>
          <span>操作</span>
        </div>
        {related.slice(0, 5).map((t) => (
          <div className="topic-row" key={t.id}>
            <button
              className="topic-title flex items-center gap-3"
              onClick={() => open(t)}
            >
              <Cover topic={t} />
              <span>{t.title}</span>
            </button>
            <button
              className="asset-count"
              onClick={() => inspect(t)}
              aria-label={"查看选题原话 " + t.title}
            >
              <Quote />
              {t.assetIds.length} 条素材
            </button>
            <span className="audience">{t.audience}</span>
            <button className="link" onClick={() => open(t)}>
              {drafts.some((d) => d.topicId === t.id) ? "编辑脚本" : "开始创作"}
              <ArrowUpRight />
            </button>
          </div>
        ))}
        {!related.length && (
          <p className="pad muted flex items-center gap-2">
            <PanelsTopLeft />
            暂时没有其他选题
          </p>
        )}
      </section>
    </>
  );
}

export function Drafts({
  data,
  open,
  inspect,
  create,
  switchSource,
}: {
  data: Workspace;
  open: (topic: Topic) => void;
  inspect: (topic: Topic) => void;
  create: () => void;
  switchSource?: () => void;
}) {
  const [query, setQuery] = useState("");
  const topics = new Map(data.topics.items.map((t) => [t.id, t]));
  const assets = new Map(data.assets.items.map((a) => [a.id, a.title]));
  const rows = data.drafts.flatMap(({ topicId, version }) => {
    const topic = topics.get(topicId);
    if (!topic) return [];
    const materials = topic.assetIds.map((id) => assets.get(id)).join("、");
    if (
      ![topic.title, materials].some((s) =>
        s.toLowerCase().includes(query.trim().toLowerCase()),
      )
    )
      return [];
    return [{ topic, version, materials }];
  });
  return (
    <>
      <Heading
        title="脚本草稿"
        detail={
          data.messages.source.groupName +
          " · " +
          data.drafts.length +
          " 份草稿"
        }
      >
        <button className="primary" onClick={create}>
          <Plus />
          新建创作
        </button>
      </Heading>
      <section className="card draft-library">
        <div className="draft-toolbar">
          <label className="field">
            <Search size={17} />
            <input
              type="search"
              value={query}
              aria-label="搜索草稿"
              placeholder="搜索草稿标题或素材"
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {switchSource && (
            <button className="link" onClick={switchSource}>
              {data.batchId || data.messages.source.platform === "shiju_excerpt"
                ? "切回模拟问答"
                : "切到课程草稿"}
            </button>
          )}
        </div>
        <ul aria-label="已保存的脚本">
          {rows.map(({ topic, version, materials }) => (
            <li key={topic.id} className="draft-entry">
              <Cover topic={topic} />
              <div className="draft-copy">
                <div className="row-actions">
                  <span className="tag">草稿 V{version}</span>
                  {topic.id === data.script.topicId && (
                    <span className="draft-recent">
                      <Clock3 size={13} />
                      最近打开
                    </span>
                  )}
                </div>
                <h2>
                  <button className="topic-title" onClick={() => open(topic)}>
                    {topic.title}
                  </button>
                </h2>
                <p className="muted">关联素材　{materials}</p>
              </div>
              <div className="row-actions draft-actions">
                <button className="plain" onClick={() => inspect(topic)}>
                  <Quote size={15} />
                  查看原话
                </button>
                <button className="secondary" onClick={() => open(topic)}>
                  继续编辑
                  <ArrowRight size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
        {!rows.length && (
          <div className="draft-empty">
            {data.drafts.length ? (
              <>
                <p>没有符合条件的草稿</p>
                <button className="link" onClick={() => setQuery("")}>
                  清空搜索
                </button>
              </>
            ) : (
              <p>还没有草稿，点击「新建创作」开始选题。</p>
            )}
          </div>
        )}
      </section>
    </>
  );
}
