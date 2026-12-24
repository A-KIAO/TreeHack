"use client";
import type { Workspace } from "@/contracts";
import { Workbench } from "./workbench";
import { RewriteButton } from "./rewrite-button";
import { ConnectedVideo } from "../modules/video/connected";
import { Creator, Review } from "../modules/creation/creator";
import { Lookup } from "../modules/assets/lookup";
import { ImportPanel } from "../modules/assets/import-panel";
import { WorkLibrary, RecentWorks } from "../modules/video/library";
import "./tools.css";
import "../modules/assets/lookup.css";
import "../modules/video/library.css";
export function LocalWorkbench({ initial }: { initial: Workspace }) {
  return (
    <Workbench
      initial={initial}
      lookup={Lookup}
      helpText="在社群接入中导入授权的微信明文文件或两份素材 JSON。按 Ctrl+K 搜索原话，切到「全部已导入」查找早前的记录。点讨论摘要的卡片可核对上下文。在智能选题中选择素材后，可离线试作或用自己的 API Key 生成选题和脚本。创作案例提供课程节选。采纳后可改稿，新版本需复审后再渲染。成片自动保存在本机作品库，可回看原稿与出处，再到发布中心整理文案和下载文件。发布前请另行确认素材授权。"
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
      recent={(go) => <RecentWorks go={go} />}
      library={(section, task, go, dirty) => (
        <WorkLibrary key={section} {...{ section, task, go, dirty }} />
      )}
      videoPage={(data, edit, inspect, change, go) => (
        <ConnectedVideo
          key={data.script.id + "-" + data.script.version}
          {...{ data, edit, inspect, change, go }}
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
