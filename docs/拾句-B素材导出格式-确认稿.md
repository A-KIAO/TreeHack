# 拾句 Studio｜B 模块素材导出格式

供 B 采集、A 集成、C 创作确认。请调整导出程序，用同一批输入重新生成两个 UTF-8 JSON 文件。样例全部为虚构内容，无需手改真实聊天记录。

## 本轮改动

1. 这次微信文件交接，`messages.json` 的 `source.mode` 填 `"import"`，`platform` 保留 `"wechat"`。随包的模拟数据填 `"mock"`。工作台经授权直接同步时才用 `"sync"`。不再输出 `"local"`。
2. 在 `assets.json` 的 **每个 `items[]` 对象** 内加必填字符串 `assetType`，与 `id`、`title` 同级。使用下表的英文小写值。消息自己的 `kind` 表示单条消息形式，继续保留。
3. 按首轮三条素材的顺序，建议分别填 `teacher_share`、`teacher_share`、`teacher_self_qa`。前两条保留 `question: null`，第三条沿用讲师自己的提问编号。学员引用讲师后的感想不能倒推为原问题。

| assetType | 分类 | question 的值 | answers 的内容 |
| --- | --- | --- | --- |
| `student_qa` | 学员问答 | 指向 `student` 的真实提问 | 讲师针对该问题的回复 |
| `teacher_share` | 讲师主动分享 | 必须写 JSON 的 `null`，不省略，不写空字符串 | 讲师分享的原话，按发言顺序排列 |
| `teacher_self_qa` | 讲师自问自答 | 指向 `teacher` 的真实提问 | 同一讲师自己的回答 |

本稿用于对齐，示例沿用首轮的 `schemaVersion: 1` 作为联调基线。本机源码版支持上述三种类型。旧文件缺少类型时先根据角色和问题推断，并提示人工复核。B、C 仍需确认后续导出约定。现有体验包尚未更新。保留原始数据，不要为通过旧校验而更换发言人或补写提问。

## 两份文件怎么对应

**messages.json** 每批一个群。顶层保留 `schemaVersion`、`source`、`items`。下面是本次文件导入时的来源示意，群名和编号均为虚构代号。

```json
{
  "mode": "import",
  "platform": "wechat",
  "groupId": "group_01",
  "groupName": "答疑群甲"
}
```

每条消息保留 `id`、`role`、`speaker`、`time`、`text`、`replyTo`。角色使用 `student`、`teacher` 或 `system`，发言人用同群稳定的匿名代号，时间用带时区的 ISO 格式。原有 `kind` 可保留 `text` 或 `quote`。有明确回复关系时 `replyTo` 填被回复消息编号，没有则填 `null`。同群同一条消息重复导出应保持同一编号。

**assets.json** 顶层保留 `schemaVersion`、`items`。每条素材保留唯一的 `id`、`title`、`question`、`answers`、`contextIds` 和可选的 `editorNote`，新增 `assetType`。下面三个对象分别放进同一个 `items` 数组。完整文件见样例包。

### 学员提问，讲师连续回复

```json
{
  "id": "a01",
  "assetType": "student_qa",
  "title": "新手第一次用 AI 写周报",
  "question": {
    "messageId": "m01",
    "text": "第一次用 AI 写周报，要学三个工具吗？"
  },
  "answers": [
    {
      "messageId": "m03",
      "text": "第一次做，先用一个工具就够了。"
    },
    {
      "messageId": "m04",
      "text": "先把本周做过的事列出来。"
    }
  ],
  "contextIds": [
    "m01",
    "m03",
    "m04"
  ],
  "editorNote": "只适用于第一次尝试的学员。m02 是另一人的插话。"
}
```

### 讲师主动分享

```json
{
  "id": "a02",
  "assetType": "teacher_share",
  "title": "复盘时保留两个版本",
  "question": null,
  "answers": [
    {
      "messageId": "m05",
      "text": "做复盘时，我会保留修改前后的两个版本。"
    },
    {
      "messageId": "m06",
      "text": "这样下次能看出哪一处修改起了作用。"
    }
  ],
  "contextIds": [
    "m05",
    "m06"
  ],
  "editorNote": "讲师个人经验，不能包装成学员提问。"
}
```

### 讲师自问自答

```json
{
  "id": "a03",
  "assetType": "teacher_self_qa",
  "title": "录制前为什么先朗读脚本",
  "question": {
    "messageId": "m07",
    "text": "我为什么会在录制前先读一遍脚本？"
  },
  "answers": [
    {
      "messageId": "m08",
      "text": "读出声，才能发现哪些句子说起来拗口。"
    }
  ],
  "contextIds": [
    "m07",
    "m08"
  ],
  "editorNote": "讲师自问自答，不计入学员提问人数。"
}
```

## 交付前检查

- `question` 非空时与每个 `answers[]` 都使用 `{messageId, text}`。每条编号在同批消息中存在，文字与脱敏后的对应消息逐字相同。`answers` 至少一条，全部来自讲师。编辑备注只能写入 `editorNote`，不能当作原话。
- `contextIds` 按原消息顺序去重，覆盖问题和全部引用，可带必要背景。样例里 m03 跨天回复 m01，m04 接着回答，m02 的直播问题不能混入。如果只授权第二天，不能把 m03 自动接到 m02，也不能改标成主动分享。缺依据时先留待核对。
- C 只对 `student_qa` 统计去重后的学员提问人数。其他两类可按素材充分程度参与选题。需要创作设问时标明“编导拟写”，不能冒充真实学员。
- 首轮真实素材只需输出两条分享和一条自问自答。另找一组获授权的真实学员提问、插话和讲师连续回复做补测。没有授权样本时直接用随包的模拟例子验证。
- 回传两份程序直接导出的文件，附上实际覆盖时段、仍需手工处理的步骤，以及是否允许内部测试、发送给模型、路演展示。授权范围未明确前，真实群聊不进入模型或公开演示。
