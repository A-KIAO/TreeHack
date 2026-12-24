type Source = { mode: string; platform: string };

export function sourceLabel(source: Source) {
  if (source.platform === "shiju_excerpt") return "课程节选";
  if (source.platform === "wechat-reader") return "微信读取";
  if (source.mode === "mock") return "模拟数据";
  if (source.mode === "sync") return "微信读取";
  return "文件导入";
}

export function sourceDetail(source: Source) {
  if (source.platform === "shiju_excerpt")
    return "课程节选与编导设问，未读取社群历史。";
  if (source.platform === "wechat-reader")
    return "wechat-reader 授权读取的历史；已做初步脱敏，原消息编号仍可在本机读取器回查。";
  if (source.mode === "mock") return "演示用模拟数据，未连接真实社群。";
  return "本机文件导入；请在确认前核对来源、授权和脱敏。";
}
