import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  MessageSquareText,
  ScrollText,
  Search,
  TextQuote,
  Reply,
  CornerDownRight,
} from "lucide-react";
import { assetLabels, type Catalog } from "../../contracts/index.ts";
import {
  lookup,
  contextFor,
  localTime,
  pageSize,
  type Filters,
  type Hit,
  type Results,
  type Nearby,
} from "./history.ts";

export type LookupProps = {
  data: Catalog;
  query: string;
  setQuery: (value: string) => void;
  summary?: boolean;
  startId?: string;
  children: ReactNode;
};
type Target = { batchId?: string; messageId: string };
const origin = (s: Hit | Nearby) =>
  [
    s.groupName,
    s.excerpt ? "课程节选" : s.mode === "mock" ? "模拟" : "文件导入",
    s.batchId?.slice(0, 8),
  ]
    .filter(Boolean)
    .join(" · ");
function asTarget(hit: Hit) {
  return { batchId: hit.batchId, messageId: hit.focus.id };
}
function Marker({ value, term }: { value: string; term: string }) {
  const q = term.trim();
  const at = q ? value.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (at < 0) return <>{value}</>;
  return (
    <>
      {value.slice(0, at)}
      <mark>{value.slice(at, at + q.length)}</mark>
      {value.slice(at + q.length)}
    </>
  );
}

