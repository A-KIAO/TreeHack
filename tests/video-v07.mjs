// Run after npm run engine:setup and npm run build. Never opens the personal DB or existing jobs.
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import next from "next";
import { chromium } from "playwright-core";
import { motionFiles } from "../scripts/engine-v07.mjs";
import { themes, themeNames } from "../src/modules/video/styles.ts";

const executablePath = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/chromium",
].find((p) => p && existsSync(p));
assert.ok(executablePath);
const root = resolve("test-results");
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, "motion07-"));
const runtime = join(dir, "motion");
mkdirSync(runtime);
for (const name of motionFiles)
  copyFileSync(resolve(".data/shiju-engine-v07", name), join(runtime, name));
const python = resolve(
  ".data/engine-venv",
  process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
);
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([k]) =>
      !/^(SHIJU_|OPENAI_|DEEPSEEK_|DASHSCOPE_|PYTHONPATH$|PYTHONHOME$)/i.test(
        k,
      ),
  ),
);
env.PYTHONDONTWRITEBYTECODE = "1";
env.SHIJU_QUIET_LOG = "1";
const host = "127.0.0.1";
const allocator = createServer().listen(0, host);
await once(allocator, "listening");
const port = String(allocator.address().port);
await new Promise((r) => allocator.close(r));
process.env.WORKBENCH_DB = join(dir, "test.sqlite");
process.env.WORKBENCH_ENGINE_PORT = port;
delete process.env.WORKBENCH_LEGACY;
console.log("Test evidence:", dir);
const motion = spawn(
  python,
  ["-B", "-X", "utf8", "server.py", "--quiet", "--host", host, "--port", port],
  {
    cwd: runtime,
    env,
    windowsHide: true,
    stdio: ["ignore", "ignore", "inherit"],
  },
);
const stop = async () => {
  if (motion.exitCode === null && !motion.signalCode) {
    const exited = once(motion, "exit");
    motion.kill();
    await exited;
  }
};
const app = next({ dev: false, dir: process.cwd() });
let server, browser;
try {
  const engine = "http://" + host + ":" + port + "/api";
  let status;
  for (let tries = 0; tries < 60 && !status; tries++) {
    await wait(200);
    status = await fetch(engine + "/health")
      .then((r) => r.json())
      .catch(() => null);
  }
  assert.equal(status?.version, "0.7");
  assert.equal(status?.shared, false);
  const preview = (body) =>
    fetch(engine + "/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const script = JSON.parse(readFileSync("mocks/script.json", "utf8"));
  const scripts = ["one", "two"].map((script_id) => ({
    ...script,
    script_id,
    title: "练习样例",
  }));
  for (const selected_script_id of [undefined, "", "unknown", "two"]) {
    const res = await preview({ scripts, selected_script_id });
    assert.equal(res.status, selected_script_id === "two" ? 200 : 400);
    if (res.ok) assert.equal((await res.json()).scriptId, "two");
  }
  assert.equal(
    (await preview({ scripts, selected_script_id: "one", version: 99 })).status,
    400,
  );
  const shortened = {
    ...scripts[0],
    version: 2,
    theme: "porcelain",
    display_mode: "caption",
    scenes: script.scenes.filter((s) => s.kind !== "steps"),
  };
  const revised = await (await preview(shortened)).json();
  assert.equal(revised.scriptId, shortened.script_id);
  assert.equal(revised.scriptVersion, 2);
  assert.ok(!revised.shots.some((s) => s.sceneId === "f04"));
  assert.deepEqual(revised.shots.find((s) => s.sceneId === "f03").sourceIds, [
    "m04",
  ]);
  const typography = spawnSync(
    python,
    [
      "-B",
      "-X",
      "utf8",
      "-c",
      [
        "from lettering import break_lines",
        "from editorial_motion import fit_lines, split_vertical_cols",
        "for title in ('收藏了这么多 AI 工具，为什么还写不好周报？', '今日学习复盘' * 6):",
        "    cols=split_vertical_cols(title,8)",
        "    rows=fit_lines(title,'sans',900,560,108,56,weight=840,gap=1.38,prefer_clause=True)[2]",
        "    assert len(cols)<=4 and len(rows)<=3",
        "    assert ''.join(''.join(cols).split())==''.join(title.split())==''.join(''.join(rows).split())",
        "for look in range(3):",
        "    rows=break_lines('收藏了这么多 AI 工具，为什么还写不好周报？',look,146,919,514)[1]",
        "    assert any('AI' in row for row in rows)",
        "    rows=break_lines('原创示意 · 讲师 · 2026-12-21 · m04 / 讲师 · 2026-12-21 · m05',look,38,915,108)[1]",
        "    assert sum(row.count('2026-12-21') for row in rows)==2",
      ].join("\n"),
    ],
    { cwd: runtime, env, windowsHide: true, encoding: "utf8" },
  );
  assert.equal(typography.status, 0, typography.stderr);
  await app.prepare();
  server = createServer(app.getRequestHandler()).listen(0, host);
  await once(server, "listening");
  const url = "http://" + host + ":" + server.address().port;
  browser = await chromium.launch({ executablePath, headless: true });
  const page = await browser.newPage({
    viewport: { width: 1366, height: 810 },
  });
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (
      origin !== url ||
      (pathname.startsWith("/api/") &&
        !/^\/api\/(video|workspace|materials)(\/|$)/.test(pathname))
    ) {
      errors.push(pathname);
      return route.abort();
    }
    return route.continue();
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const request = (action) =>
    page
      .waitForResponse(
        (r) =>
          r.url() === url + "/api/video" &&
          r.request().postDataJSON()?.action === action,
      )
      .then((r) => r.json());
  await page.goto(url, { waitUntil: "networkidle" });
  const [initial] = await Promise.all([
    request("status"),
    button("用示例做视频").click(),
  ]);
  assert.equal(initial.engineVersion, "0.7");
  const guide = page.getByRole("region", { name: "新手引导" });
  assert.equal(await guide.count(), 1, "示例进入视频中心后应有下一步");
  await button("瓷白").waitFor();
  for (const [width, height] of [
    [1024, 768],
    [1280, 720],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll(".motion-style img")).filter(
          (img) => img.naturalWidth,
        ).length === 6,
    );
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({
      path: join(dir, "styles-" + width + ".png"),
      fullPage: true,
    });
    const generate = await button("生成视频").boundingBox();
    assert.ok(
      generate && generate.y + generate.height <= height,
      "生成按钮在 " + width + "×" + height + " 首屏内",
    );
  }
  await page.getByLabel("画面文字", { exact: true }).check();
  for (const theme of themes) {
    await button(themeNames[theme]).click();
    assert.match(await guide.innerText(), /预览分镜/);
    const [data] = await Promise.all([
      request("preview"),
      button("预览分镜").click(),
    ]);
    assert.ok(data.plan, JSON.stringify(data));
    await guide
      .getByRole("status")
      .filter({ hasText: data.plan.shots.length + " 个镜头" })
      .waitFor();
    assert.ok(data.plan.shots.some((s) => s.text.includes("上周的工作记录")));
  }
  const jobs = [];
  const ffmpeg = spawnSync(
    python,
    [
      "-I",
      "-B",
      "-X",
      "utf8",
      "-c",
      "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())",
    ],
    { encoding: "utf8", windowsHide: true },
  ).stdout.trim();
  assert.ok(existsSync(ffmpeg), "未找到引擎使用的 FFmpeg");
  const cases = process.argv.includes("--extended")
    ? [
        ["paper_monograph", false, true],
        ["cosmos", true, false],
        ["vertical_scroll", false, false],
        ["signal", false, true],
      ]
    : [
        ["porcelain", false, true],
        ["swiss_archive", true, false],
      ];
  for (const [theme, hd, bgm] of cases) {
    if (theme === "porcelain") {
      await button("工作台").click();
      await button("用示例做视频").click();
      await button("瓷白").waitFor();
    } else {
      await button(themeNames[theme]).click();
      await page.getByLabel(hd ? "1080p 高清" : "720p 快速").check();
      await page.getByLabel("背景音乐", { exact: true }).setChecked(bgm);
      await page.getByLabel("画面文字", { exact: true }).check();
    }
    const [ack] = await Promise.all([
      request("start"),
      button(jobs.length ? "重新生成" : "生成视频").click(),
    ]);
    assert.equal(ack.result?.status, "queued", JSON.stringify(ack));
    await guide.getByText(/保持|请勿关闭/).waitFor();
    if (!jobs.length) {
      await button("工作台").click();
      await button("查看生成进度").click();
      await guide.getByText(/保持|请勿关闭/).waitFor();
    }
    const video = page.getByLabel("成片预览", { exact: true });
    await page
      .locator("video, .render-detail [role=alert]")
      .first()
      .waitFor({ timeout: 300000 });
    const alert = page.locator(".render-detail [role=alert]");
    if (await alert.count()) throw Error(await alert.innerText());
    await video.evaluate(async (v) => {
      v.muted = true;
      await v.play();
      v.currentTime = v.duration * 0.5;
    });
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return v && v.currentTime > 1 && v.readyState >= 2;
    });
    const { width, height, duration, src } = await video.evaluate((v) => {
      v.pause();
      return {
        width: v.videoWidth,
        height: v.videoHeight,
        duration: v.duration,
        src: v.src,
      };
    });
    assert.deepEqual([width, height], hd ? [1080, 1920] : [720, 1280]);
    const task = src.split("/").at(-2);
    assert.ok(!jobs.includes(task));
    jobs.push(task);
    const base = url + "/api/video/" + task + "/";
    const sheet = await (await fetch(base + "publish.json")).json();
    assert.deepEqual(sheet.render_settings, {
      theme,
      resolution: hd ? "1080p" : "720p",
      bgm,
    });
    assert.equal(sheet.scriptId, script.id);
    assert.equal(sheet.version, script.version);
    assert.deepEqual(
      sheet.scene_sources,
      script.scenes.map((s) => ({ sceneId: s.id, messageIds: s.sourceIds })),
    );
    assert.ok(sheet.qa.shots_checked > 0);
    const file = join(dir, theme + ".mp4");
    writeFileSync(file, Buffer.from(await (await fetch(src)).arrayBuffer()));
    const meta = spawnSync(ffmpeg, ["-hide_banner", "-i", file], {
      encoding: "utf8",
      windowsHide: true,
    }).stderr;
    assert.match(meta, /Video: h264/);
    assert.equal(/Audio:/.test(meta), bgm, meta);
    if (bgm) assert.match(meta, /Audio: aac/);
    if (bgm) {
      const audio = spawnSync(
        ffmpeg,
        [
          "-hide_banner",
          "-nostats",
          "-i",
          file,
          "-vn",
          "-c:a",
          "copy",
          "-progress",
          "pipe:1",
          "-f",
          "null",
          "-",
        ],
        { encoding: "utf8", windowsHide: true },
      );
      assert.equal(audio.status, 0, audio.stderr);
      const seconds =
        Number([...audio.stdout.matchAll(/out_time_us=(\d+)/g)].at(-1)?.[1]) /
        1e6;
      assert.ok(
        Math.abs(seconds - duration) < 0.1,
        JSON.stringify({ seconds, duration }),
      );
    }
    assert.ok(duration > 2);
    await page.getByText("分镜总览", { exact: true }).click();
    await page.waitForFunction(
      () => document.querySelector(".motion-review img")?.naturalWidth > 0,
    );
    await page.screenshot({ path: join(dir, theme + ".png"), fullPage: true });
    console.log({ theme, width, height, bgm, task, duration, qa: sheet.qa });
  }
  await button("查看本条作品").click();
  await page.getByRole("heading", { name: "作品详情" }).waitFor();
  assert.ok(
    (await page.locator("video").getAttribute("src")).includes(jobs.at(-1)),
  );
  await button("准备发布").click();
  await guide.getByText(/保存文案/).waitFor();
  await button("查看作品").click();
  await button("完成引导").click();
  await stop();
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await guide.count(), 0, "完成引导后不再自动出现");
  await button("查看本条作品").click();
  await page.getByRole("heading", { name: "作品详情" }).waitFor();
  assert.ok(
    (await page.locator("video").getAttribute("src")).includes(jobs.at(-1)),
  );
  await button("作品库").click();
  await page.locator(".shelf-cover").first().waitFor();
  assert.equal(await page.locator(".shelf-cover").count(), cases.length);
  for (const task of jobs) {
    const root = url + "/api/video/" + task + "/";
    const res = await fetch(root + "video.mp4", {
      headers: { Range: "bytes=0-15" },
    });
    assert.equal(res.status, 206);
    assert.equal((await fetch(root + "contact_sheet.png")).status, 200);
  }
  await page.locator(".shelf-cover").last().click();
  assert.ok(
    (await page.locator("video").getAttribute("src")).includes(jobs[0]),
  );
  await page.getByText("分镜总览", { exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector(".motion-review img")?.naturalWidth > 0,
  );
  await page.screenshot({ path: join(dir, "library.png"), fullPage: true });
  assert.deepEqual(errors, []);
  console.log("PASS · 本机出片、静音、版本来源、离线回查");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server) {
    server.closeAllConnections();
    server.close();
  }
  await app.close();
  await stop();
}
