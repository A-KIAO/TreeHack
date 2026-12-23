const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { analyze } = require('../web/diagnosis.js')

const sample = '客服每天花 2 小时反复回答退换货和物流问题，常见问题知识库已审核。运营每周花 4 小时从后台导出订单，手工汇总销售周报。销售同事每次开完会都要花 30 分钟手写会议纪要，整理待办。'
const prompt = '客服每天花两小时回答重复问题，运营每周花四小时汇总报表。知识库已经审核，报表数据也能导出。这周只能试一个项目。'

test('无 DOM 和网络的浏览器脚本与 Node 提供相同的诊断接口', () => {
  const path = __dirname + '/../web/diagnosis.js'
  const browser = {}
  vm.runInNewContext(fs.readFileSync(path, 'utf8'), browser)
  assert.equal(typeof browser.Qicha?.analyze, 'function')
  assert.equal(JSON.stringify(browser.Qicha.analyze(sample)), JSON.stringify(analyze(sample)))
})

const ids = text => analyze(text).items.map(item => item.id)

for (const limit of ['自动答复要老板批准', '自动回复未获授权']) {
  test('审批或未授权优先于已审核的知识库 ' + limit, () => {
    const [item] = analyze('客服每天花3小时回复客户咨询。知识库已审核。' + limit + '。').items
    assert.match(item.title, /草稿/)
    assert.ok(item.quotes.includes(limit))
    assert.equal(item.workload, '每天3小时')
  })
}

for (const limit of ['报表导出权限尚未获批', '报表导出待审批', '报表是否能导出', '报表也许可以导出', '报表导出格式是表格']) {
  test('导出条件不明确时不能提速 ' + limit, () => {
    const { items } = analyze('运营手工汇总报表。' + limit + '。每周花三小时写文案。')
    assert.deepEqual(items.map(x => x.id), ['content', 'report'])
    assert.notEqual(items[1].speed, '快')
    assert.ok(items[1].quotes.includes(limit))
  })
}

test('待审批优先于此前可以导出的记录', () => {
  const [item] = analyze('手工汇总报表。报表可以导出。报表导出权限待审批。').items
  assert.equal(item.speed, '慢')
})

test('并列工作不借用另一项的周期和工时', () => {
  const { items } = analyze('客服每天回答重复问题并且运营每周花4小时汇总报表。')
  assert.deepEqual(items.map(x => [x.id, x.workload]), [['report', '每周4小时'], ['support', '待核实']])
})

test('同分时按工作首次出现的顺序保留推断与直接证据', () => {
  const inferred = '运营每周都得把好几张表拼成一张发给老板。'
  assert.deepEqual(ids(inferred + '每周写文案。'), ['report', 'content'])
  const { items } = analyze(inferred + '每周写文案。每周汇总报表。')
  assert.deepEqual(items.map(x => x.id), ['report', 'content'])
  assert.deepEqual(items[0].quotes, ['每周汇总报表'])
})

for (const [text, limit] of [
  ['客服每天回答重复问题。自动回复已被禁止。', '自动回复已被禁止'],
  ['客服每天回答重复问题但禁止自动回复。', '禁止自动回复']
]) {
  test('禁令保留实际任务并只推荐人工复核的草稿 · ' + text, () => {
    const { items } = analyze(text)
    assert.deepEqual(items.map(item => item.id), ['support'])
    const [item] = items
    assert.match(item.title, /草稿/)
    assert.match(item.scope, /人工复核/)
    assert.ok(item.quotes.some(quote => quote.includes(limit)))
    assert.ok(item.quotes.every(quote => text.includes(quote)))
  })
}

test('计划用于汇总的时间不能列为现投入', () => {
  const [item] = analyze('运营希望每周用两小时汇总报表。').items
  assert.equal(item.workload, '待核实')
  assert.doesNotMatch(item.reason, /现投入/)
})

test('花两小时写文案只能算作文案投入，不借给上一分句的客服', () => {
  const { items } = analyze('客服每天回答重复问题，花两小时写文案。')
  const support = items.find(item => item.id === 'support')
  assert.equal(support.workload, '待核实')
  assert.doesNotMatch(support.quotes.join(''), /写文案/)
  assert.equal(items.find(item => item.id === 'content').workload, '两小时')
})

