const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { analyze } = require('../web/diagnosis.js')

const text = '本段包含与试点无关的内部备注。客服每天花 2 小时反复回答退换货问题，常见问题知识库已审核。运营每周花 4 小时从后台导出订单，手工汇总销售周报。本月不允许系统直接回复客户。'
const source = '自制模拟访谈，仅用于演示'
const sample = { text, items: analyze(text).items, change: '本轮因对外回复受限，首选调整为销售周报。' }

test('报告为推断出的项目标注来源，规则直接匹配的条目不受影响', () => {
  const { format } = require('../web/report.js')
  const items = [{ ...sample.items[0], inferred: true }, sample.items[1]]
  const report = format({ ...sample, items }, source)
  assert.match(report, /1\. 销售周报自动汇总[^\n]*分类推断/)
  assert.doesNotMatch(report, /2\. 客服答复草稿[^\n]*分类推断/)
})

test('按诊断顺序展示首选和理由，并注明来源与估计的口径', () => {
  const { format } = require('../web/report.js')
  const report = format(sample, source)
  assert.match(report, /企察 AI.*报告/)
  assert.ok(report.includes(source))
  assert.match(report, /首选[^\n]*销售周报自动汇总/)
  assert.match(report, /依据[^\n]*数据导出/)
  assert.ok(report.includes(sample.change))
  assert.match(report, /1[.、] 销售周报自动汇总[\s\S]*2[.、] 客服答复草稿/)
  assert.match(report, /本地规则/)
  assert.match(report, /估计[\s\S]*已实现收益/)
})

test('呈现待核验的试点细节，并只披露访谈中相关的原文片段', () => {
  const { format } = require('../web/report.js')
  const report = format(sample, source)
  assert.match(report, /见效[^\n]*快[^\n]*难度[^\n]*低/)
  assert.match(report, /现投入[^\n]*每周4 小时/)
  assert.match(report, /原文[\s\S]*手工汇总销售周报/)
  assert.ok(report.includes('本月不允许系统直接回复客户'))
  assert.match(report, /试点范围[^\n]*已结算周期/)
  assert.match(report, /验收[\s\S]*逐列核对总额和分组小计/)
  assert.match(report, /追问[\s\S]*按哪个字段去重/)
  assert.doesNotMatch(report, /与试点无关的内部备注/)
})

test('不把来源中不存在的旧片段当作原文引用', () => {
  const { format } = require('../web/report.js')
  const report = format({ ...sample, text: '运营手工汇总销售周报。' }, source)
  assert.ok(report.includes('手工汇总销售周报'))
  assert.doesNotMatch(report, /本月不允许系统直接回复客户/)
})

test('没有匹配项或对比变化时，报告保留来源并说明当前结果', () => {
  const { format } = require('../web/report.js')
  const report = format({ text: '待讨论事项。', items: [], change: '' }, '用户输入的访谈')
  assert.match(report, /用户输入的访谈/)
  assert.match(report, /未识别到.*机会/)
  assert.doesNotMatch(report, /待讨论事项|undefined/)
})

test('普通浏览器脚本暴露与 CommonJS 一致的纯文本输出', () => {
  const browser = {}
  const path = require.resolve('../web/report.js')
  vm.runInNewContext(fs.readFileSync(path, 'utf8'), browser)
  assert.equal(browser.QichaReport.format(sample, source), require(path).format(sample, source))
})
