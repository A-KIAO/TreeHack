# D · 木苏 · 代码视频与交付

- 负责 `src/modules/video/` 中的渲染、状态反馈、视频预览和发布物料。保留 Video 组件对外接口。渲染器在服务端或单独进程运行，避免在客户端导入 Node 模块。
- 首先用 `mocks/script.json` 联调，按 `src/contracts/index.ts` 的 ScriptSchema 与 ResultSchema 校验。视频状态样例见 `mocks/result.json`。无需等待模型调用。
- 按 title、question、quote、steps、ending 消费分镜。与 C 核对旁白、字幕、直引和原话编号。首条建议使用一种竖屏模板，核对中文字体及音画同步。
- 所有任务回传 scriptId 和 scriptVersion。仅在 MP4、封面及发布单都可用时报告 succeeded，失败需给出原因。旧版本结果不得覆盖改稿后的任务。
- 只用获授权素材，测试中不要触发真实计费或发布。准备一次成功和失败记录、制作耗时及版本信息，交给 Kiao 联调。运行 npm run check。
