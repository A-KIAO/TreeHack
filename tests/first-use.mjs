import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import next from "next";
import { chromium } from "playwright-core";

// Run after npm run build. No personal workspace, model or video service needed.
const executablePath = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
assert.ok(executablePath, "请设置 CHROME_PATH 指向 Chrome 或 Edge");
const root = join(process.cwd(), "test-results");
mkdirSync(root, { recursive: true });
const temp = mkdtempSync(join(root, "first-use-"));
process.env.WORKBENCH_DB = join(temp, "case.sqlite");
const app = next({ dev: false, dir: process.cwd() });
let browser, server;
try {
  await app.prepare();
  server = createServer(app.getRequestHandler()).listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/*", (route) => {
    const req = route.request();
    const { origin, pathname } = new URL(req.url());
    if (
      origin !== url ||
      req.headers().authorization ||
      (pathname.startsWith("/api/") &&
        !["/api/workspace", "/api/materials", "/api/create"].includes(
          pathname,
        ) &&
        !(
          pathname === "/api/video" &&
          ["history", "status"].includes(req.postDataJSON()?.action)
        ))
    ) {
      errors.push(pathname);
      return route.abort();
    }
    return route.continue();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const demo = button("用示例做视频");
  const upload = button("导入自己的素材");
  const edit = button("继续编辑");
  const home = () => button("工作台").click();
  await page.goto(url, { waitUntil: "networkidle" });
  assert.equal(await demo.count(), 1, "初始示例缺少直接试做视频的入口");
  assert.doesNotMatch(await page.locator("body").innerText(), /Kiao|最近编辑/i);
  for (const [width, height] of [
    [1024, 768],
    [1280, 720],
    [1366, 768],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    for (const action of [demo, upload]) {
      const box = await action.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width);
      assert.ok(
        box.y >= 0 && box.y + box.height <= height,
        "首次使用入口需在首屏可见",
      );
      await action.click({ trial: true });
    }
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    if (process.env.PREVIEW_DIR)
      await page.screenshot({
        path: join(process.env.PREVIEW_DIR, width + ".png"),
      });
  }
  await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url() === url + "/api/video" &&
        res.request().postDataJSON()?.action === "status" &&
        res.ok(),
    ),
    demo.click(),
  ]);
  await button("预览分镜").waitFor();
  assert.ok(await button("生成视频").isEnabled());
  assert.deepEqual(errors, [], "首次打开示例不得自动渲染或请求模型");
  await home();
  await button("使用说明").click();
  const help = await page.getByRole("dialog").innerText();
  assert.match(help, /启动拾句/);
  assert.match(help, /预览分镜.*生成视频/s);
  assert.match(help, /作品库/);
  await page.keyboard.press("Escape");
  await edit.click();
  const text = "我保存过的第一幕内容";
  await page.getByLabel("分镜 1 旁白").fill(text);
  await button("保存草稿").first().click();
  await page.getByText("草稿已保存 · V2").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await demo.count(), 0, "改过的草稿不能再被当作内置示例");
  await edit.click();
  assert.equal(await page.getByLabel("分镜 1 旁白").inputValue(), text);
  await home();
  await upload.click();
  await button("双文件导入").click();
  for (const name of ["messages.json", "assets.json"])
    await page
      .locator('[name="' + name + '"]')
      .setInputFiles(join("mocks", "import", name));
  await button("确认无误，本机导入").click();
  const card = page
    .locator("main article")
    .filter({ hasText: "复盘时保留两个版本" });
  await card.getByText("选题创作").click();
  await button("离线试作").click();
  await button("套用五幕模板").click();
  await page.getByRole("checkbox", { name: /已核对/ }).check();
  await button("采纳并保存").click();
  const quote = "做复盘时，我会保留修改前后的两个版本。";
  await page.getByLabel("分镜 3 旁白").waitFor();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await demo.count(), 0, "导入稿 V1 不能冒充内置示例");
  await edit.click();
  assert.equal(await page.getByLabel("分镜 3 旁白").inputValue(), quote);
  assert.deepEqual(errors, []);
  console.log(
    "首次使用通过 · 示例、帮助、四种电脑窗口、改稿恢复、双文件离线起稿与原话回查",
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
