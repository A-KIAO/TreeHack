import { ArrowLeft, Download, Film, Clapperboard } from "lucide-react";
import { Heading, download } from "@/components/ui";
import type { Workspace } from "@/contracts";

const labels = {
  idle: "等待渲染",
  queued: "排队中",
  rendering: "渲染中",
  failed: "渲染失败",
  succeeded: "已完成",
};
export function Video({
  data,
  edit,
  inspect,
}: {
  data: Workspace;
  edit: () => void;
  inspect: () => void;
}) {
  const { script, result, topics } = data;
  return (
    <>
      <Heading
        title="视频中心"
        detail="在这里核对即将交给视频模块的脚本与任务状态。"
      />
      <section className="card pad render-layout">
        <div className="poster">
          <Clapperboard size={62} strokeWidth={1.4} />
          <span>9:16 · 竖屏</span>
        </div>
        <div className="flex flex-col items-start gap-4">
          <span className="tag">
            <Film />
            {labels[result.status]}
          </span>
          <h2>{topics.items.find((t) => t.id === script.topicId)?.title}</h2>
          <p className="muted">
            {script.scenes.length} 个分镜 · 脚本 V{result.scriptVersion} ·{" "}
            {result.progress}%
          </p>
          <p>
            {result.error ??
              (result.status === "idle"
                ? "当前为联调环境，尚未连接视频渲染器。可以导出本版脚本，交给视频模块测试。"
                : "任务状态来自当前版本的渲染结果。")}
          </p>
          <ol className="scene-list">
            {script.scenes.map((s, i) => (
              <li key={s.id}>
                <span>{i + 1}</span>
                {s.caption}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-3">
            <button
              className="primary"
              onClick={() => download("script", script)}
            >
              <Download /> 导出脚本
            </button>
            <button className="secondary" onClick={edit}>
              <ArrowLeft /> 编辑脚本
            </button>
            <button className="plain" onClick={inspect}>
              查看原话
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
