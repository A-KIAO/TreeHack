import {
  ArrowRight,
  MessagesSquare,
  Layers3,
  Lightbulb,
  FilePenLine,
  Plus,
  ChevronRight,
  Clock3,
  PanelsTopLeft,
  Quote,
  ArrowUpRight,
} from "lucide-react";
import { Heading, Cover } from "./ui";
import type { Workspace, Topic } from "@/contracts";

export type Section =
  "home" | "connection" | "assets" | "topics" | "editor" | "video";
export function Dashboard({
  data,
  go,
  open,
  inspect,
}: {
  data: Workspace;
  go: (s: Section, filter?: string) => void;
  open: (t: Topic) => void;
  inspect: (t: Topic) => void;
}) {
  const { messages, assets, topics, drafts, script } = data;
  const topic = topics.items.find((t) => t.id === script.topicId)!;
  const stats = [
    {
      icon: MessagesSquare,
      tone: "blue",
      label: "社群消息",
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
      to: "topics",
      filter: "draft",
    },
  ] as const;
  const related = topics.items.filter((t) => t.id !== topic.id);
  return (
    <>
      <Heading title="工作台">
        <button className="primary" onClick={() => go("topics")}>
          <Plus />
          新建创作
        </button>
      </Heading>
      <section className="hero">
        <div className="hero-copy">
          <span className="eyebrow">
            <Clock3 /> 最近编辑
          </span>
          <h2>{topic.title}</h2>
          <p>
            {messages.source.groupName}
            <i />
            {script.scenes.length} 个分镜
            <i />
            草稿 V{script.version}
          </p>
          <button onClick={() => go("editor")}>
            继续编辑 <ArrowRight />
          </button>
        </div>
      </section>
      <div className="stats">
        {stats.map((s) => (
          <button
            className="card stat"
            key={s.label}
            onClick={() => go(s.to, "filter" in s ? s.filter : "")}
          >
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
