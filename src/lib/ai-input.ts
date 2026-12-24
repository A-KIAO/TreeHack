import type { Script } from "../contracts/index.ts";
export const styles = {
  concise: "精简表达",
  spoken: "自然口播",
  action: "突出操作步骤",
} as const;
export type Style = keyof typeof styles;
export const providers = {
  deepseek: {
    name: "DeepSeek Flash",
    model: "deepseek-flash",
    platform: "DeepSeek",
  },
  qwen: {
    name: "千问 Plus",
    model: "qwen-plus",
    platform: "阿里云百炼（北京）",
  },
} as const;
export type Provider = keyof typeof providers;
export const mask = (value: string) =>
  value
    .replace(/[\w.+-]+@[\w.-]+\.[A-Za-z]+/g, "[邮箱]")
    .replace(/(?:\+?86[- ]?)?1[3-9]\d(?:[- ]?\d){8}/g, "[手机号]")
    .replace(/(?:sk-[A-Za-z0-9_-]{8,}|\b\d{15,18}[Xx]?\b)/g, "[已隐藏]");
// 分镜号从 1 开始，过滤后仍沿用保存版本中的原序号。
export type RewriteScope = number | "all";
export function brief(script: Script, scope: RewriteScope) {
  return script.scenes.flatMap(({ kind, caption, narration }, i) =>
    kind === "quote" || (scope !== "all" && scope !== i + 1)
      ? []
      : [
          {
            n: i + 1,
            kind,
            caption: mask(caption),
            narration: mask(narration),
          },
        ],
  );
}
