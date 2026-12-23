import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseBundle } from "../src/contracts/index.ts";
const sample = parseBundle(
  Object.fromEntries(
    ["messages", "assets", "topics", "script", "result"].map((k) => [
      k,
      JSON.parse(readFileSync("mocks/" + k + ".json", "utf8")),
    ]),
  ),
);
if (
  sample.messages.source.mode !== "mock" ||
  sample.messages.source.platform !== "demo" ||
  sample.result.status !== "idle"
)
  throw Error("预览只能使用模拟样例，渲染任务须为空闲");
const output = await build({
  entryPoints: ["src/preview/entry.tsx"],
  bundle: true,
  write: false,
  minify: true,
  platform: "browser",
  target: "es2022",
  format: "iife",
  charset: "utf8",
  define: { "process.env.NODE_ENV": '"production"' },
});
const js = output.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const from = resolve("src/app/globals.css");
const style = await postcss([tailwind({ optimize: true })]).process(
  readFileSync(from, "utf8"),
  { from },
);
const hero =
  "data:image/svg+xml;base64," +
  readFileSync("public/creative-flow.svg").toString("base64");
const css = style.css.replaceAll("/creative-flow.svg", hero);
if (
  !css.includes(hero) ||
  /\/api\/(workspace|rewrite|video|create)|AI写得越漂亮|api\.deepseek\.com|dashscope\.aliyuncs\.com|API Key|\.sqlite|https:\/\/[^/]*feishu\.cn/i.test(
    js,
  )
)
  throw Error("发现预览范围外的依赖");
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>拾句 Studio · 模拟工作台</title>
<link rel="icon" href="data:,"><style>${css}</style></head>
<body><div id="root"></div><noscript>请打开浏览器的 JavaScript 来体验工作台。</noscript>
<script>${js}</script></body></html>`;
mkdirSync("dist/preview", { recursive: true });
writeFileSync("dist/preview/index.html", html);
console.log(
  "已生成 dist/preview/index.html · " +
    Math.round(Buffer.byteLength(html) / 1024) +
    " KiB",
);
