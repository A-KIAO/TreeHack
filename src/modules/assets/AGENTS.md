# B · 叽咕叽咕 · 社群接入与内容资产

- 负责 `src/modules/assets/` 中的平台读取、清洗、素材库和原话查看。保留 `Connection`、`Library`、`Sources`、`Messages` 的调用方式。授权状态和全局同步按钮与 Kiao 对接。
- 先读 `mocks/messages.json` 和 `mocks/assets.json`，使用 `src/contracts/index.ts` 中的 MessagesSchema、AssetsSchema。单次交接限定一个来源群。B 向 C 交付可单独读取的 question、answers 和 contextIds。
- 先用样例验证 m02、m04、m05 组成一组，插话 m03 不算回答，m01 不进入素材。重复采集以平台、群、消息编号联合判重。无依据的配对标记待核对，不写入确认素材。
- 优先验证接入前就存在的已知问答。向 Kiao 报告授权方式、实际可读时间段、重复同步及错误状态。模拟、导入、真实同步分开标记。
- 只在获准的范围处理群聊。给模型和前端的内容须脱敏。真实原文、授权密钥和导出文件不能放进 Git 或公开目录。
- 在自己的模块内补测试并运行根目录的 npm run check。修改公共协议先发样例给 A 和 C。
