import type { ReactNode } from "react";
import {
  BookOpenText,
  MessagesSquare,
  Database,
  ArrowRight,
  Quote,
  Check,
} from "lucide-react";
import { Heading } from "@/components/ui";
import {
  assetLabels,
  type Message,
  type Catalog,
  type Asset,
} from "@/contracts";
import { sourceLabel } from "@/lib/source-label";

export function Messages({
  items,
  focus = [],
  locate,
}: {
  items: Message[];
  focus?: string[];
  locate?: (id: string) => void;
}) {
  return (
    <div className="chat">
      {items.map((m) => (
        <div key={m.id} className={focus.includes(m.id) ? "highlight" : ""}>
          <div className="flex items-center gap-2 text-sm mb-1">
            <b className={m.role === "teacher" ? "teacher" : ""}>{m.speaker}</b>
            <span className="muted">
              {m.id.startsWith("edit-")
                ? ""
                : m.time.slice(5, 16).replace("T", " ")}
              　#{m.id}
            </span>
            {m.replyTo && <span className="muted">回复 #{m.replyTo}</span>}
          </div>
          <p>{m.text}</p>
          {locate && (
            <button className="link mt-1" onClick={() => locate(m.id)}>
              定位原话 #{m.id}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function Sources({
  data,
  topicId,
  focus,
  locate,
}: {
  data: Catalog;
  topicId: string;
  focus?: string[];
  locate?: (id: string) => void;
}) {
  const topic = data.topics.items.find((t) => t.id === topicId)!;
  const assets = data.assets.items.filter((a) => topic.assetIds.includes(a.id));
  const messages = data.messages.items.filter((m) =>
    assets.some((a) => a.contextIds.includes(m.id)),
  );
  return (
    <>
      <p className="mb-2 font-semibold">{topic.title}</p>
      <p className="muted mb-4">
        {data.messages.source.groupName} · {messages[0].time.slice(0, 10)} ·
        {data.messages.source.platform === "shiju_excerpt"
          ? "团队提供，未独立核对原 PDF"
          : sourceLabel(data.messages.source)}
      </p>
      <Messages
        items={messages}
        locate={locate}
        focus={
          focus ?? assets.flatMap((a) => a.answers.map((x) => x.messageId))
        }
      />
      <p className="muted mt-4">蓝色标注对应引用，灰色内容保留上下文。</p>
    </>
  );
}

export function Connection({
  data,
  next,
  imports,
  search,
}: {
  imports?: React.ReactNode;
  search?: (summary: boolean) => void;
  data: Catalog;
  next: () => void;
}) {
  return (
    <>
      <Heading
        title="社群接入"
        detail={
          data.messages.source.platform === "shiju_excerpt"
            ? "课程节选与编导设问，未读取社群历史。"
            : imports
              ? "可从已授权的文件导入，或调用本机已授权的 wechat-reader 读取历史；核对后再保存，不调用模型。"
              : "当前使用本地模拟消息，尚未连接真实社群。"
        }
      />
      {imports}
      <section className="card pad mb-5">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="tile blue">
            <MessagesSquare />
          </span>
          <div className="flex-1">
            <h2>{data.messages.source.groupName}</h2>
            <p className="muted mt-1">
              {data.messages.items[0].time.slice(0, 10)} ·{" "}
              {data.messages.items.length} 条消息
            </p>
          </div>
          <button className="secondary" onClick={next}>
            查看清洗结果 <ArrowRight />
          </button>
        </div>
      </section>
      <section className="card pad">
        <h2 className="row-title">
          <Database />{" "}
          {data.messages.source.platform === "shiju_excerpt"
            ? "节选与设问"
            : data.messages.source.mode === "mock"
              ? "模拟群聊"
              : data.messages.source.platform === "wechat-reader"
                ? "微信读取原话"
                : "导入原话"}
        </h2>
        {search && (
          <div className="row-actions mb-4">
            <button className="secondary" onClick={() => search(false)}>
              <MessagesSquare />
              搜索原话
            </button>
            <button className="secondary" onClick={() => search(true)}>
              <BookOpenText />
              讨论摘要
            </button>
          </div>
        )}
        <Messages items={data.messages.items} />
      </section>
    </>
  );
}

export function Library({
  data,
  inspect,
  topics,
  batchNav,
}: {
  data: Catalog;
  inspect: (asset: Asset) => void;
  topics: (a: string) => void;
  batchNav?: ReactNode;
}) {
  return (
    <>
      <Heading
        title="内容资产"
        detail={
          data.messages.source.platform === "shiju_excerpt"
            ? "根据课程节选拟写问题，点查看原话可核对页码。"
            : data.batchId
              ? "本批共 " +
                data.assets.items.length +
                " 条素材。请核对出处，再选择一条开始创作。"
              : "已整理 " +
                data.assets.items.length +
                " 组模拟问答，可回查原始发言。"
        }
      />
      {batchNav}
      <div className="cards-grid">
        {data.assets.items.map((a) => (
          <article className="card pad flex flex-col" key={a.id}>
            <div className="flex items-center justify-between gap-2">
              <span className="tag">
                <BookOpenText />
                {a.title}
              </span>
              <span className="muted flex items-center gap-1">
                <Check size={14} />
                {a.answers.length}{" "}
                {data.messages.source.platform === "shiju_excerpt"
                  ? "条节选"
                  : data.batchId
                    ? "条原话"
                    : "条回复"}
              </span>
            </div>
            {a.assetType && (
              <span className="mt-4 muted">{assetLabels[a.assetType]}</span>
            )}
            {a.question && <h3 className="my-4">{a.question.text}</h3>}
            {a.editorNote && (
              <p className="muted my-2">编辑备注 · {a.editorNote}</p>
            )}
            <p className="blockquote flex-1">
              {a.answers.map((answer) => answer.text).join("")}
            </p>
            <div className="mt-5 flex justify-between">
              <button className="plain" onClick={() => inspect(a)}>
                <Quote />
                查看原话
              </button>
              <button className="link" onClick={() => topics(a.id)}>
                {data.batchId ? "选题创作" : "相关选题"} <ArrowRight />
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
