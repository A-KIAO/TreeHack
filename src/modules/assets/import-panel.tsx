import { useEffect, useRef, useState } from "react";
import { FileUp, FolderOpen } from "lucide-react";
import { assetLabels, type Catalog } from "../../contracts/index.ts";
import { inspectPair, fileLimit, type BatchInfo } from "./intake.ts";
import { WechatPicker } from "./wechat-picker.tsx";
import { readExport, type ExportRow } from "./wechat-export.ts";
import { WxReaderPanel } from "./wechat-reader-panel.tsx";
import type { WxReadSource } from "./wechat-reader.ts";
import { sourceLabel } from "../../lib/source-label.ts";

async function request<T>(path = "", init?: RequestInit) {
  const res = await fetch("/api/materials" + path, {
    ...init,
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "读取失败。");
  return data as T;
}
const names = ["messages", "assets"] as const;
type Pair = ReturnType<typeof inspectPair>;
function parseFile(text: string, name: string) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, "")) as unknown;
  } catch {
    throw new Error(name + ".json 无法解析，请检查 JSON 格式和 UTF-8 编码。");
  }
}
export function ImportPanel({
  onSelect,
}: {
  onSelect: (catalog: Catalog, duplicate?: boolean) => void;
}) {
  const [list, setList] = useState<BatchInfo[]>([]);
  const [id, setId] = useState("");
  const [mode, setMode] = useState<"file" | "dual" | "reader">("file");
  const [source, setSource] = useState<WxReadSource>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [rows, setRows] = useState<ExportRow[]>([]);
  const [preview, setPreview] = useState<Pair>();
  const files = useRef<Partial<Record<(typeof names)[number], File>>>({});
  const token = useRef(0);
  useEffect(() => {
    let live = true;
    request<BatchInfo[]>()
      .then((data) => {
        if (live) {
          setList(data);
          setId(data[0]?.id ?? "");
        }
      })
      .catch(() => {
        if (live) setError("无法获取本机历史批次。");
      });
    return () => {
      live = false;
      token.current++;
    };
  }, []);
  function reset() {
    token.current++;
    setError("");
    setRows([]);
    setPreview(undefined);
    setSource(undefined);
  }
  async function choose(file?: File, name?: (typeof names)[number]) {
    reset();
    const current = token.current;
    try {
      if (name) {
        files.current[name] = file;
        const { messages, assets } = files.current;
        if (!messages || !assets) return;
        if (messages.size + assets.size > fileLimit)
          throw new Error("两个 JSON 合计最多 2 MiB，请分批导入。");
        const [m, a] = await Promise.all([messages.text(), assets.text()]);
        if (current !== token.current) return;
        setPreview(
          inspectPair({
            messages: parseFile(m, "messages"),
            assets: parseFile(a, "assets"),
          }),
        );
      } else if (file) {
        if (file.size > fileLimit * 4)
          throw new Error("单文件最多 8 MiB，请按时间段拆分。");
        const raw = await file.text();
        if (current === token.current)
          setRows(readExport(raw, /\.csv$/i.test(file.name)));
      }
    } catch (e) {
      if (current === token.current)
        setError(e instanceof Error ? e.message : "请检查文件格式。");
    }
  }
  async function openBatch(save: boolean) {
    if (pending || (save && !preview)) return;
    setPending(true);
    setError("");
    try {
      const result = save
        ? await request<{ id: string; duplicate: boolean }>("", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ confirmed: true, pair: preview!.pair }),
          })
        : { id, duplicate: false };
      const data = await request<Catalog>(
        "?batchId=" + encodeURIComponent(result.id),
      );
      if (data.batchId === result.id) onSelect(data, result.duplicate);
    } catch (e) {
      setError(e instanceof Error ? e.message : "请检查本机服务。");
      setPending(false);
    }
  }
  return (
    <section className="card pad mb-5 intake">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="row-title">
          <FileUp />
          导入素材
        </h2>
        <div className="intake-tabs">
          {(
            [
              ["file", "微信单文件"],
              ["dual", "双文件导入"],
              ["reader", "微信历史读取"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              aria-pressed={mode === value}
              disabled={pending}
              onClick={() => {
                if (mode !== value) {
                  reset();
                  files.current = {};
                  setMode(value);
                }
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <fieldset disabled={pending}>
        {mode === "dual" ? (
          <>
            <p className="muted">
              选择同一批次的两个 UTF-8 JSON 文件，合计不超过 2 MiB。
            </p>
            <div className="intake-grid">
              {names.map((k) => (
                <label key={k}>
                  {k}.json
                  <input
                    type="file"
                    name={k + ".json"}
                    accept=".json"
                    onChange={(e) => void choose(e.target.files?.[0], k)}
                  />
                </label>
              ))}
            </div>
          </>
        ) : mode === "file" ? (
          <>
            <p className="muted">
              选择单个群的已授权明文 JSON 或 CSV，最多 8
              MiB。原文件仅在浏览器中解析，确认后只保存选中的内容。
            </p>
            <label>
              微信导出文件
              <input
                type="file"
                name="wechat-export"
                accept=".json,.csv"
                onChange={(e) => void choose(e.target.files?.[0])}
              />
            </label>
          </>
        ) : (
          <WxReaderPanel
            disabled={pending}
            onStart={() => reset()}
            onRows={(data) => {
              reset();
              setRows(data.rows);
              setSource(data.source);
            }}
          />
        )}
        {mode !== "dual" && rows.length > 0 && (
          <WechatPicker
            key={token.current}
            rows={rows}
            source={source}
            preview={(pair) => {
              setError("");
              setPreview(
                pair ? { pair, inferred: 0, local: false } : undefined,
              );
            }}
          />
        )}
        {preview && (
          <div className="intake-check">
            <b>
              {preview.pair.messages.source.groupName} ·{" "}
              {sourceLabel(preview.pair.messages.source)} ·{" "}
              {preview.pair.messages.items.length} 条消息 ·{" "}
              {preview.pair.assets.items.length} 条素材
            </b>
            {(preview.local || preview.inferred > 0) && (
              <p>
                {preview.local ? "旧来源 local 将标为文件导入。" : ""}已有{" "}
                {preview.inferred} 条根据发言角色推断类型，请逐条核对。
              </p>
            )}
            <div className="intake-review">
              {preview.pair.assets.items.map((a) => (
                <details key={a.id}>
                  <summary>
                    {assetLabels[a.assetType!]} · {a.title}
                  </summary>
                  {a.question && <p>{a.question.text}</p>}
                  {a.answers.map((m) => (
                    <p key={m.messageId}>{m.text}</p>
                  ))}
                  {a.editorNote && <p>编辑备注 · {a.editorNote}</p>}
                </details>
              ))}
              <details>
                <summary>核对将要保存的全部消息</summary>
                {preview.pair.messages.items.map((m) => (
                  <p key={m.id}>
                    {m.speaker} · {m.time.slice(0, 16).replace("T", " ")} ·{" "}
                    {m.text}
                  </p>
                ))}
              </details>
            </div>
            <p className="muted">
              点击“确认无误，本机导入”即表示已核对来源、素材类型和原话，
              确认有权在本机保存，且已脱敏。
            </p>
            <button className="primary" onClick={() => void openBatch(true)}>
              确认无误，本机导入
            </button>
          </div>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {list.length > 0 && (
        <div className="intake-history">
          <label>
            已导入批次
            <select
              className="field"
              aria-label="已导入批次"
              disabled={pending}
              value={id}
              onChange={(e) => setId(e.target.value)}
            >
              {list.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.mode === "mock" ? "模拟" : "导入"} · {item.group} ·{" "}
                  {item.count} 条 ·{" "}
                  {new Date(item.time).toLocaleString("zh-CN")} ·{" "}
                  {item.id.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          <button
            className="secondary"
            disabled={pending || !id}
            onClick={() => void openBatch(false)}
          >
            <FolderOpen />
            查看素材
          </button>
        </div>
      )}
    </section>
  );
}