test('审核过但未通过不能提高客服准备度', () => {
  const [item] = analyze('客服每天回答重复问题。知识库已审核但未通过。').items
  assert.notEqual(item.speed, '快')
  assert.match(item.title, /草稿/)
  assert.doesNotMatch(item.reason, /已有审核过/)
  assert.ok(item.quotes.includes('知识库已审核但未通过'))
})

test('导出权限未开通不能提高报表准备度', () => {
  const [item] = analyze('运营每周汇总报表。报表导出权限尚未开通。').items
  assert.notEqual(item.speed, '快')
  assert.match(item.reason, /受限|无权|未开通/)
  assert.ok(item.quotes.includes('报表导出权限尚未开通'))
})

test('无关信息、仅有资料、已取消的工作均不提出项目', () => {
  for (const input of [
    '今天晴天。', '  \t\n', '知识库已审核，报表数据可导出。', '客服部开会讨论旅游。', '本月不允许客服直接回复客户。',
    '客服没有重复问题。', '客服不再需要手工回复咨询。', '没有人需要整理会议纪要。',
    '我们不做周报，也不用核对采购订单。', '目前不需要整理销售线索。', '市场不写文案。'
  ]) assert.deepEqual(ids(input), [], input)
})

test('工时不可从同句的目标、等待时间、其他岗位或否定表述提取', () => {
  for (const input of [
    '客服每天回答重复问题，预计能节省两小时。', '每周汇总报表希望省下 3 小时。',
    '客服需要在 30 分钟内回复咨询。', '仓库核对送货单并不需要花两小时。',
    '员工每天花 3 小时出差。运营手工汇总报表。'
  ]) assert.equal(analyze(input).items[0]?.workload, '待核实', input)
})

test('相同周期和难度时，能区分小时数并保留原文限定', () => {
  const text = prompt.replace('每天花两小时', '每周花约 1.5 小时')
  const { items } = analyze(text)
  assert.equal(items[0].id, 'report')
  assert.match(items[1].workload, /每周.*约.*1.5 小时/)
})

test('长输入保留末尾限制，限制措辞优先于审核情况', () => {
  const text = '今天讨论工作。'.repeat(8000) + sample + '客服只能由人工回复客户。'
  const support = analyze(text).items.find(item => item.id === 'support')
  assert.match(support.title, /草稿/)
  assert.ok(support.quotes.includes('客服只能由人工回复客户'))
})

test('资料未审核时限定在草稿复核，不暗示已通过审核或已获权限', () => {
  const [item] = analyze('客服每天都在回复相同的咨询。知识库已经审核过一版，但最新话术还没审核。').items
  assert.match(item.title, /草稿/)
  assert.match(item.reason, /审核|确认/)
  assert.doesNotMatch(item.reason, /已有审核过/)
})

test('口语里的差不多不等于否定，保留模糊时长，在线时间不能当作投入', () => {
  for (const [text, expected] of [
    ['客服每天差不多要花一两个小时回复客户咨询。', '每天一两个小时'],
    ['客服每天要处理上百条咨询，花 1 小时左右。', '每天1 小时左右'],
    ['客服 24 小时在线回复咨询。', '待核实'],
    ['客服每天要花 1 到 2 小时回复咨询。', '每天1 到 2 小时']
  ]) assert.equal(analyze(text).items[0]?.workload, expected, text)
})

test('发消息和直接沟通的限制也只能给出草稿建议', () => {
  for (const limit of ['不能让机器人自己发消息', '禁止 AI 直接和客户沟通', '不允许自动向客户发消息', '禁止对客直发']) {
    const [item] = analyze('客服每天花一个半小时回答重复问题。' + limit).items
    assert.match(item.title, /草稿/, limit)
    assert.ok(item.quotes.includes(limit))
  }
})

test('供应链的导出能力与后置工时各自归属正确', () => {
  const { items } = analyze('仓库每天花 3 小时手工核对送货单和采购订单，数量差异总到月底才发现。采购订单可以导出。销售每周手工汇总销售周报，花 1 小时。')
  assert.deepEqual(items.map(item => item.id), ['orders', 'report'])
  assert.match(items[0].quotes.join(''), /采购订单可以导出/)
  assert.doesNotMatch(items[1].quotes.join(''), /采购订单可以导出/)
  assert.match(items[1].workload, /每周.*1 小时/)
})

