import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
export const metadata: Metadata = {
  title: "拾句 · 内容工作台",
  description: "从讲师原话到短视频脚本",
  icons: { icon: "/brand-mark.svg" },
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