// Ignore old responses immediately, including during debounce and when switching scopes.
function useArchiveRequest<T>(body: string | undefined, delay: number) {
  const [state, setState] = useState<{
    key: string;
    data?: T;
    error?: string;
  }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!body) return;
    const cancel = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch("/api/materials", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: cancel.signal,
          body,
        });
        const value = await r.json();
        if (!r.ok) throw Error(value.error || "无法读取本机记录。");
        if (!cancel.signal.aborted) setState({ key: body, data: value });
      } catch (e) {
        if (!cancel.signal.aborted)
          setState({
            key: body,
            error: e instanceof Error ? e.message : "检索失败。",
          });
      }
    }, delay);
    return () => {
      clearTimeout(timer);
      cancel.abort();
    };
  }, [body, delay, attempt]);
  const current = state?.key === body ? state : undefined;
  return {
    data: current?.data,
    error: current?.error,
    again: () => {
      setState(undefined);
      retry((n) => n + 1);
    },
  };
}
function ResultCard({
  row,
  query,
  open,
}: {
  row: Hit;
  query: string;
  open: () => void;
}) {
  const { focus: m, digest: d } = row;
  const text = m.text;
  const at = text.toLowerCase().indexOf(query.trim().toLowerCase());
  const start = at > 65 ? at - 36 : 0;
  const end = start + Math.max(155, query.trim().length + 65);
  return (
    <button className="lookup-hit" onClick={open}>
      <span className="lookup-meta">
        <span>{origin(row)}</span>
        <span>
          {row.excerpt ? "节选" : localTime(m.time)} · #{m.id}
        </span>
      </span>
      {d ? (
        <>
          <span className="lookup-author">
            <span className="lookup-label">
              {row.excerpt ? "课程节选" : assetLabels[d.type]}
            </span>
            <b>
              <Marker value={d.title} term={query} />
            </b>
          </span>
          {d.question && d.question !== d.title && (
            <span className="lookup-question">
              <Marker value={d.question} term={query} />
            </span>
          )}
          <span className="lookup-line">
            <TextQuote size={15} />
            <span>
              <Marker value={d.answer} term={query} />
            </span>
          </span>
          <span className="lookup-more">
            {d.count} 条讲师原话 · 查看出处 <ChevronRight size={14} />
          </span>
        </>
      ) : (
        <>
          <span className="lookup-author">
            <b>{m.speaker}</b>
            {m.role === "teacher" && <span className="lookup-label">讲师</span>}
            {m.replyTo && <small>回复 #{m.replyTo}</small>}
          </span>
          <span className="lookup-text">
            {start > 0 ? "…" : ""}
            <Marker value={text.slice(start, end)} term={query} />
            {end < text.length ? "…" : ""}
          </span>
        </>
      )}
    </button>
  );
}
function Location({
  target,
  data,
  open,
  back,
  previous,
}: {
  target: Target;
  data: Catalog;
  open: (id: string) => void;
  back: () => void;
  previous?: () => void;
}) {
  const here = target.batchId === data.batchId;
  const req = useArchiveRequest<Nearby>(
    here ? undefined : JSON.stringify({ action: "context", ...target }),
    0,
  );
  const result = here ? contextFor(data, target.messageId) : req.data;
  const focused = useRef<HTMLElement>(null);
  useEffect(() => {
    if (result && focused.current) {
      focused.current.focus({ preventScroll: true });
      focused.current.scrollIntoView({ block: "nearest" });
    }
  }, [result?.target, result?.batchId]);
  return (
    <div className="lookup-detail">
      <div className="lookup-bar">
        <button className="link" onClick={back}>
          <ArrowLeft size={15} />
          返回结果
        </button>
        {previous && (
          <button className="link" onClick={previous}>
            返回上一句
          </button>
        )}
      </div>
      {!result ? (
        here || req.error ? (
          <p role="alert">
            {req.error || "当前记录中找不到这条原话。"}
            {!here && (
              <button className="link" onClick={req.again}>
                重试
              </button>
            )}
          </p>
        ) : (
          <p role="status">定位原话中…</p>
        )
      ) : (
        <>
          <div className="lookup-banner">
            <b>{origin(result)}</b>
            <p>
              第 {result.position} / {result.total} 条 · 仅展示已保存的相邻内容
              {result.excerpt ? "，时间为节选标注" : "，可能缺少中间消息"}
            </p>
          </div>
          <div className="lookup-conversation">
            {result.messages.map((m) => {
              const selected = m.id === result.target;
              return (
                <article
                  key={m.id}
                  ref={selected ? focused : undefined}
                  aria-current={selected ? "true" : undefined}
                  tabIndex={selected ? -1 : undefined}
                >
                  <div className="lookup-meta">
                    <span>
                      <b>{m.speaker}</b> {selected && <strong>定位原话</strong>}
                    </span>
                    <span>
                      {m.id.startsWith("edit-")
                        ? "编导设问"
                        : localTime(m.time)}{" "}
                      · #{m.id}
                    </span>
                  </div>
                  <p>{m.text}</p>
                  <div className="lookup-bar">
                    {m.replyTo && (
                      <button className="link" onClick={() => open(m.replyTo!)}>
                        <Reply size={13} />
                        回复 #{m.replyTo}
                      </button>
                    )}
                    {!selected && (
                      <button className="link" onClick={() => open(m.id)}>
                        定位此句
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <h3>关联素材</h3>
          {!result.links.length && (
            <p className="muted">这条消息没有关联到已整理的素材。</p>
          )}
          {result.links.map((a) => (
            <div key={a.id} className="lookup-source">
              <div className="lookup-bar">
                <b>{a.title}</b>
                <span className="lookup-label">{a.relation}</span>
              </div>
              <div className="lookup-links">
                {a.question && (
                  <button
                    className="link"
                    disabled={a.question === target.messageId}
                    onClick={() => open(a.question!)}
                  >
                    {result.excerpt
                      ? "设问"
                      : a.type === "teacher_self_qa"
                        ? "自问"
                        : "问题"}{" "}
                    #{a.question}
                  </button>
                )}
                {a.answers.map((id) => (
                  <button
                    className="link"
                    key={id}
                    onClick={() => open(id)}
                    disabled={id === target.messageId}
                  >
                    <CornerDownRight size={13} />
                    讲师原话 #{id}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function Lookup({
  data,
  query,
  setQuery,
  children,
  summary,
  startId,
}: LookupProps) {
  const [mode, setMode] = useState<Filters["mode"]>(
    summary ? "summary" : "messages",
  );
  const [all, setAll] = useState(false);
  const [date, setDate] = useState("");
  const [speaker, setSpeaker] = useState("");
  const [page, setPage] = useState(0);
  const [trail, setTrail] = useState<Target[]>(() =>
    startId ? [{ messageId: startId, batchId: data.batchId }] : [],
  );
  const active = trail.at(-1);
  const list = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);
  const filters = useMemo(
    () => ({ mode, query, speaker, date, page }),
    [mode, query, speaker, date, page],
  );
  const local = useMemo(
    () => (all ? undefined : lookup([data], filters)),
    [data, filters, all],
  );
  const req = useArchiveRequest<Results>(
    all ? JSON.stringify({ action: "search", ...filters }) : undefined,
    180,
  );
  const result = all ? req.data : local;
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [filters, all]);
  function resetPage() {
    setPage(0);
    scroll.current = 0;
  }
  const digest = mode === "summary";
  const filtered = !!(query || speaker || date);
  const showPicks = !all && !digest && !date && !speaker && !!children;
  const pages = Math.ceil((result?.total ?? 0) / pageSize);
  return (
    <div className="lookup">
      {active ? (
        <Location
          data={data}
          target={active}
          open={(messageId) =>
            setTrail((stack) => [...stack, { ...active, messageId }])
          }
          previous={
            trail.length > 1 ? () => setTrail((t) => t.slice(0, -1)) : undefined
          }
          back={() => {
            setTrail([]);
            requestAnimationFrame(() => {
              if (list.current) list.current.scrollTop = scroll.current;
            });
          }}
        />
      ) : (
        <>
          <label className="field lookup-input">
            <Search size={17} />
            <input
              aria-label="搜索工作区"
              type="search"
              placeholder={
                digest
                  ? "搜索讨论标题、问题或讲师原话"
                  : all
                    ? "搜索原话或消息编号"
                    : "搜索原话、消息编号、素材或选题"
              }
              value={query}
              maxLength={240}
              onChange={(e) => {
                resetPage();
                setQuery(e.target.value);
              }}
            />
          </label>
          <div className="lookup-bar lookup-tabs">
            <div className="lookup-modes">
              <button
                aria-pressed={!digest}
                onClick={() => {
                  resetPage();
                  setMode("messages");
                }}
              >
                <MessageSquareText size={16} />
                聊天原话
              </button>
              <button
                aria-pressed={digest}
                onClick={() => {
                  resetPage();
                  setMode("summary");
                }}
              >
                <ScrollText size={16} />
                讨论摘要
              </button>
            </div>
            <div className="lookup-scope" role="group" aria-label="搜索范围">
              <button
                aria-pressed={!all}
                onClick={() => {
                  resetPage();
                  setAll(false);
                }}
              >
                当前记录
              </button>
              <button
                aria-pressed={all}
                onClick={() => {
                  resetPage();
                  setAll(true);
                }}
              >
                全部已导入
              </button>
            </div>
          </div>
          <div className="lookup-filters">
            <input
              className="field"
              aria-label="发言人筛选"
              maxLength={100}
              placeholder="发言人"
              value={speaker}
              onChange={(e) => {
                resetPage();
                setSpeaker(e.target.value);
              }}
            />
            <input
              className="field"
              aria-label="消息日期"
              title="消息日期（北京时间）"
              type="date"
              value={date}
              onChange={(e) => {
                resetPage();
                setDate(e.target.value);
              }}
            />
            <button
              className="link"
              disabled={!filtered}
              onClick={() => {
                resetPage();
                setSpeaker("");
                setQuery("");
                setDate("");
              }}
            >
              重置
            </button>
          </div>
          <div className="lookup-bar lookup-note">
            <span>
              {all
                ? result
                  ? result.batches + " 批已导入记录"
                  : "本机已导入记录"
                : data.messages.source.groupName}{" "}
              · 北京时间
            </span>
            <b role="status">
              {result
                ? result.total + (digest ? " 条摘要" : " 条原话")
                : req.error
                  ? "检索失败"
                  : "检索中…"}
            </b>
          </div>
          {digest && (
            <p className="lookup-guide">
              从已整理的素材中摘录。点开可核对原话和其他回复，问答可能跨日。
            </p>
          )}
          <div
            ref={list}
            className="lookup-list"
            role="region"
            aria-label="检索结果"
          >
            {req.error && (
              <p role="alert">
                {req.error}{" "}
                <button className="link" onClick={req.again}>
                  重试
                </button>
              </p>
            )}
            {result?.total === 0 && !showPicks && (
              <div className="lookup-none">
                <Search size={22} />
                <b>
                  {all && !result.batches
                    ? "还没有导入过记录"
                    : "当前范围内没有匹配结果"}
                </b>
                <span>
                  {all
                    ? "只能检索已导入并保存在本机的内容。"
                    : "试试更换关键词，或切换到「全部已导入」。"}
                </span>
              </div>
            )}
            {result?.rows.map((h) => (
              <ResultCard
                row={h}
                query={query}
                key={
                  (h.batchId ?? "current") + ":" + (h.digest?.id ?? h.focus.id)
                }
                open={() => {
                  scroll.current = list.current?.scrollTop ?? 0;
                  setTrail([asTarget(h)]);
                }}
              />
            ))}
            {showPicks && (
              <div className="lookup-picks">
                <h3>素材与选题</h3>
                {children}
              </div>
            )}
          </div>
          <div className="lookup-bar lookup-bottom">
            <span>仅查本机 · 不调用模型</span>
            {pages > 1 && (
              <div>
                <button
                  aria-label="上一页"
                  className="link"
                  disabled={!page}
                  onClick={() => setPage(page - 1)}
                >
                  <ArrowLeft size={15} />
                </button>{" "}
                {page + 1} / {pages}{" "}
                <button
                  aria-label="下一页"
                  className="link"
                  disabled={page >= pages - 1}
                  onClick={() => setPage(page + 1)}
                >
                  <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
