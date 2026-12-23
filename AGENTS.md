# 树成林 AI 学习营黑客松

- 比赛规则、赛道名称和交付要求以[主办方飞书赛题](https://xvvpm3mjicz.feishu.cn/docx/Wz1xdQuq3oPcTDxJvDAcKzVin9b)及后续正式通知为准。参赛选择以用户确认结果为准。
- 评估作品时同时检查 72 小时内的可交付范围，以及路演后评委能否独立换样例再试。演示数据标明来源，模拟结果与真实试用结果分开记录。
- 交接时在 `HandOff.md` 区分候选与已选赛道，记录尚未验证的关键依赖。文件导航见 `项目架构与文件目录.md`。

## 团队协作资料

- `协作模式及方案/` 存放团队原始方案与协作截图。参照飞书[分工与路演方案](https://exymrfau5i2.feishu.cn/wiki/GF0owwK1oiBiTLk5D0acMEWBnUb?from=from_copylink)和[落地执行方案](https://exymrfau5i2.feishu.cn/wiki/Yb2TwB3TsiBLnxkgOMucfXXBnWc?from=from_copylink)核对范围。文档中的 A–E 是岗位，实际认领以团队确认的分工为准。
- 群聊采集、处理与演示遵守授权范围。给模型的内容先脱敏，保留可供授权人员核对的原话与来源。将导入样例、接收新消息与实测读到历史消息分开记录。

## 赛道五内容工作台

- 根目录是唯一开发入口。队友按模块交付文件，由 Kiao 校验后逐个集成。无需 Git 操作，不要整包覆盖主工程。修改前看 `README.md`、`docs/接口联调.md` 和对应模块的 `AGENTS.md`。使用 Node 24 和 npm ci。
- A 维护 `src/app/`、`src/components/`、`src/lib/`、`src/contracts/`、`mocks/` 和依赖。B、C、D 分别在 `src/modules/assets/`、`src/modules/creation/`、`src/modules/video/` 开发。E 的路演独立放在 `presentation/`。
- 字段和版本以 `src/contracts/index.ts` 为准。跨模块变动先与上下游对齐，再同步更新契约、五份相关样例和回归测试。直引须与原话一致，引用不能越过选题范围，成片必须匹配脚本 ID 与版本。
- 本地 SQLite 与真实凭据不入库。前端只展示可公开的模拟或脱敏数据。真实模型调用放在服务端，渲染失败或未接入时保留状态说明。
- 先运行 `npm run check` 和 `npm run check:handoff`，涉及页面或集成时再运行 `npm run build`、`npm run test:browser`。涉及静态预览时运行 `npm run test:preview`。工作台当前只面向本机单人调试，未经鉴权审查勿暴露到公网。

## 本地资料边界

- 本机归档和个人参赛材料只在本地保留，不改动、不纳入 Git、交接包、测试或构建。打包时逐项选择工作台所需的文件，勿打包整个比赛目录。
