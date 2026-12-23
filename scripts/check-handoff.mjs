import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BundleSchema } from "../src/contracts/index.ts";
const dir = process.argv[2] ?? "mocks";
const bundle = {};
for (const name of ["messages", "assets", "topics", "script", "result"]) {
  const file = name + ".json";
  try {
    bundle[name] = JSON.parse(
      readFileSync(join(dir, file), "utf8").replace(/^\uFEFF/, ""),
    );
  } catch (e) {
    console.error(
      file +
        " " +
        (e instanceof SyntaxError
          ? "不是有效的 JSON"
          : "无法读取，请核对目录和文件名"),
    );
    process.exitCode = 1;
  }
}
if (!process.exitCode) {
  const check = BundleSchema.safeParse(bundle);
  if (!check.success) {
    for (const problem of check.error.issues) {
      const [file, ...path] = problem.path;
      console.error(
        (file ? file + ".json " + path.join(".") : "跨文件引用") +
          " · " +
          problem.message,
      );
    }
    process.exitCode = 1;
  } else {
    const { messages, assets, topics, script, result } = check.data;
    console.log(
      "交接通过 · " +
        messages.source.mode +
        " · " +
        messages.items.length +
        " 条消息 · " +
        assets.items.length +
        " 组素材 · " +
        topics.items.length +
        " 个选题 · " +
        script.scenes.length +
        " 幕 · V" +
        script.version +
        " · " +
        result.status,
    );
  }
}
