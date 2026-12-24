import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { setTimeout as sleep } from "node:timers/promises";
const root = resolve(
  process.argv[2] || "test-results/team-unpack/Shiju-Studio",
);
const exe = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find((x) => existsSync(x));
assert.ok(
  !existsSync(join(root, "data/studio.sqlite")),
  "请使用刚刚解压的测试目录，不能在日常工作区运行。",
);
assert.ok(
  readFileSync(join(root, "启动拾句.cmd"), "utf8").includes("start.cjs"),
);
assert.ok(existsSync(join(root, "wechat-reader", "wx.py")), "缺少随包读取器");
assert.ok(existsSync(join(root, "wechat-reader", "LICENSE")), "缺少读取器许可");
assert.ok(
  readFileSync(join(root, "连接微信.cmd"), "utf8").includes("install.ps1"),
  "缺少微信连接入口",
);
assert.match(readFileSync(join(root, "先读我.txt"), "utf8"), /微信历史读取/);
assert.match(
  readFileSync(join(root, "start.cjs"), "utf8"),
  /SHIJU_WX_READER/,
);
const env = {
  SystemRoot: process.env.SystemRoot,
  Path: join(process.env.SystemRoot, "System32"),
  TEMP: process.env.TEMP,
  TMP: process.env.TMP,
  USERPROFILE: process.env.USERPROFILE,
  LOCALAPPDATA: process.env.LOCALAPPDATA,
};
async function boot(run) {
  const child = spawn(
    join(root, "app/node.exe"),
    ["start.cjs", "--no-browser"],
    { cwd: root, env, windowsHide: true, stdio: ["pipe", "pipe", "inherit"] },
  );
  const end = once(child, "exit");
  const timeout = setTimeout(() => child.kill(), 150000);
  try {
    const lines = createInterface({ input: child.stdout });
    for await (const line of lines) {
      console.log(line);
      const match = line.match(/^工作台已就绪 (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) {
        await run(match[1]);
        return;
      }
    }
    throw Error("便携版未能启动");
  } finally {
    clearTimeout(timeout);
    if (child.exitCode === null) child.stdin.end("\n");
    await end;
  }
}
let old;
await boot(async (url) => {
  const browser = await chromium.launch({
    executablePath: exe,
    headless: true,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 920 },
    });
    await page.goto(url, { waitUntil: "networkidle" });
    const reader = await (await fetch(url + "/api/materials/wechat")).json();
    assert.equal(typeof reader.available, "boolean");
    if (!reader.available)
      assert.match(reader.hint ?? "", /wechat-reader|连接微信/);
    await page
      .getByRole("button", { name: "导入自己的素材", exact: true })
      .first()
      .click({ timeout: 8500 });
    await page
      .getByRole("button", { name: "微信历史读取", exact: true })
      .first()
      .click({ timeout: 8500 });
    await page.getByLabel("微信群名或 wxid").waitFor({ timeout: 8500 });
    await page
      .getByRole("button", { name: "工作台", exact: true })
      .first()
      .click({ timeout: 8500 });
    const click = (name) =>
      page
        .getByRole("button", { name, exact: true })
        .first()
        .click({ timeout: 8500 });
    await page
      .locator("main")
      .getByRole("button", { name: /脚本草稿/ })
      .click({ timeout: 8500 });
    assert.equal(await page.locator("main h1").innerText(), "脚本草稿");
    await click("继续编辑");
    await click("视频中心");
    await page
      .getByRole("radio", { name: "画面文字" })
      .check({ timeout: 8500 });
    await click("预览分镜");
    await page
      .getByText(/个镜头 · 预计/)
      .first()
      .waitFor({ timeout: 12000 });
    await click("生成视频");
    await page.getByLabel("成片预览").waitFor({ timeout: 110000 });
    await page.waitForFunction(
      () => document.querySelector("video")?.readyState >= 1,
      null,
      { timeout: 15000 },
    );
    old = await page
      .locator("video")
      .evaluate((el) => new URL(el.src).pathname);
    const sheet = await (
      await fetch(url + old.replace("video.mp4", "publish.json"))
    ).json();
    assert.equal(sheet.display_mode, "caption");
    assert.equal(sheet.scriptId, "s-t01");
    assert.equal(sheet.version, 1);
    const mp4 = Buffer.from(await (await fetch(url + old)).arrayBuffer());
    assert.ok(mp4.includes(Buffer.from("soun")), "成片缺少音轨标识");
    assert.ok(mp4.includes(Buffer.from("mp4a")), "成片缺少 AAC 音轨");
    console.log("便携包成片含音轨", mp4.length);
    await click("返回改稿");
    await page.getByLabel("分镜 1 旁白").fill("验证换电脑后的独立草稿保存。");
    await click("保存草稿");
    await page.getByText("草稿已保存 · V2").first().waitFor({ timeout: 6000 });
    console.log("完整包渲染与改稿通过", sheet.scriptId, sheet.display_mode);
  } finally {
    await browser.close();
  }
});
await sleep(500);
await boot(async (url) => {
  const res = await fetch(url + old, { headers: { range: "bytes=4-7" } });
  assert.equal(res.status, 206);
  assert.equal(await res.text(), "ftyp");
  const w = await (await fetch(url + "/api/workspace")).json();
  assert.equal(w.script.version, 2);
  const history = await (
    await fetch(url + "/api/video", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "history" }),
    })
  ).json();
  assert.equal(history.length, 1);
  assert.equal(history[0].script.version, 1);
  assert.ok(history[0].sources.some((m) => m.id === "m04"));
  console.log("重启后 V2 草稿与 V1 成片、出处均可回查");
});
