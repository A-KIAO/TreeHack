import { chromium } from "playwright-core";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const file = resolve("dist/preview/index.html");
assert.ok(existsSync(file), "请先生成独立预览");
const html = readFileSync(file, "utf8");
assert.doesNotMatch(
  html,
  /\/api\/rewrite|\/api\/video|\/api\/create|AI写得越漂亮|api\.deepseek\.com|dashscope\.aliyuncs\.com|API Key/,
);
assert.doesNotMatch(
  html,
  /\/api\/workspace|\.sqlite|https:\/\/[^/]*feishu\.cn|127\.0\.0\.1:3000|TreeHack|Kiao|已归档|[A-Z]:[\\/]Users[\\/]/i,
);
const exe = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
if (!exe) throw Error("请设置 CHROME_PATH");
mkdirSync("test-results/previews", { recursive: true });
const browser = await chromium.launch({
  executablePath: exe,
  headless: true,
  downloadsPath: resolve("test-results"),
});
try {
  const network = [],
    errors = [];
  async function page(width) {
    const p = await browser.newPage({ viewport: { width, height: 920 } });
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => errors.push(e.message));
    await p.route("**/*", (r) => {
      if (/^https?:/.test(r.request().url())) {
        network.push(r.request().url());
        return r.abort();
      }
      return r.continue();
    });
    await p.goto(pathToFileURL(file).href);
    await p.getByText("模拟数据", { exact: true }).first().waitFor();
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    );
    return p;
  }
  const btn = (p, name) => p.getByRole("button", { name, exact: true }).first();
  const a = await page(1440);
  await a.screenshot({
    path: "test-results/previews/preview-desktop.png",
    fullPage: true,
  });
  await btn(a, "继续编辑").click();
  await btn(a, "查看原话").click();
  await a
    .getByRole("dialog")
    .getByText("先把上周的工作记录找出来。", { exact: true })
    .first()
    .waitFor();
  await a.keyboard.press("Escape");
  await a.getByLabel("分镜 1 旁白").fill("预览独立稿");
  await btn(a, "保存草稿").click();
  await a.getByText("草稿已保存", { exact: false }).first().waitFor();
  await a.reload();
  await a
    .locator("main")
    .getByRole("button", { name: /脚本草稿/ })
    .click();
  assert.equal(await a.locator("main h1").innerText(), "脚本草稿");
  await a.getByText("草稿 V2", { exact: true }).waitFor();
  await btn(a, "继续编辑").click();
  assert.equal(await a.getByLabel("分镜 1 旁白").inputValue(), "预览独立稿");
  const [fileOut] = await Promise.all([
    a.waitForEvent("download"),
    btn(a, "导出脚本").click(),
  ]);
  assert.equal(
    JSON.parse(readFileSync(await fileOut.path(), "utf8")).version,
    2,
  );
  const b = await page(375);
  await b.screenshot({
    path: "test-results/previews/preview-mobile.png",
    fullPage: true,
  });
  await btn(b, "继续编辑").click();
  assert.notEqual(await b.getByLabel("分镜 1 旁白").inputValue(), "预览独立稿");
  await btn(b, "打开导航").click();
  await btn(b, "智能选题").click();
  await b
    .getByText("用一条语音，让 AI 写出你的语气", { exact: true })
    .first()
    .click();
  assert.match(await b.getByLabel("分镜 2 旁白").inputValue(), /机器味/);
  await btn(b, "打开导航").click();
  await btn(b, "脚本草稿").click();
  assert.equal(
    await b
      .getByRole("list", { name: "已保存的脚本" })
      .getByRole("listitem")
      .count(),
    2,
  );
  assert.ok(
    await b.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  await b.getByRole("searchbox", { name: "搜索草稿" }).fill("没有匹配的标题");
  assert.equal(await b.getByRole("button", { name: "继续编辑" }).count(), 0);
  await btn(b, "清空搜索").click();
  assert.equal(await b.getByRole("button", { name: "继续编辑" }).count(), 2);
  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  console.log(
    "预览通过 · 桌面和手机、原话、改稿恢复、导出与隔离，未请求外部地址",
  );
} finally {
  await browser.close();
}
