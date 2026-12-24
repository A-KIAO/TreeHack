import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { LocalError } from "./local-api.ts";
import {
  readWxReadJson,
  wxReadLimit,
  type WxReadRows,
} from "../modules/assets/wechat-reader.ts";

const run = promisify(execFile);
type Env = Record<string, string | undefined>;
type Invoke = (
  file: string,
  args: string[],
  options: NonNullable<Parameters<typeof run>[2]>,
) => Promise<{ stdout: string; stderr: string }>;

export type ReaderQuery = { chat: string; since: string; until: string };
export type ReaderRuntime = { python: string; script: string };

function isFile(path: string) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
function isDir(path: string) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
function expand(value: string, env: Env, home: string) {
  return value
    .replace(/^~(?=$|[\\/])/, home)
    .replace(/%([^%]+)%/g, (_, name: string) => {
      const key = Object.keys(env).find(
        (k) => k.toLowerCase() === name.toLowerCase(),
      );
      return (
        env[key ?? name] ?? (name.toLowerCase() === "userprofile" ? home : "")
      );
    });
}
function pythonNames() {
  return process.platform === "win32"
    ? ["Scripts/python.exe"]
    : ["bin/python", "bin/python3"];
}
// install.ps1 / install.sh 把 wx.py 的绝对路径写进 wx.cmd / wx。
// 只有环境变量未指定 reader 时，才从它取安装位置。只读脚本，不执行它。
function fromShim(env: Env, home: string) {
  const shim = join(
    home,
    ".local",
    "bin",
    process.platform === "win32" ? "wx.cmd" : "wx",
  );
  if (!isFile(shim)) return {};
  try {
    const lines = readFileSync(shim, "utf8");
    const quoted = [...lines.matchAll(/"([^"\r\n]+)"/g)].map((m) => m[1]);
    const script = quoted.find((p) => /wx\.py$/i.test(p));
    const python = quoted.find((p) =>
      /(?:^|[\\/])python(?:\d+(?:\.\d+)*)?(?:\.exe)?$/i.test(p),
    );
    return {
      script: script ? expand(script, env, home) : undefined,
      python: python ? expand(python, env, home) : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * 读取 wechat-reader 已安装的 wx.py 和它的 Python 环境。
 * 不安装、不取密钥、不修改微信数据。环境变量显式指定时优先：
 * SHIJU_WX_READER（wx.py 或所在目录）与 SHIJU_WX_PYTHON。
 */
export function resolveReader(
  env: Env = process.env,
  home: string = homedir(),
): ReaderRuntime | undefined {
  const data = env.WXKIT_HOME
    ? expand(env.WXKIT_HOME, env, home)
    : join(home, ".wxdb");
  let script = env.SHIJU_WX_READER
    ? expand(env.SHIJU_WX_READER.trim(), env, home)
    : isFile(join(data, "app", "wx.py"))
      ? join(data, "app", "wx.py")
      : undefined;
  // Windows 体验包把原样读取器放在工作台旁的 wechat-reader/。
  if (!script)
    script = [
      join(process.cwd(), "wechat-reader", "wx.py"),
      join(process.cwd(), "..", "wechat-reader", "wx.py"),
    ].find(isFile);
  if (!script) script = fromShim(env, home).script;
  if (script && isDir(script)) script = join(script, "wx.py");
  let python = env.SHIJU_WX_PYTHON
    ? expand(env.SHIJU_WX_PYTHON.trim(), env, home)
    : [...pythonNames()].map((p) => join(data, "venv", p)).find(isFile);
  if (!python) python = fromShim(env, home).python;
  if (!script || !python) return undefined;
  script = resolve(script);
  python = resolve(python);
  return isFile(script) && isFile(python) ? { python, script } : undefined;
}

export function readerStatus(
  env: Env = process.env,
  home: string = homedir(),
): { available: boolean; hint?: string } {
  if (resolveReader(env, home)) return { available: true };
  return {
    available: false,
    hint: "尚未连接到 wechat-reader。Windows 体验包请先退出工作台，双击根目录的「连接微信.cmd」完成随包读取器的安装与授权读取；开发环境可设置 SHIJU_WX_READER 与 SHIJU_WX_PYTHON。读取器可能需要重启并重新登录微信，须由本人确认。",
  };
}

export function readerArgs(script: string, input: ReaderQuery) {
  return [
    "-X",
    "utf8",
    script,
    "read",
    input.chat,
    "--since",
    input.since,
    "--until",
    input.until,
    "--all",
    "--json",
  ];
}

function failure(error: unknown): LocalError {
  const e = error as {
    code?: string | number;
    killed?: boolean;
    stderr?: string;
    message?: string;
  };
  if (
    e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ||
    (e.message ?? "").includes("maxBuffer")
  )
    return new LocalError("读取结果过大，请缩短日期范围后再试。", 413);
  if (e.killed)
    return new LocalError(
      "wechat-reader 读取超时，请缩小日期范围后重试。",
      504,
    );
  if (locked(error))
    return new LocalError(
      "wechat-reader 的 SQLite 档案暂时被占用（可能正在后台同步）。已自动重试仍未成功，请稍等几秒再点“读取微信历史”；不要删除 ~/.wxdb/archive.db。",
      503,
    );
  const last = (e.stderr ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1);
  return new LocalError(
    "wechat-reader 未能读取这个会话。" +
      (last ? " " + last.slice(0, 180) : " 请检查安装、授权读取状态和群名。"),
    502,
  );
}

function locked(error: unknown) {
  const e = error as { stderr?: string; message?: string };
  return /database is locked|database table is locked|SQLITE_BUSY/i.test(
    (e.stderr ?? "") + "\n" + (e.message ?? ""),
  );
}

function output(raw: string) {
  const value = raw.replace(/^\uFEFF/, "").trim();
  try {
    return readWxReadJson(value);
  } catch (first) {
    // 少数 Python 环境会在 JSON 前打印提示；只在首尾有可剥离文本时重试。
    const start = value.indexOf("[");
    const end = value.lastIndexOf("]");
    if (start > 0 && end > start) {
      try {
        return readWxReadJson(value.slice(start, end + 1));
      } catch {
        /* 保留原始错误说明。 */
      }
    }
    if (first instanceof Error) throw new LocalError(first.message, 502);
    throw first;
  }
}

/** 只调用 `wx read ... --json`。不会调用 key、重启、同步或任何写命令。 */
export async function readWechatHistory(
  input: ReaderQuery,
  runtime: ReaderRuntime | undefined = resolveReader(),
  invoke: Invoke = run as unknown as Invoke,
  wait: (ms: number) => Promise<unknown> = delay,
): Promise<WxReadRows> {
  if (!runtime)
    throw new LocalError(
      "尚未配置 wechat-reader：请先完成它的安装和授权读取，再设置 SHIJU_WX_READER 与 SHIJU_WX_PYTHON。",
      503,
    );
  let stdout = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const reply = await invoke(
        runtime.python,
        readerArgs(runtime.script, input),
        {
          cwd: dirname(runtime.script),
          windowsHide: true,
          timeout: 60_000,
          maxBuffer: wxReadLimit * 3,
          encoding: "utf8",
          env: {
            ...process.env,
            PYTHONIOENCODING: "utf-8",
            PYTHONUTF8: "1",
          },
        },
      );
      stdout = reply.stdout;
      break;
    } catch (e) {
      if (attempt < 2 && locked(e)) {
        await wait(attempt === 0 ? 1500 : 4000);
        continue;
      }
      throw failure(e);
    }
  }
  if (!stdout.trim())
    throw new LocalError(
      "wechat-reader 没有返回消息。请核对群名、日期范围与读取器覆盖范围。",
      502,
    );
  return output(stdout);
}

export function readerSource(
  result: WxReadRows,
  mode: "sync" | "import" = "sync",
) {
  return {
    platform: "wechat-reader",
    groupId:
      "wxr-" +
      createHash("sha256")
        .update("shiju:wechat-reader:group:" + result.chat)
        .digest("hex")
        .slice(0, 24),
    name: result.chatName,
    mode,
  };
}