test('从咨询中筛选线索优先，不能把咨询当作客服答复', () => {
  assert.deepEqual(ids('销售每天花 2 小时从咨询消息里筛选销售线索，重复记录很多。每次开完会都要手写会议纪要，整理待办。'), ['leads', 'meeting'])
})

test('电商访谈按可落地性排序，导出订单只是周报的准备工作', () => {
  const { items } = analyze(sample)
  assert.deepEqual(items.map(item => item.id), ['support', 'report', 'meeting'])
  assert.equal(items[0].title, '客服常见问题自动答复')
  assert.equal(items[1].title, '销售周报自动汇总')
  assert.match(items[0].workload, /每天.*2\s*小时/)
  assert.match(items[1].workload, /每周.*4\s*小时/)
  assert.match(items[2].workload, /每次.*30\s*分钟/)
  assert.match(items[0].quotes.join(''), /知识库已审核/)
  assert.match(items[1].quotes.join(''), /导出订单/)
})

test('题面中的中文工时和跨句准备条件分别归给对应任务', () => {
  const { items } = analyze(prompt)
  assert.deepEqual(items.map(item => item.id), ['support', 'report'])
  const [support, report] = items
  assert.match(support.workload, /每天.*两小时/)
  assert.match(report.workload, /每周.*四小时/)
  assert.match(support.quotes.join(''), /知识库已经审核/)
  assert.match(report.quotes.join(''), /报表数据也能导出/)
  assert.doesNotMatch(report.title, /销售|周报/)
})

test('禁止直回时周报优先，客服只留人工复核的草稿及对应原话', () => {
  for (const limit of ['本月不允许系统直接回复客户', '不能自动回复', '对外发消息必须人工审核']) {
    const text = sample + limit + '。'
    const { items } = analyze(text)
    assert.equal(items[0].id, 'report')
    const support = items.find(item => item.id === 'support')
    assert.match(support.title, /草稿/)
    assert.match(support.scope, /人工/)
    assert.ok(support.quotes.some(quote => quote.includes(limit)))
    assert.match(support.checks.join(''), /发送|外发/)
  }
})

test('已有资料优于缺资料，准备条件相同则优先解决更频繁耗时的工作', () => {
  assert.equal(ids(prompt.replace('已经审核', '尚未审核'))[0], 'report')
  assert.equal(ids(prompt.replace('每天花两小时', '每周花十分钟'))[0], 'report')
  assert.equal(ids(prompt.replace('每天花两小时', '每周花十分钟').replace('也能导出', '尚不能导出'))[0], 'support')
})

test('仓库核单无时长时追问，不能沿用上次结果或把数量当工时', () => {
  analyze(sample)
  for (const text of ['仓库每天要手工核对送货单和采购订单。', '库管每天逐笔比对 300 张入库单与采购单。']) {
    const { items } = analyze(text)
    assert.deepEqual(items.map(item => item.id), ['orders'])
    assert.equal(items[0].workload, '待核实')
    assert.match(items[0].questions.join(''), /耗时|多久|时间|工时/)
  }
})

test('区分线索整理与内容创作，拆分同句时不能借用其他岗位的时长', () => {
  const { items } = analyze('销售每天整理客户线索，市场每周花半小时写公众号文案。')
  assert.deepEqual(items.map(item => item.id).sort(), ['content', 'leads'])
  assert.equal(items.find(item => item.id === 'leads').workload, '待核实')
  assert.match(items.find(item => item.id === 'content').workload, /每周.*半小时/)
})

test('每个建议都有可定位证据、范围、验收及追问', () => {
  const text = sample + '\n仓库手工核对采购单。销售整理线索。运营写小红书文案。'
  const { items } = analyze(text)
  assert.equal(items.length, 6)
  for (const item of items) {
    assert.ok(['快', '适中', '慢'].includes(item.speed))
    assert.ok(['低', '中', '高'].includes(item.difficulty))
    assert.ok(item.title && item.scope && item.reason)
    assert.ok(item.checks.length >= 2 && item.questions.length >= 1)
    assert.ok(item.quotes.length > 0)
    for (const quote of item.quotes) assert.ok(quote.trim() && text.includes(quote))
  }
  assert.equal(new Set(items.map(item => item.scope)).size, 6)
})
