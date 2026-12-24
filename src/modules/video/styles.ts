export const themes = [
  "porcelain",
  "cosmos",
  "signal",
  "paper_monograph",
  "vertical_scroll",
  "swiss_archive",
] as const;
export type Settings = {
  theme: (typeof themes)[number];
  resolution: "720p" | "1080p";
  bgm: boolean;
};
export const themeNames: Record<Settings["theme"], string> = {
  porcelain: "瓷白",
  cosmos: "星尘",
  signal: "信号",
  paper_monograph: "纸墨",
  vertical_scroll: "竖卷",
  swiss_archive: "档案",
};
export const defaults: Settings = {
  theme: "porcelain",
  resolution: "720p",
  bgm: true,
};
export type Review = {
  status: "pass" | "warn";
  shots_checked: number;
  static_shots: number[];
};
