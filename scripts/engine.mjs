import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { localCopy, motionFiles } from "./engine-v07.mjs";

const flags = ["--legacy", "--v05", "--v07"];
const [mode, source] = process.argv.slice(2).filter((a) => !flags.includes(a));
const selected = flags.filter((flag) => process.argv.includes(flag));
if (selected.length > 1) throw Error("只能指定一个引擎版本。");
const legacy = process.argv.includes("--legacy");
const modern = selected.length
  ? selected[0] === "--v07"
  : mode === "--setup"
    ? !!source && existsSync(join(source, "qa_check.py"))
    : existsSync(resolve(".data/shiju-engine-v07/server.py"));
const runtime = resolve(
  legacy
    ? ".data/shiju-engine"
    : modern
      ? ".data/shiju-engine-v07"
      : ".data/shiju-engine-v05",
);
const venv = resolve(".data/engine-venv");
const python = join(
  venv,
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const files = modern
  ? motionFiles
  : [
      ...(legacy ? [] : ["themes.py"]),
      "director.py",
      "stage.py",
      "music.py",
      "render.py",
      "server.py",
      "requirements.txt",
      "self_check.py",
      "index.html",
      "weekly.json",
      "focus.json",
    ];
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) =>
      !/^(SHIJU_|OPENAI_|DEEPSEEK_|DASHSCOPE_|PYTHONPATH$|PYTHONHOME$)/i.test(
        k,
      ),
  ),
);
env.PYTHONDONTWRITEBYTECODE = "1";
function run(exe, args) {
  const result = spawnSync(exe, args, {
    cwd: runtime,
    stdio: "inherit",
    windowsHide: true,
    env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
if (mode === "--setup") {
  if (!source) throw Error("请在命令末尾给出已核验的 Shiju-Engine 目录。");
  const origin = resolve(source);
  const staged = new Map();
  for (const name of files) {
    const dst = join(runtime, name);
    const bytes = readFileSync(join(origin, name));
    const contents = modern ? localCopy(name, bytes) : bytes;
    staged.set(name, contents);
    if (existsSync(dst) && !readFileSync(dst).equals(contents))
      throw Error("本机已有不同版本的 " + name + "，请先核对版本。");
  }
  mkdirSync(runtime, { recursive: true });
  for (const name of files) {
    const dst = join(runtime, name);
    if (!existsSync(dst)) writeFileSync(dst, staged.get(name), { flag: "wx" });
  }
  if (!existsSync(python)) run("python", ["-m", "venv", venv]);
  const ready =
    spawnSync(
      python,
      [
        "-I",
        "-B",
        "-c",
        "from importlib.metadata import version; from pathlib import Path; assert all('==' in r and version(r.split('==')[0]) == r.split('==')[1] for r in Path('requirements.txt').read_text().splitlines() if r.strip())",
      ],
      { cwd: runtime, env, windowsHide: true },
    ).status === 0;
  if (!ready)
    run(python, [
      "-m",
      "pip",
      "install",
      "--disable-pip-version-check",
      "--only-binary=:all:",
      "--no-cache-dir",
      "-r",
      "requirements.txt",
    ]);
}
if (!existsSync(python) || !files.every((n) => existsSync(join(runtime, n))))
  throw Error('请先运行 npm run engine:setup -- "木苏提供的引擎目录"。');
console.log("本机引擎版本", modern ? "0.7" : legacy ? "0.3" : "0.5");
if (mode === "--setup" || mode === "--check") {
  run(python, ["-X", "utf8", "self_check.py"]);
} else if (!mode) {
  const port = legacy ? "8765" : process.env.WORKBENCH_ENGINE_PORT || "8766";
  console.log("拾句 Motion · http://127.0.0.1:" + port + " · Ctrl+C 停止");
  run(python, [
    "-X",
    "utf8",
    "server.py",
    "--quiet",
    "--host",
    "127.0.0.1",
    "--port",
    port,
  ]);
} else throw Error("仅支持 --setup、--check 或直接启动。");
