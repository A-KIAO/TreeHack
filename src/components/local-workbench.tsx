"use client";
import type { Workspace } from "@/contracts";
import { Workbench } from "./workbench";
import { GuideProvider } from "./onboarding";
import { RewriteButton } from "./rewrite-button";
import { ConnectedVideo } from "../modules/video/connected";
import { Creator, Review } from "../modules/creation/creator";
import { Lookup } from "../modules/assets/lookup";
import { ImportPanel } from "../modules/assets/import-panel";
import { WorkLibrary, RecentWorks } from "../modules/video/library";
import "./tools.css";
import "../modules/assets/lookup.css";
import "../modules/video/library.css";
import "./onboarding.css";
export function LocalWorkbench({ initial }: { initial: Workspace }) {
  return (
    <GuideProvider initial={initial}>
      <Studio initial={initial} />
    </GuideProvider>
  );
}

function Studio({ initial }: { initial: Workspace }) {
  return (
    <Workbench
      initial={initial}
      lookup={Lookup}
      help={
        <div className="local-guide">
          <h3>先做一条示例视频</h3>
          <p>
            首页点「用示例做视频」。在视频中心选择风格后，点「预览分镜」核对当前脚本的文字和时长，再点「生成视频」。风格示例使用固定文案。试做无需密钥。
          </p>
          <h3>换成自己的素材</h3>
          <p>
            从工作台点「导入自己的素材」，选择已获授权、已脱敏的文件，核对后再导入。在素材上点「选题创作」，依次选择「离线试作」「套用五幕模板」，核对原话并勾选确认，点「采纳并保存」。
          </p>
          <p>
            改稿后点「保存草稿」，按提示复审当前版本。只有主动使用 AI
            功能才需要个人密钥，请先确认发送内容和费用。
          </p>
          <h3>找回作品和原话</h3>
          <p>
            生成完成后，点「查看本条作品」回看视频、核对原话或下载文件。重新生成会在「作品库」里保留两条记录。「发布中心」只整理文案，发布需自行操作。按
            Ctrl+K 或 ⌘K 可检索本机已导入的原话。
          </p>
          <h3>退出和重新打开</h3>
          <p>
            等视频存入作品库，再回到启动窗口按回车退出。下次从同一个解压目录双击「启动拾句.cmd」（Windows）或「启动拾句.command」（Mac）。浏览器没有自动打开时，复制启动窗口显示的本机网址。
          </p>
        </div>
      }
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
      profile="我的工作台"
    />
  );
}
