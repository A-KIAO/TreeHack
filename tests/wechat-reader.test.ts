import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  parseWxReadJson,
  readWxReadJson,
  wxReadLimit,
} from "../src/modules/assets/wechat-reader.ts";
import { linkedPicks, makePair } from "../src/modules/assets/wechat-export.ts";
import { MaterialSchema } from "../src/contracts/index.ts";
import {
  readWechatHistory,
  readerArgs,
  readerSource,
  resolveReader,
} from "../src/lib/wechat-reader.ts";

const fixture = readFileSync("mocks/import/wechat-reader.json", "utf8");

test("wechat-reader 的 wx read JSON 保留跨日引用、大整数编号并跳过撤回与非文字", () => {
  const result = readWxReadJson(fixture);
  assert.equal(result.chat, "demo@chatroom");
  assert.equal(result.chatName, "模拟答疑群");
  assert.deepEqual(result.stats, {
    raw: 14,
    unique: 12,
    kept: 9,
    duplicates: 2,
    recalled: 2,
    nonText: 1,
    empty: 0,
    linked: 3,
  });
  assert.deepEqual(
    result.rows.map((row) => row.id),
    Array.from({ length: 9 }, (_, index) => "wxr-" + (1001 + index)),
  );
  assert.equal(result.rows[2].replyTo, "wxr-1001");
  assert.equal(result.rows[3].replyTo, "wxr-1003");
  assert.equal(result.rows[7].replyTo, "wxr-1007");
  assert.equal(result.rows[8].person, result.rows[0].person);
  assert.equal(
    result.rows[8].text,
    "我的电话 [手机号]，邮箱 [邮箱]，[提及] 看一下",
  );
  assert.equal(result.rows[0].time, "2026-12-20T23:58:00+08:00");
  assert.ok(!("sendername" in result.rows[0]));
  assert.doesNotMatch(
    JSON.stringify(result.rows),
    /wxid_|学员甲|学员乙|讲师甲|demo@chatroom|13800138000|me@example\.com|先出现原文|这条原文已经撤回/,
  );
});
test("只按明确引用链生成候选问答，不把没有引用的讲师分享算进去", () => {
  const rows = readWxReadJson(fixture).rows;
  const teacher = rows[2].person;
  assert.deepEqual(linkedPicks(rows, teacher), [
    { question: "wxr-1001", answers: ["wxr-1003", "wxr-1004"] },
    { question: "wxr-1007", answers: ["wxr-1008"] },
  ]);
  assert.deepEqual(linkedPicks(rows, rows[0].person), []);
  assert.ok(
    linkedPicks(rows, teacher).every(
      (pick) =>
        !pick.answers.includes("wxr-1005") &&
        !pick.answers.includes("wxr-1006"),
    ),
  );
});
test("非文字消息的 text 为 null 或缺少 sender/time 时只跳过该条，不拒绝整批", () => {
  const raw = parseWxReadJson(fixture) as Array<Record<string, unknown>>;
  raw[9].text = null;
  const first = readWxReadJson(JSON.stringify(raw));
  assert.equal(first.rows.length, 9);
  assert.equal(first.stats.nonText, 1);
  raw[9].sender = null;
  delete raw[9].time;
  const second = readWxReadJson(JSON.stringify(raw));
  assert.equal(second.rows.length, 9);
  assert.equal(
    second.rows.some((row) => row.id === "wxr-1010"),
    false,
  );
  raw[9].kind = "text";
  assert.throws(
    () => readWxReadJson(JSON.stringify(raw)),
    /文字消息缺少|sender/,
  );
});
test("同一消息先有原文后有撤回标记时整条不进入待导入内容，冲突重复会报错", () => {
  const raw = parseWxReadJson(fixture) as Array<Record<string, unknown>>;
  assert.equal((raw.at(-2)!.recalled_at as number) > 0, true);
  assert.equal(
    readWxReadJson(fixture).rows.some((r) => r.text.includes("先出现原文")),
    false,
  );
  const conflict = parseWxReadJson(fixture) as Array<{ text: string }>;
  conflict[13].text = "冲突的正文";
  assert.throws(() => readWxReadJson(JSON.stringify(conflict)), /冲突/);
  assert.throws(() => readWxReadJson("{}"), /非空|无法解析/);
  const mixed = parseWxReadJson(fixture) as Array<Record<string, unknown>>;
  mixed[1].chat = "another@chatroom";
  assert.throws(() => readWxReadJson(JSON.stringify(mixed)), /一个会话/);
  assert.throws(
    () => readWxReadJson(JSON.stringify(mixed.slice(9, 13))),
    /没有可用的文字消息/,
  );
  assert.equal(raw.length, 14);
  assert.ok(wxReadLimit >= raw.length);
});
test("微信读取生成的原生来源可校验，并持久化为 sync 批次", async (t) => {
  const result = readWxReadJson(fixture);
  const teacher = result.rows[2].person;
  const picks = [
    {
      title: "新手第一次用 AI 写周报",
      question: "wxr-1001",
      answers: ["wxr-1003", "wxr-1004"],
    },
    {
      title: "复盘时保留两个版本",
      question: null,
      answers: ["wxr-1005", "wxr-1006"],
    },
    {
      title: "录制前为什么先朗读脚本",
      question: "wxr-1007",
      answers: ["wxr-1008"],
    },
  ];
  const source = readerSource(result);
  assert.match(source.groupId, /^wxr-[a-f0-9]{24}$/);
  assert.equal(source.name, "模拟答疑群");
  assert.equal(readerSource(result).groupId, source.groupId);
  const pair = makePair(
    result.rows,
    teacher,
    picks,
    "模拟答疑群",
    false,
    source,
  );
  assert.equal(pair.messages.source.mode, "sync");
  assert.equal(pair.messages.source.platform, "wechat-reader");
  assert.equal(pair.messages.source.groupId, source.groupId);
  assert.equal(pair.messages.items.length, 7);
  assert.deepEqual(
    pair.assets.items.map((a) => a.assetType),
    ["student_qa", "teacher_share", "teacher_self_qa"],
  );
  assert.equal(
    pair.messages.items.find((m) => m.id === "wxr-1003")?.replyTo,
    "wxr-1001",
  );
  assert.ok(MaterialSchema.safeParse(pair).success);
  assert.doesNotMatch(JSON.stringify(pair), /wxid_|demo@chatroom|13800138000/);

  const dir = mkdtempSync(join(tmpdir(), "shiju-wx-reader-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { saveBatch, readCatalog } = await import("../src/lib/batches.ts");
  const saved = saveBatch(pair, join(dir, "local.sqlite"));
  assert.equal(saved.duplicate, false);
  const savedCatalog = readCatalog(saved.id, join(dir, "local.sqlite"));
  assert.equal(savedCatalog.messages.source.mode, "sync");
  assert.equal(savedCatalog.messages.source.platform, "wechat-reader");
  assert.equal(
    savedCatalog.messages.items.find((m) => m.id === "wxr-1003")?.replyTo,
    "wxr-1001",
  );
  assert.equal(saveBatch(pair, join(dir, "local.sqlite")).id, saved.id);
});
test("直连只调用 wx read --json，参数不走 shell，错误不泄露或静默截断", async () => {
  const runtime = {
    python: join("C:", "wx-reader", "python.exe"),
    script: join("C:", "wx-reader", "wx.py"),
  };
  const input = {
    chat: "模拟答疑群",
    since: "2026-12-20",
    until: "2026-12-21",
  };
  assert.deepEqual(readerArgs(runtime.script, input), [
    "-X",
    "utf8",
    runtime.script,
    "read",
    "模拟答疑群",
    "--since",
    "2026-12-20",
    "--until",
    "2026-12-21",
    "--all",
    "--json",
  ]);
  let called = 0;
  const result = await readWechatHistory(
    input,
    runtime,
    async (file, args, options) => {
      called++;
      assert.equal(file, runtime.python);
      assert.equal(args[3], "read");
      assert.equal(args.at(-1), "--json");
      assert.equal(options.timeout, 60_000);
      assert.equal(options.maxBuffer, wxReadLimit * 3);
      assert.equal(
        (options.env as NodeJS.ProcessEnv).PYTHONIOENCODING,
        "utf-8",
      );
      return { stdout: fixture, stderr: "本地最早只到 2026-12-20\n" };
    },
  );
  assert.equal(called, 1);
  assert.equal(result.rows.length, 9);
  await assert.rejects(
    readWechatHistory(input, undefined),
    (e: Error & { status?: number }) =>
      e.status === 503 && /尚未配置 wechat-reader/.test(e.message),
  );
  await assert.rejects(
    readWechatHistory(input, runtime, async () => {
      throw Object.assign(new Error("timeout"), { killed: true });
    }),
    (e: Error & { status?: number }) => e.status === 504,
  );
  await assert.rejects(
    readWechatHistory(input, runtime, async () => ({
      stdout: "",
      stderr: "",
    })),
    (e: Error & { status?: number }) => e.status === 502,
  );
  await assert.rejects(
    readWechatHistory(input, runtime, async () => ({
      stdout: "not json",
      stderr: "",
    })),
    (e: Error & { status?: number }) => e.status === 502,
  );
});
test("wx read 遇到 SQLite 暂时被占用会等待重试，耗尽时提示稍后再试", async () => {
  const runtime = {
    python: join("C:", "wx-reader", "python.exe"),
    script: join("C:", "wx-reader", "wx.py"),
  };
  const input = {
    chat: "模拟答疑群",
    since: "2026-12-20",
    until: "2026-12-21",
  };
  let called = 0;
  const waits: number[] = [];
  const result = await readWechatHistory(
    input,
    runtime,
    async () => {
      called++;
      if (called < 3)
        throw Object.assign(new Error("wx failed"), {
          stderr: "sqlite3.OperationalError: database is locked\n",
          code: 1,
        });
      return { stdout: fixture, stderr: "" };
    },
    async (ms) => {
      waits.push(ms);
    },
  );
  assert.equal(called, 3);
  assert.deepEqual(waits, [1500, 4000]);
  assert.equal(result.rows.length, 9);

  let exhausted = 0;
  await assert.rejects(
    readWechatHistory(
      input,
      runtime,
      async () => {
        exhausted++;
        throw Object.assign(new Error("wx failed"), {
          stderr: "sqlite3.OperationalError: database is locked\n",
        });
      },
      async () => {},
    ),
    (e: Error & { status?: number }) =>
      e.status === 503 && /自动重试|SQLite/.test(e.message),
  );
  assert.equal(exhausted, 3);
});
test("reader 配置仅识别实际存在的 wx.py 与专用 Python，不启动微信", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "shiju-wx-config-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = join(dir, "wx.py");
  const python = join(dir, "python.exe");
  writeFileSync(script, "# synthetic\n");
  writeFileSync(python, "synthetic\n");
  assert.deepEqual(
    resolveReader(
      { SHIJU_WX_READER: dir, SHIJU_WX_PYTHON: python },
      join(dir, "home"),
    ),
    { python: resolve(python), script: resolve(script) },
  );
  assert.equal(
    resolveReader(
      { SHIJU_WX_READER: join(dir, "missing.py"), SHIJU_WX_PYTHON: python },
      join(dir, "home"),
    ),
    undefined,
  );
  const home = join(dir, "home");
  mkdirSync(join(home, ".wxdb", "app"), { recursive: true });
  mkdirSync(
    join(
      home,
      ".wxdb",
      "venv",
      process.platform === "win32" ? "Scripts" : "bin",
    ),
    { recursive: true },
  );
  writeFileSync(join(home, ".wxdb", "app", "wx.py"), "# synthetic\n");
  writeFileSync(
    join(
      home,
      ".wxdb",
      "venv",
      process.platform === "win32" ? "Scripts" : "bin",
      process.platform === "win32" ? "python.exe" : "python",
    ),
    "synthetic\n",
  );
  assert.equal(
    resolveReader({}, home)?.script,
    join(home, ".wxdb", "app", "wx.py"),
  );
  const shimHome = join(dir, "shim-home");
  mkdirSync(join(shimHome, ".local", "bin"), { recursive: true });
  mkdirSync(join(shimHome, "reader"), { recursive: true });
  writeFileSync(join(shimHome, "reader", "wx.py"), "# synthetic\n");
  writeFileSync(join(shimHome, "reader", "python.exe"), "synthetic\n");
  writeFileSync(
    join(
      shimHome,
      ".local",
      "bin",
      process.platform === "win32" ? "wx.cmd" : "wx",
    ),
    '"%USERPROFILE%/reader/python.exe" "%USERPROFILE%/reader/wx.py" %*\n',
  );
  assert.deepEqual(resolveReader({}, shimHome), {
    python: resolve(join(shimHome, "reader", "python.exe")),
    script: resolve(join(shimHome, "reader", "wx.py")),
  });
  const packageRoot = join(dir, "portable");
  mkdirSync(join(packageRoot, "app"), { recursive: true });
  mkdirSync(join(packageRoot, "wechat-reader"), { recursive: true });
  writeFileSync(join(packageRoot, "wechat-reader", "wx.py"), "# synthetic\n");
  const before = process.cwd();
  try {
    process.chdir(join(packageRoot, "app"));
    assert.deepEqual(
      resolveReader({ SHIJU_WX_PYTHON: python }, join(dir, "empty-home")),
      {
        python: resolve(python),
        script: resolve(join(packageRoot, "wechat-reader", "wx.py")),
      },
    );
  } finally {
    process.chdir(before);
  }
});
test("素材 API 的 wx 直读入口只返回匿名行，拒绝越界日期和跨站请求", async () => {
  const { POST } = await import("../src/app/api/materials/wechat/route.ts");
  const send = (body: object, origin = "http://localhost") =>
    POST(
      new Request("http://localhost/api/materials/wechat", {
        method: "POST",
        headers: {
          host: "localhost",
          origin,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );
  const parsed = await send({ action: "parse", raw: fixture });
  assert.equal(parsed.status, 200);
  const data = await parsed.json();
  assert.equal(data.rows.length, 9);
  assert.equal(data.source.platform, "wechat-reader");
  assert.equal(data.source.mode, "import");
  assert.match(data.source.groupId, /^wxr-[a-f0-9]{24}$/);
  assert.equal(data.stats.linked, 3);
  assert.doesNotMatch(
    JSON.stringify(data),
    /wxid_|demo@chatroom|学员甲|讲师甲/,
  );
  assert.equal((await send({ action: "parse", raw: "{}" })).status, 400);
  assert.equal(
    (
      await send({
        action: "history",
        chat: "群",
        since: "2026-12-22",
        until: "2026-12-21",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await send({
        action: "history",
        chat: "群",
        since: "2026-01-01",
        until: "2026-03-01",
      })
    ).status,
    400,
  );
  assert.equal(
    (await send({ action: "parse", raw: fixture }, "https://example.org"))
      .status,
    403,
  );
});
