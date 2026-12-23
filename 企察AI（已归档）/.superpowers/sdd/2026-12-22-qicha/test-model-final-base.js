const test = require('node:test')
const assert = require('node:assert/strict')
const { analyze } = require('../web/diagnosis.js')

// 手写模拟访谈，独立于模型训练例句。
const report = '运营每周都得把好几张表拼成一张发给老板'
const support = '小店天天有人问什么时候发货'
for (const [id, text] of [
  ['report', report],
  ['support', support],
  ['meeting', '每次散会我都得把谁负责什么记下来'],
  ['orders', '库管得逐笔查到货数量和订的差多少'],
  ['leads', '销售每天从留言里挑出想买的人'],
  ['content', '市场部每周给新品想推广标题']
]) {
  test('规则之外的口语保留原话并标注推断 ' + id, () => {
    const { items } = analyze(text + '。')
    assert.deepEqual(items.map(item => item.id), [id])
    assert.equal(items[0].inferred, true)
    assert.deepEqual(items[0].quotes, [text])
  })
}

test('推断客服工作仍遵守外发限制并提取相邻工时', () => {
  const [item] = analyze(support + '，花两小时。禁止自动回复。').items
  assert.equal(item?.workload, '天天两小时')
  assert.match(item.title, /草稿/)
  assert.deepEqual(item.quotes, [support, '花两小时', '禁止自动回复'])
})

test('直接证据优先且保持原结构，独立推断仍按工时排序', () => {
  const direct = '每周汇总报表花1小时'
  const { items } = analyze(report + '花8小时。' + direct + '。' + support + '花2小时。')
  assert.deepEqual(items.map(item => item.id), ['support', 'report'])
  assert.deepEqual(items[1], analyze(direct).items[0])
})

test('否定、权限、假设和无关场景不产生推断', () => {
  for (const text of [
    '我们已经不用再拼表了。', '现在不再把几张表拼成一张', '禁止把多张表拼成一张',
    '把多张表拼成一张需要授权', '如果每天有人问什么时候发货怎么办',
    '想学习如何把几张表拼成一张', '天天有人问天气怎么样', '每周想去买新品',
    '我们经常开会', '老板想了解人工智能', '每次到货数量很多', '张表'.repeat(5000)
  ]) assert.deepEqual(analyze(text).items, [], text.slice(0, 30))
})

test('已停用、仅设想或动作被否定时放弃推断', () => {
  for (const text of ['早就没人在问什么时候发货了', '设想每周把多张表合到一起', '已取消的拼表工作', '已停用每周把多张表合到一起的流程']) {
    assert.deepEqual(analyze(text).items, [], text)
  }
})

for (const text of ['每周把多张表合到一起已废止。', '写着每周把多张表合到一起的标语。', '“每周把多张表合到一起”只是例句。']) {
  test('废止和引用不构成在做的工作 ' + text, () => {
    assert.deepEqual(analyze(text).items, [])
  })
}

for (const limit of ['但对外答复必须经法务批准', '需经主管审批才能回复客户']) {
  test('审批限制保留原话并切换人工草稿 ' + limit, () => {
    const [item] = analyze('天天有人问什么时候发货，' + limit + '。').items
    assert.match(item.title, /草稿/)
    assert.match(item.scope, /人工复核/)
    assert.ok(item.quotes.includes(limit))
  })
}

test('已审核的资料不能让同句的实际答复工作消失', () => {
  const { items } = analyze('客服每天都要回答咨询且知识库已审核。')
  assert.deepEqual(items.map(x => x.id), ['support'])
  assert.match(items[0].title, /自动答复/)
})

for (const [condition, title] of [
  ['话术需要审核', '客服答复草稿'],
  ['客户要求退款审批加急', '客服常见问题自动答复'],
  ['对外回复须经主管批准', '客服答复草稿']
]) {
  test('审批对象不应掩盖已在做的客服工作 ' + condition, () => {
    const text = '客服每天回答咨询且' + condition
    const { items } = analyze(text + '。')
    assert.deepEqual(items.map(x => x.title), [title])
    assert.deepEqual(items[0].quotes, [text])
  })
}

test('仅有答复审批要求并不代表存在实际客服任务', () => {
  assert.deepEqual(analyze('客服回复客户须经主管审批。').items, [])
})

test('清点有没有少发是实际工作，否定清点则放弃推断', () => {
  const { items } = analyze('仓库每天收货时清点有没有少发。')
  assert.deepEqual(items.map(x => x.id), ['orders'])
  assert.deepEqual(analyze('仓库收货时没有清点有没有少发。').items, [])
})

test('长访谈末尾的任务仍能识别', () => {
  assert.deepEqual(analyze('公司成立多年。'.repeat(3000) + report).items.map(x => x.id), ['report'])
})
