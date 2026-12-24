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
  const snap = async (name, fullPage = true) => {
    if (process.env.PREVIEW_DIR)
      await page.screenshot({
        path: join(process.env.PREVIEW_DIR, name + ".png"),
        fullPage,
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
  assert.equal(await button("作品库").count(), 1);
  await button("作品库").click();
  await page.getByText("还没有保存的成片").waitFor();
  await snap("works-empty");
  await button("发布中心").click();
  await page.getByText("先生成一条成片").waitFor();
  await button("工作台").click();
  const draftCard = page
    .locator("main")
    .getByRole("button", { name: /脚本草稿/ });
  const draftRows = page
    .getByRole("list", { name: "已保存的脚本" })
    .getByRole("listitem");
  await draftCard.click();
  assert.equal(await page.locator("main h1").innerText(), "脚本草稿");
  assert.equal(await page.getByRole("button", { name: "AI 选题" }).count(), 0);
  assert.equal(await draftRows.count(), 1);
  await draftRows.first().getByText("草稿 V1", { exact: true }).waitFor();
  await button("新建创作").click();
  assert.equal(await page.locator("main h1").innerText(), "智能选题");
  await button("工作台").click();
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
  await button("定位原话 #m04").click();
  const highlighted = page.getByRole("dialog").locator('[aria-current="true"]');
  assert.match(await highlighted.innerText(), /先把上周的工作记录找出来/);
  await highlighted.getByRole("button", { name: "回复 #m02" }).click();
  assert.match(await highlighted.innerText(), /我收藏了好多/);
  await page.keyboard.press("Escape");
  const first = page.getByLabel("分镜 1 旁白");
  const ending = page.getByLabel("分镜 5 旁白");
  const manualEnding = "动手前请核对本周的工作记录，别少了这一步。";
  await first.fill("一次真实的脚本保存测试。");
  await ending.fill(manualEnding);
  await button("保存草稿").click();
  await page.getByText("草稿已保存", { exact: false }).first().waitFor();
  await page.reload({ waitUntil: "networkidle" });
  await draftCard.click();
  await draftRows.first().getByText("草稿 V2", { exact: true }).waitFor();
  await button("继续编辑").click();
  assert.equal(await first.inputValue(), "一次真实的脚本保存测试。");
  await snap("editor");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    button("导出脚本").click(),
  ]);
  const saved = JSON.parse(readFileSync(await file.path(), "utf8"));
  assert.equal(saved.version, 2);
  assert.equal(saved.scenes[4].narration, manualEnding);
  assert.equal(saved.scenes[0].narration, "一次真实的脚本保存测试。");
  let requests = 0;
  const fakeKey = "TEST-browser-secret-avoid-network";
  await page.route("**/api/rewrite", async (route) => {
    requests++;
    const req = route.request();
    assert.equal(req.headers().authorization, "Bearer " + fakeKey);
    assert.ok(!req.postData().includes(fakeKey));
    assert.equal(req.postDataJSON().provider, "deepseek");
    assert.equal(req.postDataJSON().scope, 1);
    const script = structuredClone(saved);
    script.scenes[0].caption = "试用改稿建议";
    if (requests === 1) script.scenes[4].narration = "越界修改结尾";
    await route.fulfill({
      json: { script, model: "deepseek-flash", tokens: 120, elapsedMs: 350 },
    });
  });
  await button("AI 改稿").click();
  const scope = page.getByRole("combobox", { name: "改稿范围" });
  assert.equal(await scope.count(), 1);
  assert.equal(await scope.inputValue(), "1");
  assert.ok(await scope.locator('option[value="3"]').isDisabled());
  const preview = page.locator("dialog .ai-payload");
  assert.equal(await preview.locator("section").count(), 1);
  assert.ok(!(await preview.textContent()).includes(manualEnding));
  const consent = page.getByRole("checkbox", { name: /同意/ });
  await consent.check();
  await scope.selectOption("all");
  assert.equal(await consent.isChecked(), false);
  assert.ok((await preview.textContent()).includes(manualEnding));
  assert.ok(!(await preview.textContent()).includes(saved.scenes[2].caption));
  await page.keyboard.press("Escape");
  await button("AI 改稿").click();
  assert.equal(await scope.inputValue(), "1");
  await scope.selectOption("5");
  assert.ok((await preview.textContent()).includes(manualEnding));
  assert.equal(await preview.locator("section").count(), 1);
  await scope.selectOption("1");
  const keyInput = page.getByLabel("API Key", { exact: true });
  await keyInput.fill(fakeKey);
  const provider = page.getByLabel("选择模型", { exact: true });
  assert.equal(await provider.inputValue(), "deepseek");
  await provider.selectOption("qwen");
  assert.equal(await keyInput.inputValue(), "");
  await provider.selectOption("deepseek");
  await keyInput.fill(fakeKey);
  assert.equal(requests, 0);
  assert.ok(await button("生成建议").isDisabled());
  await page.getByRole("checkbox", { name: /同意/ }).check();
  await snap("ai");
  await button("生成建议").click();
  await page
    .getByRole("alert")
    .filter({ hasText: /范围|越界/ })
    .waitFor();
  assert.equal(await ending.inputValue(), manualEnding);
  assert.equal(await keyInput.inputValue(), fakeKey);
  assert.equal(
    await page.evaluate(() =>
      sessionStorage.getItem("shiju:model-key:deepseek"),
    ),
    fakeKey,
  );
  await keyInput.fill(fakeKey);
  await consent.check();
  await button("生成建议").click();
  await button("采纳到草稿").waitFor();
  assert.equal(requests, 2);
  assert.equal(
    await page.getByLabel("分镜 1 画面文字").inputValue(),
    saved.scenes[0].caption,
  );
  await snap("review");
  await button("保留原稿").click();
  const readScript = async () =>
    (await (await page.request.get(url + "/api/workspace")).json()).script;
  assert.deepEqual(await readScript(), saved);
  assert.equal(await ending.inputValue(), manualEnding);
  assert.ok(await button("保存草稿").isDisabled());
  await button("AI 改稿").click();
  assert.equal(await keyInput.inputValue(), fakeKey);
  await keyInput.fill(fakeKey);
  await consent.check();
  await button("生成建议").click();
  await button("采纳到草稿").waitFor();
  assert.equal(
    await page.evaluate(() => localStorage.getItem("shiju:model-key:deepseek")),
    null,
  );
  assert.equal(
    await page.evaluate(() =>
      sessionStorage.getItem("shiju:model-key:deepseek"),
    ),
    fakeKey,
  );
  await button("采纳到草稿").click();
  assert.deepEqual(await readScript(), saved);
  assert.equal(await ending.inputValue(), manualEnding);
  assert.equal(
    await page.getByLabel("分镜 1 画面文字").inputValue(),
    "试用改稿建议",
  );
  await button("保存草稿").click();
  await page.getByText("草稿已保存", { exact: false }).first().waitFor();
  const updated = structuredClone(saved);
  updated.scenes[0].caption = "试用改稿建议";
  updated.version++;
  assert.deepEqual(await readScript(), updated);
  console.log(
    "单幕改稿通过 · 拦截越界、放弃不变、采纳后手动保存，结尾和全部出处不变",
  );
  await button("视频中心").click();
  await button("预览分镜").waitFor();
  if (process.env.SHIJU_E2E === "1") {
    await button("预览分镜").click();
    await page
      .getByText(/个镜头 · 预计/)
      .first()
      .waitFor({ timeout: 12000 });
    await button("生成视频").click();
    await page.locator("video").waitFor({ timeout: 160000 });
    await page.waitForFunction(
      () => document.querySelector("video")?.readyState >= 1,
      null,
      { timeout: 12000 },
    );
    assert.ok(
      await page
        .locator("video")
        .evaluate(
          (v) =>
            v.duration > 0 && v.videoWidth === 720 && v.videoHeight === 1280,
        ),
    );
    const player = page.locator("video");
    const videoPath = await player.evaluate((v) => v.src);
    const part = await page.request.get(videoPath, {
      headers: { Range: "bytes=0-100" },
    });
    assert.equal(part.status(), 206);
    assert.equal((await part.body()).length, 101);
    await player.evaluate(async (v) => {
      v.muted = true;
      await v.play();
    });
    await page.waitForFunction(
      () => document.querySelector("video")?.currentTime > 0.3,
    );
    await player.evaluate((v) => {
      v.pause();
      v.currentTime = v.duration / 2;
    });
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return (
        v &&
        !v.seeking &&
        v.readyState >= 2 &&
        Math.abs(v.currentTime - v.duration / 2) < 0.3
      );
    });
    await snap("rendered");
    await page.setViewportSize({ width: 390, height: 844 });
    await checkWidth();
    await snap("video-mobile");
    await page.setViewportSize({ width: 1440, height: 960 });
    for (const label of ["视频", "封面", "发布单"]) {
      const [out] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("link", { name: "下载" + label, exact: true }).click(),
      ]);
      const bytes = readFileSync(await out.path());
      assert.ok(bytes.length > 100);
      if (label === "视频")
        assert.equal(bytes.subarray(4, 8).toString(), "ftyp");
      if (label === "封面")
        assert.equal(bytes.subarray(1, 4).toString(), "PNG");
      if (label === "发布单") {
        const sheet = JSON.parse(bytes.toString());
        assert.equal(sheet.version, 3);
        assert.deepEqual(
          sheet.scene_sources,
          saved.scenes.map((s) => ({ sceneId: s.id, messageIds: s.sourceIds })),
        );
      }
    }
    await button("准备发布").click();
    await page.getByLabel("发布标题").waitFor();
    assert.equal(
      await page.getByLabel("选择成片").inputValue(),
      videoPath.split("/").at(-2),
    );
    await button("视频中心").click();
    await button("返回改稿").click();
    await first.fill("新版本不能下载旧视频。");
    await button("保存草稿").click();
    await page.getByText("草稿已保存 · V4").waitFor();
    assert.equal((await page.request.head(videoPath)).status(), 200);
    await button("视频中心").click();
    await button("作品记录").click();
    await page.getByText("脚本 V3", { exact: true }).first().waitFor();
    await button("查看作品").click();
    await page.getByLabel("历史成片预览").waitFor();
    await page.getByText("原稿与出处", { exact: true }).waitFor();
    await snap("history");
    await page.setViewportSize({ width: 390, height: 844 });
    await checkWidth();
    await page.setViewportSize({ width: 1440, height: 960 });
    await button("返回当前稿").click();

    console.log(
      "本机渲染通过 · 生成、播放、拖动、下载三份文件、来源、改稿后回查旧作",
    );
  }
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
  await search.fill("回放");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /明天的直播会有回放吗/ }).click();
  assert.match(
    await dialog.locator('[aria-current="true"]').innerText(),
    /学员乙/,
  );
  await dialog.getByText("仅作上下文", { exact: true }).waitFor();
  await snap("context", false);
  await dialog.getByRole("button", { name: "返回结果" }).click();
  assert.equal(await search.inputValue(), "回放");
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
  await draftCard.click();
  assert.equal(await draftRows.count(), 2);
  assert.match(await draftRows.first().innerText(), /语音/);
  await page.getByRole("searchbox", { name: "搜索草稿" }).fill("周报");
  assert.equal(await draftRows.count(), 1);
  await button("查看原话").click();
  await page
    .getByRole("dialog")
    .getByText("先把上周的工作记录找出来。", { exact: true })
    .first()
    .waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("searchbox", { name: "搜索草稿" }).fill("");
  await snap("drafts-mobile");
  await checkWidth();
  await page.setViewportSize({ width: 1440, height: 960 });
  await snap("drafts");
  await page.setViewportSize({ width: 390, height: 844 });
  await button("继续编辑").click();
  assert.match(await page.getByLabel("分镜 2 旁白").inputValue(), /机器味/);
  await checkWidth();
  await button("AI 改稿").click();
  await checkWidth();
  assert.equal(await keyInput.inputValue(), fakeKey);
  await snap("ai-mobile");
  await keyInput.fill(fakeKey);
  await page.keyboard.press("Escape");
  await button("AI 改稿").click();
  assert.equal(await keyInput.inputValue(), fakeKey);
  await page
    .getByRole("button", { name: "清除本页记住的密钥", exact: true })
    .click();
  assert.equal(await keyInput.inputValue(), "");
  assert.equal(
    await page.evaluate(() =>
      sessionStorage.getItem("shiju:model-key:deepseek"),
    ),
    null,
  );
  assert.equal(requests, 3);
  await page.keyboard.press("Escape");
  await button("打开导航").click();
  await button("智能选题").click();
  await checkWidth();
  await snap("topics-mobile");
  await page.setViewportSize({ width: 320, height: 700 });
  await checkWidth();
  await button("创作案例").click();
  await page
    .getByText("AI写得越漂亮，你就越会思考吗？", { exact: true })
    .first()
    .waitFor();
  await checkWidth();
  await snap("creation-mobile");
  await page.setViewportSize({ width: 1440, height: 960 });
  await snap("creation-cases");
  await button("查看原版分镜").click();
  await page.getByRole("dialog", { name: "审核五幕脚本" }).waitFor();
  assert.ok(
    await page.getByRole("dialog").evaluate((d) => d.scrollTop < 5),
    "审核应从第一幕开始",
  );
  assert.equal(await button("采纳并保存").isEnabled(), false);
  await page.getByRole("checkbox", { name: /已核对/ }).check();
  await button("采纳并保存").click();
  await first.waitFor();
  assert.equal(
    await page.getByLabel("分镜 3 画面文字").inputValue(),
    await page.getByLabel("分镜 3 旁白").inputValue(),
  );
  assert.equal(await page.getByLabel("分镜 3 旁白").isEditable(), false);
  if (process.env.SHIJU_CASE === "1") {
    const data = await (await page.request.get(url + "/api/workspace")).json();
    assert.equal(data.creation.approvedVersion, 1);
    const dest = process.env.CASE_OUTPUT;
    if (dest) mkdirSync(dest, { recursive: true });
    await button("视频中心").click();
    await button("预览分镜").click();
    await page
      .getByText(/14 个镜头/)
      .first()
      .waitFor({ timeout: 12000 });
    const started = Date.now();
    await button("生成视频").click();
    await page.locator("video").waitFor({ timeout: 180000 });
    const elapsed = Date.now() - started;
    await page.waitForFunction(
      () => document.querySelector("video")?.readyState >= 1,
      null,
      { timeout: 12000 },
    );
    const media = await page.locator("video").evaluate(async (v) => {
      v.muted = true;
      await v.play();
      return {
        seconds: v.duration,
        width: v.videoWidth,
        height: v.videoHeight,
      };
    });
    assert.ok(Math.abs(media.seconds - 58.133) < 0.1);
    assert.equal(media.width, 720);
    assert.equal(media.height, 1280);
    await page.waitForFunction(
      () => document.querySelector("video")?.currentTime > 0.4,
    );
    await page.locator("video").evaluate((v) => {
      v.pause();
      v.currentTime = 18;
    });
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return (
        v &&
        !v.seeking &&
        v.readyState >= 2 &&
        Math.abs(v.currentTime - 18) < 0.3
      );
    });
    await snap("course-video");
    for (const [label, name] of [
      ["视频", "video.mp4"],
      ["封面", "cover.png"],
      ["发布单", "publish.json"],
    ]) {
      const [out] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("link", { name: "下载" + label, exact: true }).click(),
      ]);
      const file = readFileSync(await out.path());
      assert.ok(file.length > 100);
      if (label === "发布单") {
        const sheet = JSON.parse(file.toString());
        assert.equal(sheet.version, 1);
        assert.equal(sheet.state, "待审核（仅内测）");
        assert.equal(sheet.script_id, data.script.id);
        assert.equal(sheet.scriptId, data.script.id);
        assert.deepEqual(
          sheet.sources.map((s) => s.source_id),
          ["M01"],
        );
        assert.equal(sheet.cover_text, "文字≠思考");
        assert.equal(sheet.storyboard.length, 5);
        assert.equal(sheet.storyboard[2].type, "QUOTE");
        assert.equal(
          sheet.storyboard[2].caption,
          data.script.scenes[2].narration,
        );
        assert.equal(sheet.storyboard[2].source_ids[0], "M01");
      }
      if (dest) await out.saveAs(join(dest, name));
    }
    const status = await (
      await page.request.post(url + "/api/video", {
        data: { action: "status", id: data.script.id, version: 1 },
      })
    ).json();
    console.log("课程案例实测", {
      ...media,
      renderSeconds: status.renderSeconds,
      elapsed,
    });
    if (dest) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(
        join(dest, "verification.json"),
        JSON.stringify(
          {
            ...media,
            renderSeconds: status.renderSeconds,
            elapsedMs: elapsed,
            source: "金穗流光 V1.1 课程案例 V01 · 仅本机测试",
            review: "隔离测试模拟点击，非人工签发",
            sceneCount: 5,
            shots: 14,
            modelCall: false,
          },
          null,
          2,
        ),
      );
      writeFileSync(
        join(dest, "script.json"),
        JSON.stringify(data.script, null, 2),
      );
    }
    await button("返回改稿").click();
  }
  await page.reload({ waitUntil: "networkidle" });
  await button("脚本草稿").click();
  assert.equal(await draftRows.count(), 1);
  assert.match(await draftRows.first().innerText(), /AI写得越漂亮/);
  await button("切回模拟问答").click();
  await draftRows.first().getByText(/语音/).first().waitFor();
  assert.equal(await draftRows.count(), 2);
  await button("切到课程草稿").click();
  await draftRows
    .first()
    .getByText(/AI写得越漂亮/)
    .first()
    .waitFor();
  await button("继续编辑").click();
  await button("查看原话").click();
  await page
    .getByRole("dialog")
    .getByText(/PDF 第 55 页/)
    .first()
    .waitFor();
  await page.keyboard.press("Escape");
  await first.fill("新的测试开场，审核状态会重置。");
  await button("保存草稿").click();
  await button("审核当前版本").waitFor();
  await button("视频中心").click();
  assert.equal(await button("生成视频").isEnabled(), false);
  await button("返回改稿").click();
  await button("审核当前版本").click();
  await button("确认审核通过").click();
  await page
    .getByText(/已审核 · V2/)
    .first()
    .waitFor();
  await button("智能选题").click();
  await button("切回模拟问答").click();
  await page.getByLabel("分镜 2 旁白").waitFor();
  assert.match(await page.getByLabel("分镜 2 旁白").inputValue(), /机器味/);
  await button("智能选题").click();
  await snap("creation");
  await button("AI 选题").click();
  await keyInput.fill(fakeKey);
  await provider.selectOption("qwen");
  assert.equal(await keyInput.inputValue(), "");
  assert.ok(await button("生成选题").isDisabled());
  await page.keyboard.press("Escape");
  await button("离线试作").click();
  await page.getByRole("radio", { name: /标题 B/ }).check();
  await button("套用五幕模板").click();
  await page.getByRole("checkbox", { name: /已核对/ }).check();
  await button("采纳并保存").click();
  await first.waitFor();
  assert.equal(await first.inputValue(), "把周报写作拆成一次小练习");
  await snap("creation-editor");
  await button("智能选题").click();
  const phases = [];
  const material = JSON.parse(
    readFileSync("src/modules/creation/examples.json", "utf8"),
  )[1];
  await page.route("**/api/create", async (route) => {
    const body = route.request().postDataJSON();
    if (!["ideas", "plan"].includes(body.action)) return route.continue();
    assert.equal(route.request().headers().authorization, "Bearer " + fakeKey);
    assert.equal(body.consent, true);
    assert.ok(!JSON.stringify(body).includes(fakeKey));
    phases.push([body.action, body.provider, body.assetId, body.pick]);
    await route.fulfill({
      json: {
        ...(body.action === "ideas"
          ? { ideas: [material.idea] }
          : { plan: material.plan }),
        model: body.provider,
        tokens: 222,
        elapsedMs: 180,
      },
    });
  });
  await button("创作案例").click();
  await page.getByLabel("候选选题").selectOption("1");
  await button("查看原版分镜").click();
  await page.getByRole("checkbox", { name: /已核对/ }).check();
  await button("采纳并保存").click();
  await first.waitFor();
  await button("智能选题").click();
  await page.getByLabel("创作素材").selectOption("pdf-M02");
  await button("AI 选题").click();
  await keyInput.fill(fakeKey);
  await page.getByRole("checkbox", { name: /同意/ }).check();
  await button("生成选题").click();
  await page.getByRole("radio", { name: "标题 B" }).check();
  await button("AI 起稿").click();
  assert.equal(await keyInput.inputValue(), fakeKey);
  assert.ok(await button("生成脚本").isDisabled());
  await provider.selectOption("qwen");
  await keyInput.fill(fakeKey);
  await page.getByRole("checkbox", { name: /同意/ }).check();
  await button("生成脚本").click();
  await button("采纳并保存").waitFor();
  assert.deepEqual(phases, [
    ["ideas", "deepseek", "pdf-M02", undefined],
    ["plan", "qwen", "pdf-M02", 1],
  ]);
  await page.getByRole("checkbox", { name: /已核对/ }).check();
  await button("采纳并保存").click();
  await first.waitFor();
  assert.equal(
    await page.getByLabel("分镜 3 旁白").inputValue(),
    material.quote,
  );
  assert.ok(!readFileSync(process.env.WORKBENCH_DB).includes(fakeKey));
  assert.equal(
    await page.evaluate(() => sessionStorage.getItem("shiju:model-key:qwen")),
    fakeKey,
  );
  console.log(
    "创作模型流程通过 · 模拟 DeepSeek 选题、千问起稿、两次授权与原话回填",
  );
  console.log("创作通过 · 双标题、离线起稿、案例入库、版本复审与来源切换");
  await page.unroute("**/api/create");
  const materials = url + "/api/materials";
  const sourceFiles = ["messages", "assets"];
  const readPair = () =>
    Object.fromEntries(
      sourceFiles.map((k) => [
        k,
        JSON.parse(readFileSync("mocks/import/" + k + ".json", "utf8")),
      ]),
    );
  const batches = [readPair(), readPair()];
  batches[1].assets.items[1].answers[0].text =
    batches[1].messages.items[4].text = "我会把每次修改的理由也写下来。";
  batches[1].assets.items[1].title = "复盘时记录修改理由";
  const listBatches = async () =>
    await (await page.request.get(materials)).json();
  const renderPairs = process.env.SHIJU_IMPORT_E2E === "1";
  const paths = [];
  const imported = [];
  async function renderBatch(i) {
    if (!renderPairs) return;
    await button("视频中心").click();
    await button("生成视频").click();
    const v = page.locator("video");
    await v.waitFor({ timeout: 180000 });
    await page.waitForFunction(
      () => document.querySelector("video")?.readyState >= 1,
    );
    const media = await v.evaluate((el) => ({
      src: el.src,
      duration: el.duration,
      width: el.videoWidth,
      height: el.videoHeight,
    }));
    assert.ok(
      media.duration > 0 && media.width === 720 && media.height === 1280,
    );
    paths.push(media.src);
    console.log("本机实际渲染通过", i + 1, media.duration, "秒");
  }
  async function verifyVideos(start, quotes, screenshot) {
    if (!renderPairs) return;
    await page.reload({ waitUntil: "networkidle" });
    assert.notEqual(paths[start], paths[start + 1]);
    await button("视频中心").click();
    await button("作品记录").click();
    for (const [j, quote] of quotes.entries()) {
      const i = start + j;
      const w = imported[i];
      const matched = page
        .locator(".work-card")
        .filter({ hasText: w.batchId.slice(0, 8) });
      await matched.getByText("查看作品").click();
      await page.getByText("原稿与出处").waitFor();
      assert.equal(await page.locator(".batch-bar").count(), 0);
      const scene = page.locator(".work-scene").nth(2);
      await scene.locator("summary").click();
      assert.equal(await scene.locator("blockquote p").innerText(), quote);
      assert.equal(
        await page.locator("video").evaluate((el) => el.src),
        paths[i],
      );
      const part = await page.request.get(paths[i], {
        headers: { Range: "bytes=0-63" },
      });
      assert.equal(part.status(), 206);
      assert.equal((await part.body()).length, 64);
      if (!j) await snap(screenshot);
      await button("全部作品").click();
    }

    console.log("重载后逐条核对两部成片、视频地址、读取和第三幕原话通过");
  }

  await button("社群接入").click();
  await button("双文件导入").click();
  await page.locator('[name="messages.json"]').waitFor();
  assert.equal(
    (
      await page.request.post(materials, { data: { pair: batches[0] } })
    ).status(),
    400,
  );
  assert.equal(
    (
      await page.request.post(materials, {
        headers: { Origin: "https://example.org" },
        data: { confirmed: true, pair: batches[0] },
      })
    ).status(),
    403,
  );
  assert.equal(
    (
      await page.request.post(materials, {
        data: {
          confirmed: true,
          pair: { messages: batches[1].messages, assets: batches[0].assets },
        },
      })
    ).status(),
    400,
  );
  for (const [i, pair] of batches.entries()) {
    if (i) {
      await button("社群接入").click();
      await button("双文件导入").click();
    }
    for (const k of sourceFiles) {
      await page.locator('[name="' + k + '.json"]').setInputFiles({
        name: k + ".json",
        mimeType: "application/json",
        buffer: Buffer.from("\uFEFF" + JSON.stringify(pair[k])),
      });
    }
    const confirm = button("确认无误，本机导入");
    await confirm.waitFor();
    assert.equal(await confirm.isDisabled(), false);
    assert.equal((await listBatches()).length, i);
    if (!i) {
      await snap("import");
      await page.setViewportSize({ width: 375, height: 812 });
      await checkWidth();
      await snap("import-mobile");
      await page.setViewportSize({ width: 1440, height: 960 });
    }
    await confirm.click();
    const cards = page.locator("main article");
    await cards.nth(2).waitFor();
    assert.equal(await cards.count(), 3);
    await checkWidth();
    const card = cards.nth(1);
    const quote = pair.messages.items[4].text;
    assert.ok((await card.innerText()).includes("讲师分享"));
    await card.getByText("查看原话").click();
    await page.locator("dialog").getByText(quote, { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    if (!i) await snap("materials");
    await card.getByText("选题创作").click();
    assert.equal(await page.getByLabel("创作素材").inputValue(), "a02");
    await button("离线试作").click();
    await button("套用五幕模板").click();
    await page.getByRole("checkbox", { name: /已核对/ }).check();
    await button("采纳并保存").click();
    await first.waitFor();
    assert.equal(await page.getByLabel("分镜 3 旁白").inputValue(), quote);
    const w = await (await page.request.get(url + "/api/workspace")).json();
    assert.equal(w.drafts.length, 1);
    assert.equal(w.batchId, (await listBatches())[0].id);
    imported.push(w);
    console.log("批次", i + 1, "· 旧编号重复，独立起稿和原话核对通过");
    await renderBatch(i);
  }
  assert.notEqual(imported[0].batchId, imported[1].batchId);
  await button("内容资产").click();
  const batchSwitch = page.getByLabel("切换已导入批次");
  await batchSwitch.waitFor();
  assert.equal(await batchSwitch.inputValue(), imported[1].batchId);
  await batchSwitch.selectOption(imported[0].batchId);
  await page
    .locator("main article")
    .filter({ hasText: "复盘时保留两个版本" })
    .waitFor();
  assert.equal(await batchSwitch.inputValue(), imported[0].batchId);
  await button("工作台").click();
  await page.reload({ waitUntil: "networkidle" });
  await verifyVideos(
    0,
    batches.map((b) => b.messages.items[4].text),
    "first-imported-work",
  );
  await button("社群接入").click();
  await button("讨论摘要").click();
  await dialog.getByRole("button", { name: /复盘时记录修改理由/ }).waitFor();
  await snap("digest", false);
  await dialog.getByRole("button", { name: "全部已导入" }).click();
  await dialog.getByRole("button", { name: /复盘时保留两个版本/ }).click();
  assert.match(await highlighted.innerText(), /保留修改前后的两个版本/);
  await dialog
    .getByRole("button", { name: "讲师原话 #m06", exact: true })
    .click();
  assert.match(await highlighted.innerText(), /这样下次能看出/);
  await dialog.getByRole("button", { name: "返回结果" }).click();
  await dialog.getByRole("button", { name: "聊天原话" }).click();
  await dialog.getByRole("searchbox").fill("#m05");
  await dialog.getByLabel("发言人筛选").fill("讲师甲");
  await dialog.getByLabel("消息日期").fill("2026-12-21");
  const oldHit = dialog.getByRole("button", { name: /保留修改前后的两个版本/ });
  await oldHit.waitFor();
  await dialog.getByRole("button", { name: /我会把每次修改的理由/ }).waitFor();
  await snap("cross-batch", false);
  await oldHit.click();
  assert.match(
    await dialog.locator('[aria-current="true"]').innerText(),
    /保留修改前后的两个版本/,
  );
  assert.doesNotMatch(await dialog.innerText(), /我会把每次修改的理由/);
  assert.ok(
    (await dialog.innerText()).includes(imported[0].batchId.slice(0, 8)),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  await checkWidth();
  assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await snap("source-mobile", false);
  await dialog.getByRole("button", { name: "返回结果" }).click();
  await oldHit.waitFor();
  assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await snap("search-mobile", false);
  await dialog.getByLabel("消息日期").fill("2026-12-20");
  await dialog.getByText("当前范围内没有匹配结果").waitFor();
  await dialog.getByRole("button", { name: "重置" }).click();
  await dialog.getByRole("button", { name: "下一页" }).click();
  await dialog.getByRole("button", { name: "上一页" }).waitFor();
  await dialog
    .getByRole("button", { name: /保留修改前后的两个版本/ })
    .waitFor();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 960 });
  assert.equal(
    (await (await page.request.get(url + "/api/workspace")).json()).batchId,
    imported[1].batchId,
  );
  console.log("跨批次原话、上下文、发言人、日期和摘要回查通过，未切换当前草稿");
  await page.getByLabel("已导入批次").selectOption(imported[0].batchId);
  await button("查看素材").click();
  await page
    .getByText(batches[0].assets.items[1].title, { exact: true })
    .first()
    .waitFor();
  await button("智能选题").click();
  await button("继续编辑").click();
  assert.equal(
    await page.getByLabel("分镜 3 旁白").inputValue(),
    batches[0].messages.items[4].text,
  );
  const wxQuotes = [
    "第一次做，先用一个工具就够了。",
    "写周报前，我会先画一张任务清单。",
  ];
  for (const [i, quote] of wxQuotes.entries()) {
    await button("社群接入").click();
    const upload = page.locator('[name="wechat-export"]');
    const sampleFile = "mocks/import/wechat-export.json";
    if (i === 0) await upload.setInputFiles(sampleFile);
    else {
      const records = JSON.parse(readFileSync(sampleFile, "utf8"));
      records[3].text = records[3].text.replace(wxQuotes[0], quote);
      const lines = records.map((r) =>
        Object.values(r)
          .map((v) => '"' + String(v).replaceAll('"', '""') + '"')
          .join(","),
      );
      const buffer = Buffer.from(
        "\uFEFFtime,sender,kind,text,recalled\r\n" + lines.join("\r\n"),
      );
      await upload.setInputFiles({
        name: "sample.csv",
        mimeType: "text/csv",
        buffer,
      });
    }
    await page.getByLabel("讲师发言人").selectOption("3");
    assert.equal(await page.locator(".wx-candidate").count(), 2);
    await page.getByLabel("模拟样例").check();
    assert.equal(await page.getByLabel("原问题").inputValue(), "wx-1");
    assert.equal(
      await page.getByLabel("素材标题").inputValue(),
      "第一次用 AI 写周报，要学三个工具吗？",
    );
    await page.getByRole("checkbox", { name: /先把本周/ }).check();
    await button("确认这组问答").click();
    if (!i) {
      await snap("wechat");
      await page.setViewportSize({ width: 375, height: 812 });
      await checkWidth();
      await snap("wechat-mobile");
      await page.setViewportSize({ width: 1440, height: 960 });
    }
    assert.equal((await listBatches()).length, 2 + i);
    const selection = page.waitForRequest(
      (r) => r.url() === materials && r.method() === "POST",
    );
    await button("确认无误，本机导入").click();
    const request = (await selection).postDataJSON();
    assert.doesNotMatch(
      JSON.stringify(request),
      /今晚|撤回|图片|学员甲|讲师甲|学员乙|↪|复盘/,
    );
    assert.equal(request.pair.messages.items.length, 3);
    assert.equal(request.pair.assets.items[0].answers.length, 2);
    await button("选题创作").click();
    await button("离线试作").click();
    await button("套用五幕模板").click();
    await page.getByRole("checkbox", { name: /已核对/ }).check();
    await button("采纳并保存").click();
    await first.waitFor();
    assert.equal(await page.getByLabel("分镜 3 旁白").inputValue(), quote);
    imported.push(
      await (await page.request.get(url + "/api/workspace")).json(),
    );
    await renderBatch(2 + i);
  }
  await verifyVideos(2, wxQuotes, "wechat-history");
  if (renderPairs) {
    await button("作品库").click();
    await page.locator(".work-card").nth(3).waitFor();
    await snap("works");
    const search = page.getByRole("searchbox", { name: "搜索作品" });
    await search.fill(wxQuotes[0]);
    await page.getByLabel("作品排序").selectOption("old");
    await button("查看作品").click();
    await button("全部作品").click();
    assert.equal(await search.inputValue(), wxQuotes[0]);
    assert.equal(await page.getByLabel("作品排序").inputValue(), "old");
    assert.equal(await page.locator(".work-card").count(), 1);
    await button("准备发布").click();
    await page.getByLabel("发布标题").waitFor();
    assert.equal(await page.locator("video").evaluate((v) => v.src), paths[2]);
    await page.getByLabel("发布标题").fill("首次试用，从一份周报开始");
    page.once("dialog", (d) => d.dismiss());
    await button("作品库").click();
    assert.equal(
      await page.getByLabel("发布标题").inputValue(),
      "首次试用，从一份周报开始",
    );
    await page.getByLabel("发布平台").selectOption("视频号");
    await page.getByLabel("话题标签").fill("#周报 #效率 #效率");
    await page.getByLabel("置顶评论").fill("第一次用 AI，你会先试哪个任务？");
    assert.equal(
      await page.getByRole("link", { name: "下载发布单" }).count(),
      0,
    );
    await button("保存文案").click();
    await page.getByText("文案已保存", { exact: true }).waitFor();
    await button("确认文案").click();
    await page.getByText("文案已核对", { exact: true }).first().waitFor();
    await snap("publish");
    // 隔离系统剪贴板，只检查两次复制传出的内容。
    await page.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (value) => {
            window.copiedText = value;
          },
        },
      }),
    );
    await button("复制发布文案").click();
    await page.getByText("发布文案已复制").waitFor();
    const body = await page.evaluate(() => window.copiedText);
    assert.match(body, /首次试用，从一份周报开始/);
    assert.match(body, /#周报 #效率/);
    assert.doesNotMatch(body, /你会先试哪个任务/);
    await button("复制置顶评论").click();
    await page.getByText("置顶评论已复制").waitFor();
    assert.equal(
      await page.evaluate(() => window.copiedText),
      "第一次用 AI，你会先试哪个任务？",
    );
    await page.setViewportSize({ width: 375, height: 812 });
    await checkWidth();
    await snap("publish-mobile");
    await page.setViewportSize({ width: 1440, height: 960 });
    const [out] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "下载发布单", exact: true }).click(),
    ]);
    const exported = JSON.parse(readFileSync(await out.path(), "utf8"));
    assert.equal(exported.scriptId, imported[2].script.id);
    assert.equal(exported.title, "首次试用，从一份周报开始");
    assert.equal(exported.copy_reviewed, true);
    assert.deepEqual(exported.tags, ["周报", "效率"]);
    await page.reload({ waitUntil: "networkidle" });
    await page.getByText("最近作品", { exact: true }).waitFor();
    await snap("recent");
    await button("发布中心").click();
    await page.getByLabel("选择成片").selectOption(exported.taskId);
    assert.equal(
      await page.getByLabel("发布标题").inputValue(),
      exported.title,
    );
    await button("作品库").click();
    await page.getByRole("button", { name: /已核对 1/ }).click();
    assert.equal(await page.locator(".work-card").count(), 1);
    await page.setViewportSize({ width: 375, height: 812 });
    await checkWidth();
    await snap("works-mobile");
    await page.setViewportSize({ width: 1440, height: 960 });
    console.log(
      "作品库与发布中心通过 · 原话检索、版本核对、下载、重开和状态筛选",
    );
  }
  console.log("微信明文单文件导入、只保存所选消息、跨日引用和离线起稿通过");
  await button("社群接入").click();
  await button("微信历史读取").click();
  await page.locator("summary").filter({ hasText: "没有直连" }).click();
  const [readerReply] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url() === url + "/api/materials/wechat" &&
        r.request().method() === "POST",
    ),
    page
      .locator('[name="wx-read-json"]')
      .setInputFiles("mocks/import/wechat-reader.json"),
  ]);
  assert.equal(readerReply.status(), 200);
  await page.getByText(/读到「模拟答疑群」：可用文字 9 条/).waitFor();
  assert.equal(await page.getByLabel("模拟样例").count(), 0);
  await page.getByLabel("讲师发言人").selectOption("3");
  assert.equal(await page.locator(".wx-candidate").count(), 2);
  assert.match(
    await page.locator(".wx-candidate .tag").first().innerText(),
    /引用候选/,
  );
  await button("选第一条讲师分享").click();
  assert.equal(await page.getByLabel("原问题").inputValue(), "");
  assert.ok(await button("确认这条讲师分享").isEnabled());
  await page.locator(".wx-candidate").first().click();
  assert.equal(await page.getByLabel("原问题").inputValue(), "wxr-1001");
  assert.equal(
    await page.getByLabel("素材标题").inputValue(),
    "第一次用 AI 写周报，要学三个工具吗？",
  );
  await button("确认这组问答").click();
  await page.locator(".intake-check").getByText("微信读取").waitFor();
  const readerSubmit = page.waitForRequest(
    (r) => r.url() === materials && r.method() === "POST",
  );
  await button("确认无误，本机导入").click();
  const readerRequest = (await readerSubmit).postDataJSON();
  assert.equal(readerRequest.pair.messages.source.mode, "import");
  assert.equal(readerRequest.pair.messages.source.platform, "wechat-reader");
  assert.equal(readerRequest.pair.messages.source.groupName, "微信读取群");
  assert.match(
    readerRequest.pair.messages.source.groupId,
    /^wxr-[a-f0-9]{24}$/,
  );
  assert.deepEqual(
    readerRequest.pair.messages.items.map((m) => m.id),
    ["wxr-1001", "wxr-1003", "wxr-1004"],
  );
  assert.equal(readerRequest.pair.assets.items[0].answers.length, 2);
  assert.equal(readerRequest.pair.messages.items[1].replyTo, "wxr-1001");
  assert.doesNotMatch(
    JSON.stringify(readerRequest),
    /wxid_|demo@chatroom|学员甲|学员乙|讲师甲/,
  );
  const readerBatches = await listBatches();
  assert.equal(readerBatches[0].mode, "import");
  assert.equal(readerBatches[0].count, 1);
  await page.getByText("微信读取", { exact: true }).first().waitFor();
  console.log("wechat-reader wx read JSON 的解析、人工选择、匿名导入批次通过");
  const invalid = await page.request.post(url + "/api/workspace", {
    data: { action: "broken" },
  });
  assert.equal(invalid.status(), 400);
  assert.deepEqual(errors, []);
  console.log(
    "通过 · 桌面与手机导航、引用、草稿持久化、改稿模拟、密钥本页复用与清除、脚本导出、选题切换、搜索及非法请求",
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
