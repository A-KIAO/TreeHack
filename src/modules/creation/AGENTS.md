# C · 金穗流光 · 选题与脚本

- 负责 `src/modules/creation/` 中的选题和分镜逻辑、编辑界面。保留 Topics、Editor 的外部参数。服务端创作函数放在自己的模块，由 Kiao 将其接到工作台。
- 从 `mocks/assets.json` 开始，对照 `mocks/topics.json`、`mocks/script.json`。TopicsSchema、ScriptSchema、parseBundle 见 `src/contracts/index.ts`。不用等待 B 接入。
- 每个选题至少有一个有效素材 ID。步骤、结论等改写要列 sourceIds。quote 的画面和旁白等于同一条讲师原话，且该原话属于当前选题。多素材选题不能引用其他卡片的插话。
- 先跑通一个题目到五幕分镜。与 D 使用 title、question、quote、steps、ending，新增类型需通知 A、D。脚本保存后由 A 管理版本。
- 输出推荐理由、讲师原话对照和一份可供 D 读取的脚本。模型请求只用脱敏材料，在服务端执行。验证虚构直引被拒绝，运行 npm run check。
