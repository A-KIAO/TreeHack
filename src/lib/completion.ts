import { providers, type Provider } from "./ai-input.ts";
import { LocalError } from "./local-api.ts";
const errors: Record<number, string> = {
  401: "密钥无效，请核实所选平台和 API Key。",
  402: "账户余额不足。",
  403: "此密钥或账户无法使用所选模型。",
  429: "请求过于频繁，请稍后重试。",
  400: "模型未接受本次请求，请检查文本长度。",
};

export async function complete(
  key: string,
  provider: Provider,
  instruction: string,
  content: string,
  send: typeof fetch = fetch,
) {
  const { model, platform } = providers[provider];
  const endpoint =
    provider === "qwen"
      ? "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions"
      : "https://api.deepseek.com/chat/completions";
  if (!/^[!-~]{10,256}$/.test(key))
    throw new LocalError("请输入有效的 API Key。");

  if (content.includes(key) || content.length > 14000)
    throw new LocalError("请检查分镜内容，移除敏感信息或缩短文本。");
  const started = Date.now();
  let response: Response;
  try {
    response = await send(endpoint, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model,
        ...(provider === "qwen"
          ? { enable_thinking: false }
          : { thinking: { type: "disabled" } }),
        stream: false,
        max_tokens: 3200,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: instruction,
          },
          { role: "user", content },
        ],
      }),
    });
  } catch {
    throw new LocalError(
      "无法连接" + platform + "或请求超时，请检查网络。",
      502,
    );
  }
  if (!response.ok)
    throw new LocalError(
      errors[response.status] ?? platform + " 暂时不可用，请稍后再试。",
      errors[response.status] ? response.status : 502,
    );

  try {
    const answer = await response.json();
    const choice = answer.choices[0];
    const result = choice.message.content;
    if (
      choice.finish_reason !== "stop" ||
      typeof result !== "string" ||
      result.includes(key)
    )
      throw Error();
    const value: unknown = JSON.parse(result);
    if (JSON.stringify(value).includes(key)) throw Error();
    const used = answer.usage?.total_tokens;
    return {
      value,
      tokens: Number.isSafeInteger(used) && used >= 0 ? (used as number) : null,
      elapsedMs: Date.now() - started,
      model,
    };
  } catch {
    throw new LocalError("模型返回的分镜或选题格式无效，原稿未修改。", 502);
  }
}
