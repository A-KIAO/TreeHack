### Task 3: 离线文本分类补充口语识别

为六类工作补充轻量的本地文本分类器。无外部包、无网络。依据自制、明示来源的中文训练例句拟合小型文本模型（如 TF-IDF 字符片段近邻或朴素贝叶斯），只补充未命中规则且有足够支持的任务。明确拦截否定、权限、泛谈和无关语句，分类不确定应放弃。无需 LLM，严禁下载外部权重。训练样本和评估句子分开，保留独立负例。避免对已有规则和引擎接口做破坏性改动。

- [ ] 先创建 tests/classifier.test.js，写独立测试样本，原规则无法识别时应先失败，执行 `node --test tests/classifier.test.js` 确认。覆盖所有六类的口语表达、拒绝分类、长文本，以及通过 Qicha.analyze 使用推断后仍受原话和限制约束。
```js
const first = analyze('运营每周都得把好几张表拼成一张发给老板。').items[0]
assert.equal(first.id,'report')
assert.equal(first.inferred,true)
assert.equal(analyze('我们已经不用再拼表了。').items.length,0)
```
- [ ] 新建 web/classifier.js，接入 web/diagnosis.js。不得往提示中硬塞测试原句。每项匹配由纯分类补充时返回 inferred:true，只有规则命中时保持原结构，引用、限制、工时和排序均复用原有流程。同一主题若同时有规则与补充结果，勿让旁证工时盖过直接证据。保留当前 Qicha 的 Node、浏览器和无分类器 VM 测试。
```js
const classify = typeof module !== 'undefined' ? require('./classifier.js').classify : globalThis.QichaClassifier?.classify
```
- [ ] 新增文件时同一补丁追加登记 项目架构与文件目录.md。执行 `node --test tests/diagnosis.test.js tests/classifier.test.js tests/report.test.js`。验证默认电商、限制、仓库、销售样例和新口语输入。标注分类来源、模型能力边界。页面由控制端负责添加 classifier.js 的浏览器 script 标签及标注。

