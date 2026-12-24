/**
 * 同一浏览器标签页内复用模型 API Key。只写 sessionStorage：关闭标签页自动清除，
 * 不写 localStorage、工作台数据库、草稿或导出文件。不提供跨标签或跨浏览器共享。
 */
const PREFIX = "shiju:model-key:";

function session() {
  if (typeof window === "undefined") return undefined;
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

export function loadProviderKey(provider: string) {
  try {
    return session()?.getItem(PREFIX + provider) ?? "";
  } catch {
    return "";
  }
}

export function rememberProviderKey(provider: string, value: string) {
  try {
    const key = value.trim();
    if (key) session()?.setItem(PREFIX + provider, key);
    else session()?.removeItem(PREFIX + provider);
  } catch {
    /* 浏览器禁用存储时，当前组件状态仍可在本页使用。 */
  }
}

export function forgetProviderKey(provider: string) {
  try {
    session()?.removeItem(PREFIX + provider);
  } catch {
    /* 无须处理：当前输入框仍由调用者清空。 */
  }
}
