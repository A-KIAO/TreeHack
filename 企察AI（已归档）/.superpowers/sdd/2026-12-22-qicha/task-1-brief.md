### Task 1: 诊断引擎

新增 web/diagnosis.js 和 tests/diagnosis.test.js。浏览器 globalThis.Qicha 与 CommonJS 导出同一对象。不可依赖网络、框架或 DOM。仅实现分析逻辑。项目根已存在文件导航，新增文件时同一补丁中登记用途。

- [ ] 先写 Node 测试，再运行 `node --test tests/diagnosis.test.js`，确认因功能缺失失败。覆盖下例、题面中“客服每天花两小时回答重复问题，运营每周花四小时汇总报表。知识库已经审核，报表数据也能导出。这周只能试一个项目。”及缺工时、无关文本、空白、否定、供应链新输入。
```js
const text = '客服每天花 2 小时反复回答退换货和物流问题，常见问题知识库已审核。运营每周花 4 小时从后台导出订单，手工汇总销售周报。销售同事每次开完会都要花 30 分钟手写会议纪要，整理待办。'
assert.deepEqual(analyze(text).items.map(i=>i.id), ['support','report','meeting'])
assert.equal(analyze(text+'本月不允许系统直接回复客户。').items[0].id,'report')
assert.equal(analyze('仓库每天要手工核对送货单和采购订单。').items[0].id,'orders')
assert.equal(analyze('今天晴天。').items.length, 0)
```
- [ ] 实现 `Qicha.analyze(text)`，返回 `{items}`，按见效速度和实施难度排序，准备度、工作量和风险参与。每项必须提供 `{id,title,reason,speed,difficulty,quotes,workload,scope,checks,questions}`。id 取 support/report/meeting/orders/leads/content/finance/knowledge，至少支持前六类。title 为简短中文项目名，首例 support 用“客服常见问题自动答复”，report 用“销售周报自动汇总”。reason 为一两句具体中文理由，建议不超过 54 字。speed 取 快、适中、慢，difficulty 取 低、中、高。quotes 为非空原文片段字符串数组，直接可在输入中 indexOf，包含影响判断的事实或限制。workload 为含原始周期及工时的字符串或“待核实”。scope 为明确边界的中文字符串，checks 为具体可执行验收字符串数组，questions 为追问字符串数组。禁自动回复时转成只生成草稿并引用限制，明确人工复核。不得臆造工时、节省额或已获权限。未匹配返回空数组。
```js
const api = { analyze }
if (typeof module !== 'undefined') module.exports = api
else globalThis.Qicha = api
```
- [ ] 再运行上述测试并自查长输入、缺证据、否定语句和无关内容。记录结果。非 Git 工程保留文件与验证记录。


