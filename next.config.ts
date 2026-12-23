import type { NextConfig } from "next";

const config: NextConfig = {
  // Keep the team's shared AGENTS.md unchanged when a teammate starts Next.
  agentRules: false,
  experimental: { agentUpgrade: false },
  devIndicators: false,
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
};
export default config;
