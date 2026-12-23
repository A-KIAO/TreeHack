import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("交接校验检查五份样例，区分文件格式与跨文件引用问题", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "shiju-handoff-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  cpSync("mocks", dir, { recursive: true });
  function check() {
    return spawnSync(process.execPath, ["scripts/check-handoff.mjs", dir], {
      encoding: "utf8",
    });
  }
  assert.equal(check().status, 0);
  const target = join(dir, "result.json");
  const result = JSON.parse(readFileSync(target, "utf8"));
  writeFileSync(target, JSON.stringify({ ...result, scriptVersion: 19 }));
  const wrong = check();
  assert.equal(wrong.status, 1);
  assert.match(wrong.stderr, /版本/);
  writeFileSync(target, "{");
  const bad = check();
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /result.json/);
});
