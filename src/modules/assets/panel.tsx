import {
  BookOpenText,
  MessagesSquare,
  Database,
  ArrowRight,
  Quote,
  Check,
} from "lucide-react";
import { Heading } from "@/components/ui";
import type { Message, Workspace, Asset } from "@/contracts";

export function Messages({
  items,
  focus = [],
}: {
  items: Message[];
  focus?: string[];
}) {
  return (
    <div className="chat">
      {items.map((m) => (
        <div key={m.id} className={focus.includes(m.id) ? "highlight" : ""}>
          <div className="flex items-center gap-2 text-sm mb-1">
            <b className={m.role === "teacher" ? "teacher" : ""}>{m.speaker}</b>
            <span className="muted">
              {m.time.slice(11, 16)}　#{m.id}
            </span>
            {m.replyTo && <span className="muted">回复 #{m.replyTo}</span>}
          </div>
          <p>{m.text}</p>
        </div>
      ))}
    </div>
  );
}

export function Sources({
  data,
  topicId,
  focus,
}: {
  data: Workspace;
  topicId: string;
  focus?: string[];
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
        模拟数据
      </p>
      <Messages
        items={messages}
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
}: {
  data: Workspace;
  next: () => void;
}) {
  return (
    <>
      <Heading
        title="社群接入"
        detail="当前使用本地模拟消息，尚未连接真实社群。"
      />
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
          <Database /> 模拟群聊
        </h2>
        <Messages items={data.messages.items} />
      </section>
    </>
  );
}

export function Library({
  data,
  inspect,
  topics,
}: {
  data: Workspace;
  inspect: (asset: Asset) => void;
  topics: (a: string) => void;
}) {
  return (
    <>
      <Heading
        title="内容资产"
        detail={
          "已整理 " + data.assets.items.length + " 组模拟问答，可回查原始发言。"
        }
      />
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
                {a.answers.length} 条回复
              </span>
            </div>
            <h3 className="my-4">{a.question.text}</h3>
            <p className="blockquote flex-1">
              {a.answers.map((answer) => answer.text).join("")}
            </p>
            <div className="mt-5 flex justify-between">
              <button className="plain" onClick={() => inspect(a)}>
                <Quote />
                查看原话
              </button>
              <button className="link" onClick={() => topics(a.id)}>
                相关选题 <ArrowRight />
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
