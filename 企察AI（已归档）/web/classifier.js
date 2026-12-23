(() => {
  'use strict'

  // 项目自编模拟工作描述，每类四句，无真实客户数据。仅尝试识别相近说法。
  const examples = {
    report: ['每周把多张表合到一起', '月底拼表算总数', '将几张表的数据抄到同一张表里', '多张表拼成一个文件'],
    support: ['买家老是问什么时候发货', '天天有人问怎么退货', '反复跟顾客解释运费', '每天一遍遍回同样的问题'],
    meeting: ['开完会记下来谁做什么', '把会上定的事列出来', '每次例会都要记下分工', '散会时记下谁负责跟进'],
    orders: ['查到货数量跟采购量差几件', '仓库逐笔查实收和订货差异', '对一遍送来的货和订的数量', '收货时清点有没有少发'],
    leads: ['从私信里挑出想买的顾客', '从留言里找有购买意向的人', '销售把重复的客户电话剔掉', '每天挑出有意向的买家'],
    content: ['给产品想推广语', '为新品拟宣传标题', '每天写商品卖点介绍', '给新款编带货口播稿']
  }

  function bigrams(text) {
    const grams = new Set()
    for (let i = 1; i < text.length; i++) grams.add(text.slice(i - 1, i + 1))
    return grams
  }

  const model = Object.entries(examples).map(([id, texts]) => [id, texts.map(bigrams)])
  const excluded = /不|无需|尚未|没有|没在|没人|取消|停止|暂停|停用|废止|废除|作废|禁止|严禁|权限|授权|审批|受限|如果|假如|假设|设想|计划|打算|希望|学习|如何|了解|能否|是否|教程|讨论|举例|比如|例句|示例|引用|写着|标语|口号|吗/

  // 主题与动作需同时存在，避免只凭“天天有人问”或“到货数量”推断。
  const evidence = {
    support: [/发货|退货|物流|运费|买家|顾客|同样的问题/, /问|解释|回/],
    orders: [/到货|收货|实收|送来|订货/, /查|对|差|清点/],
    report: [/表/, /拼|合|抄/],
    meeting: [/散会|开完会|会上|例会|会后/, /写|记|列/],
    leads: [/意向|想买|客户/, /挑|找|剔/],
    content: [/推广|宣传|卖点|带货/, /想|拟|写|编/]
  }

  function classify(text) {
    if (!text || text.length > 160) return
    // 清点、检查的对象可以是“有没有少发”，仍需检查动作本身是否被否定。
    if (excluded.test(text.replace(/(清点|检查|查)有没有/g, '$1'))) return
    const input = bigrams(text)
    let winner, best = 0, next = 0
    // 二元字符片段的二值余弦近邻。要求至少三个不同片段，跨类相似度接近时放弃。
    for (const [id, samples] of model) {
      let score = 0
      for (const sample of samples) {
        let shared = 0
        for (const gram of sample) if (input.has(gram)) shared++
        if (shared >= 3) score = Math.max(score, shared / Math.sqrt(input.size * sample.size))
      }
      if (score > best) {
        next = best
        best = score
        winner = id
      } else next = Math.max(next, score)
    }
    if (best >= 0.3 && best - next >= 0.1 && evidence[winner].every(pattern => pattern.test(text))) return winner
  }

  if (typeof module !== 'undefined') module.exports = { classify }
  else globalThis.QichaClassifier = { classify }
})()
