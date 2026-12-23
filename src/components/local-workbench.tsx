"use client";
import type { Workspace } from "@/contracts";
import { Workbench } from "./workbench";
import { RewriteButton } from "./rewrite-button";
import { ConnectedVideo } from "../modules/video/connected";
import { Creator, Review } from "../modules/creation/creator";
import { ImportPanel } from "../modules/assets/import-panel";
import "./tools.css";
export function LocalWorkbench({ initial }: { initial: Workspace }) {
  return (
    <Workbench
      initial={initial}
      helpText="在社群接入中导入授权的微信明文文件或两份素材 JSON。在智能选题中选择素材后，可离线试作或用自己的 API Key 生成选题和脚本。创作案例提供课程节选。采纳后可改稿，新版本需复审后再渲染。"
      imports={(select) => <ImportPanel onSelect={select} />}
      creator={(data, filter, done, switchSource) => (
        <Creator
          assets={data.assets.items}
          batchId={data.batchId}
          {...{ filter, done, switchSource }}
        />
      )}
      review={(data, disabled, done) => (
        <Review {...{ data, disabled, done }} />
      )}
      rewriteButton={(script, disabled, apply) => (
        <RewriteButton {...{ script, disabled, apply }} />
      )}
      videoPage={(data, edit, inspect, change) => (
        <ConnectedVideo
          key={data.script.id + "-" + data.script.version}
          {...{ data, edit, inspect, change }}
        />
      )}
      updateDraft={async (input) => {
        const response = await fetch("/api/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const reply = await response.json();
        if (!response.ok) throw new Error(reply.error || "操作失败，请重试");
        return reply;
      }}
      profile="Kiao"
    />
  );
}
