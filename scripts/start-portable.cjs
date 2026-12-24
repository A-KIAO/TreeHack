const { spawn } = require("node:child_process");
const { createServer } = require("node:net");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const { join } = require("node:path");
const { mkdirSync, accessSync, constants, existsSync } = require("node:fs");
const host = "127.0.0.1";
const isWin = process.platform === "win32";
const nodeExe = isWin ? "app/node.exe" : "app/node";
const pythonExe = isWin ? "python/python.exe" : "python/bin/python3.14";
const children = [];
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) =>
      !/^(NODE_|NEXT_|__NEXT|WORKBENCH_|SHIJU_|PYTHON|OPENAI_|DASHSCOPE_|DEEPSEEK_)/i.test(
        k,
      ),
  ),
);
const data = join(__dirname, "data");
Object.assign(env, {
  NEXT_TELEMETRY_DISABLED: "1",
  PYTHONDONTWRITEBYTECODE: "1",
  PYTHONUTF8: "1",
  HOSTNAME: host,
  WORKBENCH_DB: join(data, "studio.sqlite"),
});
// 体验包把原样的 wechat-reader 放在根目录。安装/授权后仍从 ~/.wxdb 读取它的档案。
if (existsSync(join(__dirname, "wechat-reader", "wx.py"))) {
  env.SHIJU_WX_READER = join(__dirname, "wechat-reader");
}
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (child.exitCode === null) child.kill();
  process.stdin.pause();
  process.exitCode = code;
}
for (const sig of ["SIGINT", "SIGTERM", "SIGBREAK"])
  process.on(sig, () => stop(0));
async function freePort() {
  const server = createServer();
  server.listen(0, host);
  await once(server, "listening");
  const port = server.address().port;
  server.close();
  await once(server, "close");
  return String(port);
}
function start(file, args, folder, label) {
  const child = spawn(join(__dirname, file), args, {
    cwd: join(__dirname, folder),
    env,
    windowsHide: true,
    stdio: ["ignore", "inherit", "inherit"],
  });
  children.push(child);
  child.on("error", () => {
    console.error(label + "启动失败，请确认已完整解压。");
    stop(1);
  });
  child.on("exit", () => {
    if (!stopping) {
      console.error(label + "已退出，请核对上方提示并重新启动。");
      stop(1);
    }
  });
}
async function waitFor(url, check) {
  for (let n = 0; n < 80 && !stopping; n++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok && check(await res.json())) return;
    } catch {}
    await sleep(350);
  }
  throw Error("本地服务没有就绪，请确认目录可写且已完整解压。");
}
async function main() {
  mkdirSync(data, { recursive: true });
  accessSync(data, constants.W_OK);
  const { version } = require("./app/package.json");
  console.log(`拾句 Studio · v${version} 电脑体验版  /  正在启动本地服务…`);
  env.WORKBENCH_ENGINE_PORT = await freePort();
  start(
    pythonExe,
    [
      "-X",
      "utf8",
      "server.py",
      "--quiet",
      "--host",
      host,
      "--port",
      env.WORKBENCH_ENGINE_PORT,
    ],
    "engine",
    "视频服务",
  );
  await waitFor(
    "http://" + host + ":" + env.WORKBENCH_ENGINE_PORT + "/api/health",
    (h) =>
      h.service === "shiju-motion" &&
      h.version === "0.7" &&
      h.shared === false &&
      h.auth_required === false &&
      h.ok === true,
  );
  env.PORT = await freePort();
  start(nodeExe, ["server.js"], "app", "工作台");
  const url = "http://" + host + ":" + env.PORT;
  await waitFor(url + "/api/workspace", (w) => w.script?.version > 0);
  console.log("工作台已就绪 " + url);
  console.log("请保留本窗口。如未自动打开，请复制上方工作台网址到浏览器。");
  console.log(
    "等视频生成完成后，在这里按回车退出。重新启动请再次双击" +
      (isWin ? "启动拾句.cmd" : "启动拾句.command") +
      "。",
  );
  if (!process.argv.includes("--no-browser")) {
    const browser = isWin
      ? spawn(
          join(env.SystemRoot || "C:\\Windows", "System32", "rundll32.exe"),
          ["url.dll,FileProtocolHandler", url],
          { windowsHide: true, stdio: "ignore", detached: true },
        )
      : spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], {
          stdio: "ignore",
          detached: true,
        });
    browser.on("error", () => console.log("请手动打开工作台网址。"));
    browser.unref();
  }
  process.stdin.once("data", () => stop(0));
}
main().catch((e) => {
  if (!stopping) console.error(e.message);
  stop(1);
});
