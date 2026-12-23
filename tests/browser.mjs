import next from "next";
import { createServer } from "node:http";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const exe = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
if (!exe) throw new Error("请设置 CHROME_PATH 指向 Chrome 或 Edge");
const testRoot = join(process.cwd(), "test-results");
mkdirSync(testRoot, { recursive: true });
const temp = mkdtempSync(join(testRoot, "fde-browser-"));
process.env.WORKBENCH_DB = join(temp, "case.sqlite");
const app = next({ dev: false, dir: process.cwd() });
let server, browser;
try {
  await app.prepare();
  server = createServer(app.getRequestHandler());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({
    executablePath: exe,
    headless: true,
    downloadsPath: temp,
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const snap = async (name) => {
    if (process.env.PREVIEW_DIR)
      await page.screenshot({
        path: join(process.env.PREVIEW_DIR, name + ".png"),
        fullPage: true,
      });
  };
  const checkWidth = async () =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "页面横向溢出",
    );
  await page.goto(url, { waitUntil: "networkidle" });
  await snap("desktop");
  await checkWidth();
  await button("接口样例").click();
  for (const key of ["messages", "assets", "topics", "script", "result"]) {
    const [sample] = await Promise.all([
      page.waitForEvent("download"),
      page
        .getByRole("dialog")
        .getByRole("button", { name: new RegExp(key + "[.]json") })
        .click(),
    ]);
    assert.equal(sample.suggestedFilename(), key + ".json");
    assert.deepEqual(
      JSON.parse(readFileSync(await sample.path(), "utf8")),
      JSON.parse(readFileSync(join("mocks", key + ".json"), "utf8")),
    );
  }
  await page.keyboard.press("Escape");
  await button("继续编辑").click();
  await button("查看原话").click();
  await page
    .getByRole("dialog")
    .getByText("先把上周的工作记录找出来。", { exact: true })
    .first()
    .waitFor();
  await page.keyboard.press("Escape");
  const first = page.getByLabel("分镜 1 旁白");
  await first.fill("一次真实的脚本保存测试。");
  await button("保存草稿").click();
  await page.getByText("草稿已保存", { exact: false }).first().waitFor();
  await page.reload({ waitUntil: "networkidle" });
  if (await button("继续编辑").isVisible()) await button("继续编辑").click();
  assert.equal(await first.inputValue(), "一次真实的脚本保存测试。");
  await snap("editor");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button("导出脚本").click(),
  ]);
  const saved = JSON.parse(readFileSync(await file.path(), "utf8"));
  assert.equal(saved.version, 2);
  assert.equal(saved.scenes[0].narration, "一次真实的脚本保存测试。");
  await button("工作台").click();
  await button("新建创作").click();
  await page
    .getByText("用一条语音，让 AI 写出你的语气", { exact: true })
    .first()
    .click();
  await page.getByLabel("分镜 2 旁白").waitFor();
  assert.match(await page.getByLabel("分镜 2 旁白").inputValue(), /机器味/);
  await button("视频中心").click();
  await page.getByText("等待渲染", { exact: true }).first().waitFor();
  await button("内容资产").click();
  await page.getByText("文案风格", { exact: true }).first().waitFor();
  await button("社群接入").click();
  await page.getByText("学员甲", { exact: true }).first().waitFor();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox").first();
  await search.fill("散会");
  await page
    .getByRole("dialog")
    .getByText(/散会前两分钟/)
    .first()
    .waitFor();
  await page.keyboard.press("Escape");
  await button("工作台").click();
  await page.setViewportSize({ width: 390, height: 844 });
  await snap("mobile");
  await checkWidth();
  await button("继续编辑").click();
  await checkWidth();
  await button("打开导航").click();
  await button("智能选题").click();
  await checkWidth();
  await snap("topics-mobile");
  await page.setViewportSize({ width: 320, height: 700 });
  await checkWidth();
  const invalid = await page.request.post(url + "/api/workspace", {
    data: { action: "broken" },
  });
  assert.equal(invalid.status(), 400);
  assert.deepEqual(errors, []);
  console.log(
    "通过：桌面与手机导航、引用、草稿持久化、脚本导出、选题切换、搜索及非法请求",
  );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
  await app.close();
  rmSync(temp, { recursive: true, force: true });
}
