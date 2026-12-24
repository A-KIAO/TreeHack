import { useMemo, useState } from "react";
import {
  linkedPicks,
  makePair,
  type ExportRow,
  type LinkedPick,
  type Selection,
} from "./wechat-export.ts";
import { type inspectPair } from "./intake.ts";
import type { WxReadSource } from "./wechat-reader.ts";
import { assetLabels } from "../../contracts/index.ts";

function label(r: ExportRow) {
  return (
    r.time.slice(5, 16).replace("T", " ") +
    " · 发言人 " +
    r.person +
    " · " +
    r.text.slice(0, 45)
  );
}
export function WechatPicker({
  rows,
  preview,
  source,
}: {
  rows: ExportRow[];
  preview: (pair?: ReturnType<typeof inspectPair>["pair"]) => void;
  source?: WxReadSource;
}) {
  const [teacher, setTeacher] = useState(0);
  const [group, setGroup] = useState(source ? "微信读取群" : "微信单群");
  const [mock, setMock] = useState(false);
  const [query, setQuery] = useState("");
  const [first, setFirst] = useState("");
  const [question, setQuestion] = useState("");
  const [more, setMore] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [choices, setChoices] = useState<Selection[]>([]);
  const [error, setError] = useState("");
  const people = useMemo(() => {
    const list = new Map<number, ExportRow>();
    for (const row of rows)
      if (!list.has(row.person)) list.set(row.person, row);
    return [...list.values()];
  }, [rows]);
  const counts = useMemo(() => {
    const list = new Map<number, number>();
    for (const row of rows)
      list.set(row.person, (list.get(row.person) ?? 0) + 1);
    return list;
  }, [rows]);
  const chosen = new Set(choices.flatMap((c) => c.answers));
  const usedRows = new Set(
    choices.flatMap((c) => [...(c.question ? [c.question] : []), ...c.answers]),
  );
  const candidates = teacher
    ? linkedPicks(rows, teacher).filter(
        (c) =>
          c.answers.every((id) => !usedRows.has(id)) &&
          !(c.question && usedRows.has(c.question)),
      )
    : [];
  const options = rows.filter(
    (r) =>
      r.person === teacher &&
      !chosen.has(r.id) &&
      (!query || r.text.includes(query) || r.time.includes(query)),
  );
  const shareOptions = options.filter((r) => r.kind === "text" && !r.replyTo);
  const index = rows.findIndex((r) => r.id === first);
  const entry = rows[index];
  const earlier = rows.slice(0, Math.max(index, 0));
  const following = entry
    ? rows
        .slice(index + 1, index + 16)
        .filter((r) => r.person === teacher && !chosen.has(r.id))
    : [];
  if (entry)
    for (const id of more) {
      const row = rows.find((r) => r.id === id);
      if (row && !following.includes(row)) following.push(row);
    }
  following.sort((a, b) => rows.indexOf(a) - rows.indexOf(b));
  const prompts = earlier.slice(-500);
  if (entry?.replyTo && !prompts.some((r) => r.id === entry.replyTo)) {
    const linked = earlier.find((r) => r.id === entry.replyTo);
    if (linked) prompts.unshift(linked);
  }
  function suggestedTitle(row: ExportRow | undefined, ref: string) {
    const question = ref ? rows.find((x) => x.id === ref) : undefined;
    const text = question?.text ?? row?.text ?? "";
    return text.length <= 28 ? text : [...text].slice(0, 20).join("") + "…";
  }
  function select(r?: ExportRow) {
    setFirst(r?.id ?? "");
    setQuestion(r?.replyTo ?? "");
    setTitle(suggestedTitle(r, r?.replyTo ?? ""));
    setMore([]);
    setError("");
  }
  function chooseCandidate(pick: LinkedPick) {
    const firstAnswer = pick.answers[0];
    setFirst(firstAnswer ?? "");
    setQuestion(pick.question ?? "");
    setTitle(
      suggestedTitle(
        rows.find((r) => r.id === firstAnswer),
        pick.question ?? "",
      ),
    );
    setMore(pick.answers.slice(1));
    setError("");
  }
  function update(picks: Selection[], alias = group, example = mock) {
    setError("");
    try {
      preview(
        picks.length
          ? makePair(rows, teacher, picks, alias, example, source)
          : undefined,
      );
      setChoices(picks);
      return true;
    } catch (e) {
      preview(undefined);
      setError(e instanceof Error ? e.message : "请检查选择。");
      return false;
    }
  }
  const ask = earlier.find((r) => r.id === question);
  const kind = ask
    ? ask.person === teacher
      ? "teacher_self_qa"
      : "student_qa"
    : "teacher_share";
  return (
    <div className="wx-picker">
      <p className="muted">
        可选文字 {rows.length} 条 · 北京时间{" "}
        {rows[0].time.slice(0, 16).replace("T", " ")} 至{" "}
        {rows.at(-1)!.time.slice(0, 16).replace("T", " ")}
        。已跳过撤回及非文字消息。导出以北京时间为准，重名发言人请另行核对。
        {source &&
          " 本次来自 wechat-reader 的授权读取；#wxr-编号保留读取器消息号，便于回查原消息。"}
      </p>
      <p className="wx-step">第 1 步 · 谁是讲师？</p>
      <div className="intake-grid">
        <label>
          群代号
          <input
            className="field"
            maxLength={40}
            value={group}
            onChange={(e) => {
              setGroup(e.target.value);
              update(choices, e.target.value);
            }}
          />
        </label>
        <label>
          讲师发言人
          <select
            className="field"
            aria-label="讲师发言人"
            value={teacher}
            disabled={!!choices.length}
            onChange={(e) => {
              const person = Number(e.target.value);
              setTeacher(person);
              setQuery("");
              const linked = linkedPicks(rows, person).find((pick) =>
                pick.answers.every((id) => !usedRows.has(id)),
              );
              if (linked) chooseCandidate(linked);
              else select(rows.find((r) => r.person === person));
            }}
          >
            <option value={0}>请选择讲师发言人</option>
            {people.map((r) => (
              <option key={r.person} value={r.person}>
                发言人 {r.person} · {counts.get(r.person) ?? 0} 条发言 ·{" "}
                {r.time.slice(5, 16).replace("T", " ")} · {r.text.slice(0, 42)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!source && (
        <label className="consent">
          <input
            type="checkbox"
            checked={mock}
            onChange={(e) => {
              setMock(e.target.checked);
              update(choices, group, e.target.checked);
            }}
          />
          模拟样例
        </label>
      )}
      {!!teacher && (
        <>
          <p className="wx-step">第 2 步 · 核对讲师回复和原问题</p>
          {candidates.length > 0 && (
            <div className="wx-candidates">
              <p className="muted">
                按明确的回复/引用关系找到 {candidates.length}{" "}
                组引用候选，不代表一定是问答或适合创作。点一张带到下方核对；
                只是接话、玩梗或不需要的回复，请取消勾选或跳过。
              </p>
              {candidates.slice(0, 12).map((pick) => {
                const questionRow = pick.question
                  ? rows.find((r) => r.id === pick.question)
                  : undefined;
                const answers = pick.answers
                  .map((id) => rows.find((r) => r.id === id))
                  .filter((r): r is ExportRow => !!r);
                const active =
                  first === pick.answers[0] && questionRow?.id === question;
                return (
                  <button
                    type="button"
                    key={questionRow?.id ?? pick.answers[0]}
                    className={"wx-candidate" + (active ? " active" : "")}
                    aria-pressed={active}
                    onClick={() => chooseCandidate(pick)}
                  >
                    <span className="tag">引用候选 · 待核对</span>
                    <b>{suggestedTitle(answers[0], pick.question ?? "")}</b>
                    {questionRow && <small>问：{questionRow.text}</small>}
                    <small>答：{answers.map((r) => r.text).join(" ")}</small>
                    <span className="link">点此带入下方核对</span>
                  </button>
                );
              })}
              {candidates.length > 12 && (
                <p className="muted">只显示前 12 组，其余请在下方手动选择。</p>
              )}
            </div>
          )}
          <div className="wx-share">
            <p>
              <b>没有学员提问，只有讲师自己的发言？</b> 在下方「讲师原话 /
              讲师分享」选一条讲师普通文字发言，原问题留空为「无提问 ·
              讲师主动分享」，即可保存为讲师分享。当前有 {shareOptions.length}{" "}
              条可选。
            </p>
            {shareOptions.length > 0 && (
              <button
                type="button"
                className="link"
                onClick={() => select(shareOptions[0])}
              >
                选第一条讲师分享
              </button>
            )}
          </div>
          <div className="intake-grid">
            <label>
              查找讲师发言
              <input
                type="search"
                className="field"
                placeholder="输入日期或关键词"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  select();
                }}
              />
            </label>
            <label>
              讲师原话 / 讲师分享
              <select
                className="field"
                value={first}
                onChange={(e) =>
                  select(options.find((r) => r.id === e.target.value))
                }
              >
                <option value="">
                  请选择一条发言
                  {options.length > 500 ? "（只显示前 500 条）" : ""}
                </option>
                {options.slice(0, 500).map((r) => (
                  <option key={r.id} value={r.id}>
                    {label(r)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {entry && (
            <>
              <p className="wx-speech">{entry.text}</p>
              {entry.replyTo && question === entry.replyTo && (
                <p className="muted">
                  已按引用关系带入原问题，请核对；不对可以改。
                </p>
              )}
              <div className="intake-grid">
                <label>
                  原问题
                  <select
                    aria-label="原问题"
                    className="field"
                    value={question}
                    onChange={(e) => {
                      if (title === suggestedTitle(entry, question))
                        setTitle(suggestedTitle(entry, e.target.value));
                      setQuestion(e.target.value);
                    }}
                  >
                    <option value="">
                      {entry.kind === "quote"
                        ? "请核对引用并选中原文"
                        : "无提问 · 讲师主动分享"}
                    </option>
                    {prompts.map((r) => (
                      <option key={r.id} value={r.id}>
                        {label(r)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  素材标题
                  <input
                    className="field"
                    value={title}
                    maxLength={60}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
              </div>
              {ask && (
                <p className="muted">
                  {assetLabels[kind]} · {ask.text}
                </p>
              )}
              {entry.kind === "quote" && !entry.replyTo && (
                <p className="muted">
                  引用未能唯一对应。请人工核对原问题，无法确认时跳过。
                </p>
              )}
              {following.length > 0 && (
                <details open>
                  <summary>合并后续讲师回复（可选）</summary>
                  {following.map((r) => (
                    <label className="consent" key={r.id}>
                      <input
                        type="checkbox"
                        checked={more.includes(r.id)}
                        onChange={(e) =>
                          setMore(
                            e.target.checked
                              ? [...more, r.id]
                              : more.filter((x) => x !== r.id),
                          )
                        }
                      />
                      {r.time.slice(5, 16).replace("T", " ")} · {r.text}
                    </label>
                  ))}
                </details>
              )}
              <button
                className="secondary"
                disabled={
                  !title.trim() ||
                  !group.trim() ||
                  (!question && entry.kind === "quote")
                }
                onClick={() => {
                  if (
                    update([
                      ...choices,
                      {
                        question: question || null,
                        title,
                        answers: [first, ...more],
                      },
                    ])
                  )
                    select();
                }}
              >
                {entry.kind === "quote" || question
                  ? "确认这组问答"
                  : "确认这条讲师分享"}
              </button>
            </>
          )}
        </>
      )}
      {choices.map((c, i) => (
        <p key={c.answers[0]} className="flex justify-between gap-3">
          {i + 1}. {c.title}
          <button
            className="link"
            onClick={() => update(choices.filter((_, n) => n !== i))}
          >
            移除
          </button>
        </p>
      ))}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
