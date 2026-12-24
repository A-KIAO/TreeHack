import { Check, CircleCheck, TriangleAlert } from "lucide-react";
import { themeNames, themes, type Settings, type Review } from "./styles";

export function RenderOptions({
  settings,
  disabled,
  update,
}: {
  settings: Settings;
  disabled: boolean;
  update: (patch: Partial<Settings>) => void;
}) {
  return (
    <fieldset disabled={disabled} className="motion-options">
      <legend>视频风格</legend>
      <div className="motion-grid">
        {themes.map((theme) => (
          <button
            type="button"
            key={theme}
            className="motion-style"
            onClick={() => update({ theme })}
            aria-pressed={settings.theme === theme}
          >
            <img
              width={360}
              height={640}
              src={"/video-styles/" + theme + ".webp"}
              alt=""
            />
            <span>{themeNames[theme]}</span>
            {theme === settings.theme && <Check aria-hidden size={15} />}
          </button>
        ))}
      </div>
      <div className="motion-row">
        <fieldset className="display-choices">
          <legend>输出清晰度</legend>
          {(["720p", "1080p"] as const).map((resolution) => (
            <label key={resolution}>
              <input
                type="radio"
                name="motion-size"
                checked={settings.resolution === resolution}
                onChange={() => update({ resolution })}
              />
              {resolution === "720p" ? "720p 快速" : "1080p 高清"}
            </label>
          ))}
        </fieldset>
        <fieldset className="display-choices">
          <legend>声音</legend>
          <label>
            <input
              type="checkbox"
              checked={settings.bgm}
              onChange={(e) => update({ bgm: e.target.checked })}
            />
            背景音乐
          </label>
          <label className="muted" title="配音和字幕同步尚未通过验证">
            <input type="checkbox" checked={false} disabled />
            AI 配音暂未开放
          </label>
        </fieldset>
      </div>
    </fieldset>
  );
}

export function MotionReview({
  settings,
  review,
  video,
}: {
  settings?: Settings;
  review?: Review;
  video: string;
}) {
  if (!review || !settings) return null;
  const url = video.replace(/video\.mp4$/, "contact_sheet.png");
  const warn = review.status === "warn";
  return (
    <div className="motion-review">
      <p>
        本条成片 · {themeNames[settings.theme]} · {settings.resolution} ·{" "}
        {settings.bgm ? "有配乐" : "静音"}
      </p>
      <p className={warn ? "motion-warn" : "motion-pass"}>
        {warn ? <TriangleAlert size={16} /> : <CircleCheck size={16} />}
        {warn
          ? "可能静止，请复看总览中的 " +
            review.static_shots
              .map((i) => "#" + String(i).padStart(2, "0"))
              .join("、")
          : review.shots_checked + " 个镜头已抽检，未发现静止画面"}
      </p>
      <details>
        <summary>
          <span>分镜总览</span>
        </summary>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label="在新窗口打开分镜总览"
        >
          <img loading="lazy" src={url} alt="按时间顺序排列的分镜截图" />
        </a>
        <a className="link" download href={url + "?download=1"}>
          下载分镜总览
        </a>
      </details>
    </div>
  );
}
