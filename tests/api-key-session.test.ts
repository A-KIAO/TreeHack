import { test } from "node:test";
import assert from "node:assert/strict";
import {
  forgetProviderKey,
  loadProviderKey,
  rememberProviderKey,
} from "../src/lib/api-key-session.ts";

test("API Key 只在当前标签页的 sessionStorage 复用，按平台区分并可以忘记", () => {
  assert.equal(loadProviderKey("deepseek"), "", "服务端渲染不得读取浏览器存储");
  const values = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
  const hadWindow = Object.hasOwn(globalThis, "window");
  const previous = (globalThis as { window?: unknown }).window;
  Object.defineProperty(globalThis, "window", {
    value: { sessionStorage },
    configurable: true,
    writable: true,
  });
  try {
    rememberProviderKey("deepseek", "  fake-key  ");
    rememberProviderKey("qwen", "qwen-key");
    assert.equal(loadProviderKey("deepseek"), "fake-key");
    assert.equal(loadProviderKey("qwen"), "qwen-key");
    rememberProviderKey("deepseek", "   ");
    assert.equal(loadProviderKey("deepseek"), "");
    assert.equal(loadProviderKey("qwen"), "qwen-key");
    forgetProviderKey("qwen");
    assert.equal(loadProviderKey("qwen"), "");
  } finally {
    if (hadWindow) {
      Object.defineProperty(globalThis, "window", {
        value: previous,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
  }
});
