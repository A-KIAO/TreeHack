# SDD ledger — plan: docs/superpowers/plans/2026-12-22-qicha.md
| 范围 | 复核 | 结果 |
|---|---|---|
| 1 | 本地纯函数、约束样例和测试文件 | 输入输出一致，需真实原话 |
| 2 | HTML 及浏览器测试 | DOM 行为和导出一致 |
| 1/2 | Qicha.analyze(text).items | 字段类型、枚举及来源一致 |
Git 不适用。PowerShell 分离简报并以新增文件差异复核。控制端负责交互整合与端到端实测。
Task 1: in progress
Task 1: diagnosis 17 条测试通过，engine_review 复核中。Task 2: 工作台按稳定 API 集成，报告逻辑独立验证。
Task 1: fix round 1/5 (6 addressed, 0 open)
Task 1: complete (review clean)
| 3 | 自制文本分类训练与测试集隔离 | 未命中规则时允许放弃 |
| 1/3 | 纯函数保持原接口 | 按需增加 inferred 标记 |
| 2/3 | 页面与报告显示推断来源 | 检查脚本顺序与原文 |
Task 3: in progress
Task 2: fix round 1/5 (2 addressed, 0 open)
Task 2: complete (review clean)
Task 3: fix round 1/5 (3 addressed, 1 open — 审批条件与岗位同句吞掉任务)
