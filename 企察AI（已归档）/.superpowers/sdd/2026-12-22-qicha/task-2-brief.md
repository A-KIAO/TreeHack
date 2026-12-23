### Task 2: 本地工作台与浏览器验收

创建 web/index.html、web/style.css、web/app.js、web/chart.svg 和 tests/browser.cjs。使用任务一的 Qicha.analyze。浏览器自行读取文件并下载，无服务端。

- [ ] 在页面实现前运行 `node tests/browser.cjs`，验证缺少工作台时失败。用 Chrome 检查实际 DOM 和下载。
```js
assert.equal(await evaluate('document.querySelectorAll("[data-item]").length'),3)
assert.equal(await evaluate('document.body.scrollWidth <= innerWidth'),true)
```
- [ ] 左栏用 textarea、文件输入和样例选择，右栏用推荐摘要与机会清单。用 dialog 查看证据、试点范围、验收和追问。变更后禁用旧报告、复算并比较。提供可复制的脱敏访谈整理指令。
```js
const result = Qicha.analyze(text)
const start = text.indexOf(quote)
if (start >= 0) editor.setSelectionRange(start, start + quote.length)
```
- [ ] 下载纯文本报告，校验真实文件中的首选、证据和验收。运行 `node --test tests/diagnosis.test.js` 和 `node tests/browser.cjs`，保存桌面与移动截图到 outputs/，验证作品包离线打开并更新交接。


工作台交互归控制端。在 Task 2 中独立负责报告文件生成及其单元测试，HTML 载入和调用归控制端。只建 web/report.js 与 tests/report.test.js，创建时同一补丁更新根文件导航，非 Git 项目。浏览器与 Node 原生，无外部请求。

输入方式 globalThis.QichaReport.format(report, source) 或 require('../web/report.js').format(report,source)，返回纯文本 string，供 Blob 下载为 .txt。report 是 {text, items, change}，text 是访谈，items 是 Qicha.analyze(text).items，change 是对比变化说明（可为空）。source 是完整的来源标注文案，包含自制模拟或用户输入的说明。只引用匹配到的必要片段，勿附完整访谈。含中文标题、来源、首选和依据、变化、优先顺序、见效与难度、原文、现投入、试点范围、建议验收步骤及追问，清楚标注本地规则与估计、任何数字非已实现收益。控制文字量、减少重复，能直接给业务负责人阅读。只做报告纯函数，先写并验证失败用例，再实现，最后 node --test tests/report.test.js 和语法检查，报告写 task-2-report.md。不得创建子代理。
