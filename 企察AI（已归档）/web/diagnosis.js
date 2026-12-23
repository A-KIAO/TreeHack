(() => {
  'use strict'

  const classify = typeof module !== 'undefined' ? require('./classifier.js').classify : globalThis.QichaClassifier?.classify

  const pilots = {
    support: {
      matches: /(?:客服|客户|售后|用户).{0,38}(?:回[答复]|解答|咨询|反复问|重复问)|(?:回[答复]|解答|处理).{0,16}(?:咨询|常见问题|重复问题|相同问题)/,
      title: '客服常见问题自动答复',
      scope: '只在历史对话中试答一类高频问题。仅引用已审核条目，查不到依据就转人工，未经授权不向客户发送。',
      checks: ['抽取 20 条脱敏咨询，由客服逐条对照审核稿，记录答错或漏答的条数。', '另测 5 条超出知识库的问题，确认全部转人工且没有对外发送。'],
      question: '首批可以使用哪些标准答案，谁负责批准对外发送？',
      reason: '先核对标准答案，再用历史咨询试答。'
    },
    report: {
      matches: /(?:汇总|整理|合并|统计|填|做|写|出|生成|制作|手工|手动).{0,20}(?:[周月日年季]报|报表|销售数据)|(?:[周月日年季]报|报表).{0,12}(?:汇总|手工|手动|费时|耗时|拼表)/,
      title: '报表自动汇总',
      scope: '选一张固定报表和一个已结算周期，只从导出的副本汇总，保留来源行号，不回写业务系统。',
      checks: ['用同一周期的人工报表逐列核对总额和分组小计，逐项查清差异。', '复制一行数据并留空一项必填值，确认两个异常都有行号且未静默计入。'],
      question: '哪份表可以导出，合并时按哪个字段去重？',
      reason: '先确认数据能否导出，再与人工报表核对。'
    },
    meeting: {
      matches: /(?:写|记|做|手工|手动|整理|生成|提炼|总结).{0,16}(?:会议纪要|会议记录|会后待办|例会纪要)|(?:会后|开完会|会议纪要).{0,20}(?:整理|待办|手写|耗时)/,
      title: '会议纪要与待办提取',
      scope: '选一类例会的脱敏文字记录，只提取决议、负责人和截止日，不自动派发任务。',
      checks: ['抽 3 次例会，请主持人对照原文逐项标记遗漏或多出的待办。', '删去一项任务的截止日，确认该字段显示待确认，且能回到对应原话。'],
      question: '有可用于试点的会议文字记录吗？谁确认最终待办？',
      reason: '可从会议文字中提取待办，分工仍需主持人确认。'
    },
    orders: {
      matches: /(?:核对|比对|校验|匹配|对照|查验|核验).{0,22}(?:货单|采购单|采购订单|订单|入库单|出库单|库存|单据)|(?:货单|采购单|采购订单|订单|入库单|出库单|库存|单据).{0,22}(?:核对|比对|匹配|核验|对不上)/,
      title: '采购与收货差异核对',
      scope: '选一家供应商的一批采购和收货单副本，按单号、货号比对数量。只列差异，不修改库存。',
      checks: ['抽取 20 组单据与库管逐笔核对，记录漏报和误报的货号。', '各放入一条少货、重复收货和无采购单记录，确认能定位三处异常及来源行。'],
      question: '两份单据用什么字段关联，分批到货怎么算？',
      reason: '要先核对两类单据的关联字段和分批到货规则。'
    },
    leads: {
      matches: /(?:筛选|筛查|分配|分拣|跟进|整理|录入|汇总|去重|登记|提取|导入|分类).{0,18}(?:线索|潜客|潜在客户|意向客户|客户名单)|(?:销售线索|客户线索|潜客|意向客户).{0,20}(?:筛选|跟进|整理|录入|去重|重复|漏掉)/,
      title: '销售线索筛选与去重',
      scope: '选一个渠道的脱敏咨询，提取需求和跟进意向，标记疑似重复记录。只生成候选清单，不合并客户或发消息。',
      checks: ['让销售独立标记 30 条咨询，再逐条核对漏选和误选的线索。', '加入同名不同需求和同一咨询重复提交的样本，检查是否保留原记录供人工判断。'],
      question: '什么情况算有效线索，哪些字段可用于判断重复？',
      reason: '用销售标注的样本校准筛选规则，疑似重复交给人工判断。'
    },
    content: {
      matches: /(?:写|起草|制作|生成|改|编辑|创作|做|产出).{0,18}(?:文案|公众号|小红书|推文|脚本|文章|短视频)|(?:文案|推文|脚本).{0,12}(?:改写|手写|撰写|耗时)/,
      title: '营销文案初稿生成',
      scope: '限一个渠道、一个产品，依据经确认的产品资料起草文案，只交编辑审稿，不自动发布。',
      checks: ['选 5 份历史简报生成初稿，让编辑逐条追溯数字和卖点的出处。', '在一份简报中删去价格，检查初稿是否标记待补充且没有自行报价。'],
      question: '哪个渠道有可复用的简报和已通过审核的成稿？',
      reason: '先限定一个渠道起草，再由编辑核对卖点和数字。'
    }
  }
  const draft = {
    title: '客服答复草稿',
    scope: '只生成带出处的答复草稿，逐条由客服人工复核并自行决定是否发送。系统不接入发送渠道。',
    checks: ['用 20 条脱敏咨询试写草稿，逐条检查标准答案出处和人工修改处。', '分别测试审核通过、退回和未审核的草稿，确认系统对外发送数均为零。'],
    question: '谁负责逐条复核草稿，无法作答时交给谁处理？',
    reason: '对外回复受限，只生成草稿，需人工逐条复核。'
  }

  const restriction = /(?:禁止|不允许|不能|不准|不可|不得|不让|不许|不支持|严禁).{0,16}(?:回[复答]|发[送给]|发消息|客户沟通|联系客户|外发|直[回发]|答复)|(?:自动回复|自动答复|自动发送|外发|直回).{0,8}(?:禁止|禁用|停用|不允许)|(?:回[复答]|发消息|外发|发送).{0,10}(?:需|要|须|由).{0,8}人工|(?:需|须|只).{0,6}人工.{0,8}(?:回复|答复|发送|审核)/
  const inactive = /(?:(?:没有|没在|不用|无需|不需要|不再|不必|取消|停止).{0,9}|不)(?:重复问|咨询|回[复答]|汇总|整理|核对|比对|做[周月日]报|写|跟进|筛选|做报表)/
  const period = /每天|每日|天天|一天|每周|每星期|每月|每次|每场|每单|每个工作日|每晚|每早/
  const duration = /(?:约|大约|大概|至少|将近|超过|近|不到)?\s{0,5}(\d{1,5}(?:\.\d{1,2})?|[零一二两三四五六七八九十半]{1,3})(?:\s{0,3}[-~至到]\s{0,3}[\d一二两三四五六七八九十]{1,5})?\s{0,5}(?:个半?)?\s{0,5}(小时|钟头|分钟)半?(?:左右|上下)?/

  function isRestricted(part) {
    // 审批需修饰答复动作，不能由同句中的退款审批等业务要求触发。
    const approval = /(?:回[复答]|答复|外发|发送|发消息|直回)(?:客户|用户|咨询|消息)?(?:前|时)?(?:必须|需要|需|须|要(?!求)|由|待)[^且已]{0,8}(?:批准|审批|审核|核准|授权)/
    const unauthorized = /(?:回复|答复|外发|发送|发消息|直回).{0,5}(?:未|没|无|尚待)(?:获|获得|得到|有)?(?:授权|批准|许可)/
    const afterApproval = /(?:批准|审批|审核|核准)(?:通过|后|通过后)?(?:才能|才可|方可).{0,6}(?:回[复答]|答复|外发|发送|发消息|直回)/
    return restriction.test(part) || approval.test(part) || afterApproval.test(part) || unauthorized.test(part)
  }

  function isTimeSupplement(part) {
    if (!part || !/^(?:要|大约|大概|需|共|总共|至少|得|还要)*(?:耗时|用时|花|耗费)/.test(part)) return false
    const time = part.match(duration)
    // “花两小时”补充上一项，“花两小时写文案”另有所指。
    return time && /^(?:的?时间|才能完成|才能做完)?$/.test(part.slice(time.index + time[0].length))
  }

  function extract(text) {
    const tasks = new Map()
    const facts = { support: [], report: [], orders: [] }
    for (const sentence of text.split(/[。！？；;!?\n\r]+/)) {
      const parts = sentence.split(/[,，]|并且|与此同时/).map(s => s.trim()).filter(Boolean)
      for (const [index, part] of parts.entries()) {
        const limited = isRestricted(part)
        if (limited || /知识库|标准答案|话术/.test(part)) facts.support.push(part)
        if (/导出/.test(part)) {
          if (/采购|收货|送货|入库/.test(part)) facts.orders.push(part)
          else if (/报表|周报|销售数据/.test(part)) facts.report.push(part)
        }
        // 保留整条证据，只在转折两侧未受禁令修饰的部分查找现有工作。
        const action = limited ? part.split(/但是?|不过|然而|可是|并?且/).find(s => s && !isRestricted(s)) : part
        if (!action || inactive.test(action)) continue
        const ids = Object.keys(pilots).filter(id => pilots[id].matches.test(action))
        const inferred = !ids.length
        if (inferred) {
          const guess = classify?.(action)
          if (guess) ids.push(guess)
        }
        for (const id of ids) {
          // 同一主题只保留最直接的证据，替换值时保留 Map 的首次出现顺序。
          const previous = tasks.get(id)
          if (previous && !previous.inferred && inferred) continue
          const quotes = previous?.inferred === inferred ? previous.quotes : new Set()
          const before = parts[index - 1]
          const after = parts[index + 1]
          if (id === 'report' && before && /导出/.test(before) && !/采购|送货|入库/.test(before)) quotes.add(before)
          quotes.add(part)
          if (isTimeSupplement(after)) quotes.add(after)
          tasks.set(id, { quotes, inferred })
        }
      }
    }
    return { tasks, facts }
  }

  function amount(raw) {
    if (raw === '半') return 0.5
    if (Number.isFinite(Number(raw))) return Number(raw)
    const digits = '零一二三四五六七八九'
    const [tens, ones] = raw.replace('两', '二').split('十')
    return ones === undefined ? digits.indexOf(tens[0]) : (tens ? digits.indexOf(tens) : 1) * 10 + digits.indexOf(ones)
  }

  function timing(quotes) {
    for (const [index, text] of quotes.entries()) {
      const found = text.match(duration)
      if (!found || /节省|省下|节约|减[少到]|预计|目标|希望|计划|打算|期望|不需要|等待|响应时间|(?:分钟|小时)\s*(?:内|在线|值班)/.test(text)) continue
      const [time, raw, unit] = found
      const hours = (amount(raw) + (/个半|小时半/.test(time) ? 0.5 : 0)) / (unit === '分钟' ? 60 : 1)
      if (hours <= 0) continue
      const adjacent = /^(?:花|耗时|用时|大约|大概|共|要|得|需)/.test(text) ? quotes[index - 1] : ''
      const cycle = text.match(period)?.[0] || adjacent?.match(period)?.[0] || ''
      // 周期只分档，不将每次、每天等换算为假想的周工时。
      const daily = /每天|每日|天天|一天|工作日|每晚|每早/.test(cycle)
      const weight = (daily ? 2 : /每周|每星期/.test(cycle) ? 1 : 0) + hours / (hours + 1)
      return { workload: cycle + time.trim(), weight }
    }
    return { workload: '待核实', weight: 0 }
  }

  function recommend(id, work, extra) {
    const quotes = [...new Set([...work, ...extra])]
    const context = quotes.join('，')
    const unreviewed = id === 'support' && quotes.some(q => /(?:未|没|待|尚无).{0,4}审核|审核.{0,8}(?:未|没|没有|不)通过|(?:话术|知识库|标准答案)(?:还|仍)?(?:需要|必须|须|需).{0,6}审核/.test(q))
    const restricted = id === 'support' && (unreviewed || quotes.some(isRestricted))
    const pilot = restricted ? draft : pilots[id]
    let { title, reason } = pilot
    let speed = '适中'
    let difficulty = id === 'orders' || restricted ? '中' : '低'
    if (unreviewed) reason = '资料审核尚待确认，只起草答复，交由人工复核。'
    if (id === 'report' && context.includes('销售周报')) title = '销售周报自动汇总'
    if (id === 'support' && !restricted && /(?:知识库|话术|标准答案)(?:已经|已|都已|均已)(?:通过)?审核/.test(context)) {
      speed = '快'
      reason = '已有审核过的答复依据，可先用历史问题验证命中情况。'
    }
    if ((id === 'report' || id === 'orders') && /导出/.test(context)) {
      const exports = quotes.filter(q => q.includes('导出'))
      const blocked = /(?:不|未|没|无法|禁止).{0,6}导出|导出.{0,8}(?:未|没|没有|待|无法|需)(?:开通|获批|批准|审批|授权|通过)|导出.{0,6}受限/
      const uncertain = /是否|能否|也许|可能|不确定|待确认|计划|希望|打算|预计|吗|么/
      const available = /(?:可|能|可以|能够|支持|已|已经|手工|手动|定期|每天|每周|每月)导出|导出权限已(?:开通|获批)|(?:花|耗时|用时).{0,16}导出|导出过/
      if (exports.some(q => blocked.test(q))) {
        speed = '慢'
        difficulty = '高'
        reason = '导出受限，先确认能否提供脱敏副本。'
      } else if (!exports.some(q => uncertain.test(q)) && exports.some(q => available.test(q))) {
        speed = '快'
        reason = id === 'orders' ? '可先用导出的单据试配，仍需核实另一侧的单号和数量。' : '已有数据导出线索，可先用副本复算一个周期。'
      }
    }
    const { workload, weight } = timing(work)
    const questions = [pilot.question]
    if (!weight) questions.push('这项工作多久做一次，每次耗时多少？')
    else reason = '现投入' + workload + '。' + reason
    const rank = ['快', '适中', '慢'].indexOf(speed) + ['低', '中', '高'].indexOf(difficulty)
    return {
      score: rank * 10 - weight,
      item: { id, title, reason, speed, difficulty, quotes, workload, scope: pilot.scope, checks: [...pilot.checks], questions }
    }
  }

  function analyze(text) {
    const { tasks, facts } = extract(text)
    const ranked = Array.from(tasks, ([id, { quotes, inferred }]) => {
      const row = recommend(id, [...quotes], facts[id] || [])
      if (inferred) row.item.inferred = true
      return row
    })
    ranked.sort((a, b) => a.score - b.score)
    return { items: ranked.map(row => row.item) }
  }

  const api = { analyze }
  if (typeof module !== 'undefined') module.exports = api
  else globalThis.Qicha = api
})()
