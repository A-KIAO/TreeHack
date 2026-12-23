(() => {
  'use strict'

  function format({ text, items, change }, source) {
    const [first] = items
    const lines = [
      '企察 AI｜试点机会诊断报告',
      `来源　${source}`,
      '排序采用本地规则，见效与难度为估计。现投入来自访谈，验收样本量为建议，已实现收益待试点实测确认。',
      ''
    ]

    if (first) {
      lines.push(`首选　${first.title}`, `依据　${first.reason}`)
    } else {
      lines.push('首选　未识别到可排序的试点机会。')
    }
    lines.push(`变化　${change || '暂无对比结果。'}`)

    if (first) lines.push('', '按优先顺序排列的试点机会')
    for (const [index, item] of items.entries()) {
      lines.push('', `${index + 1}. ${item.title}` + (item.inferred ? '（本地分类推断，请核实原文）' : ''))
      lines.push(`见效　${item.speed}　｜　难度　${item.difficulty}　｜　现投入　${item.workload}`)
      const quotes = [...new Set(item.quotes.filter(quote => quote.trim() && text.includes(quote)))]
      if (quotes.length) {
        lines.push('原文片段', ...quotes.map(quote => `  “${quote}”`))
      } else {
        lines.push('原文片段　待核实')
      }
      lines.push(`试点范围　${item.scope}`)
      lines.push('建议验收步骤', ...item.checks.map((check, step) => `  ${step + 1}) ${check}`))
      lines.push('追问', ...item.questions.map(question => `  - ${question}`))
    }

    return lines.join('\n') + '\n'
  }

  const api = { format }
  if (typeof module !== 'undefined') module.exports = api
  else globalThis.QichaReport = api
})()
