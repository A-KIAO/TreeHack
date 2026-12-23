# 拾句 Studio · 内容工作台

用于赛道五「内容旧资产转换」的五人协作起点。名称暂用「拾句」。本地示例不需要 API 密钥，包含 14 条群消息、5 组问答、6 个选题和 1 份五幕脚本。真实群聊读取、模型生成、视频合成和外部发布尚未接入。

## 运行和试用

安装 Node.js 24，在本目录打开终端。首次运行或锁文件变动后先安装依赖。

```sh
npm ci
npm run dev
```

打开 [本地工作台](http://127.0.0.1:3000)。Node 内置 SQLite 可能显示实验性提示。开发和生产服务默认只监听本机，勿直接公开。演示数据为单一共享工作区，无账号隔离。

1. 打开「社群接入」查看学员甲的问题、学员乙的插话和老师的两次回复。在「内容资产」核对清洗结果。
2. 在「智能选题」查看依据，点选一个题目。已有草稿自动恢复，新选题按原话生成固定结构的起稿示例。
3. 在「脚本创作」查看分镜出处，改一句旁白并保存。直引只读。刷新后点「继续编辑」，核对版本和内容。
4. 点「导出脚本」把 JSON 交给 D。「视频中心」显示待渲染的任务。侧栏「接口样例」可下载当前已保存版本的五份 JSON。

草稿在 `.data/workbench.sqlite`，只保存在运行服务的机器上。需要一套新工作区时，启动前在 PowerShell 设置 `$env:WORKBENCH_DB = ".data/second.sqlite"`。多人联调请分开使用自己的数据库。切换不兼容的样例后换新库，保留已有草稿。

## 协作接口

以 [协议定义](src/contracts/index.ts) 和 [模拟样例](mocks/) 为准。结构版本 schemaVersion 为 1。单次交接属于一个群，消息编号在该群内唯一。不要把真实聊天记录、令牌、成片或本机数据库提交到仓库。

| 样例 | 提供 → 接收 | 约定 |
| --- | --- | --- |
| [messages.json](mocks/messages.json) | B → A、B | source.mode 区分 mock、import 和 sync。保留发言人代号、时间和 replyTo。 |
| [assets.json](mocks/assets.json) | B → A、C | 问题和回答保留 messageId、原文及上下文 ID。 |
| [topics.json](mocks/topics.json) | C → A | 每个题目关联素材列表、受众和推荐理由。 |
| [script.json](mocks/script.json) | C → A、D | 一个选题一份脚本，包含版本和逐幕来源。直引不能改写。 |
| [result.json](mocks/result.json) | D → A | 结果绑定脚本及其版本。idle、queued、rendering、succeeded、failed 分别表示待处理、排队、制作中、完成、失败。 |

在服务端使用 `parseBundle({messages,assets,topics,script,result})` 验证交接。当前 API 只提供本机示例读写，B、C、D 的后台能力通过各自的模块导出，由 A 接入。

- `GET /api/workspace` 返回五份数据与草稿索引 drafts。
- `POST /api/workspace` 使用 application/json。传 `{"action":"open","topicId":"t02"}` 切换或初始化题目。传 `{action:"save",script}` 提交完整的已编辑脚本对象，version 使用读取到的版本。
- 保存成功返回更新后的工作区，内容变更才递增版本。HTTP 400 表示输入校验失败，409 表示版本冲突或目标不存在，保留本地改动并刷新后重新核对。出错返回 `{error:string}`。
- 渲染结果成功时进度为 100，files 包含 video、cover、publish 三个定位值。其余状态 files 为空，失败时 error 必填。不要将任意外部路径直接作为下载地址。

## 五人 GitHub 协作

Kiao 直接在 `main` 维护共享框架、接口、锁文件、数据库和集成。其他成员在自己的分支实现模块，向 `main` 发起 Pull Request。收到源码 ZIP 可先本地试用。等远端 `main` 有工作台的 `package.json` 和 `src/contracts/index.ts` 后再从它创建分支。

| 成员 | 分支 | 先读 | 首轮结果 |
| --- | --- | --- | --- |
| A · Kiao | main | [根规则](AGENTS.md) | 统一框架、契约和验收 |
| B · 叽咕叽咕 | feat/b-assets | [资产规则](src/modules/assets/AGENTS.md) | 来源验证及带出处的问答 |
| C · 金穗流光 | feat/c-creation | [创作规则](src/modules/creation/AGENTS.md) | 选题与脚本 |
| D · 木苏 | feat/d-video | [视频规则](src/modules/video/AGENTS.md) | 单条渲染与任务结果 |
| E · 若离 | feat/e-presentation | [路演规则](presentation/AGENTS.md) | 独立的 HTML 路演 |

以下以 B 首次创建分支为例。其他人替换为自己的分支名。已有个人分支时用 `git switch 分支名` 切回。

```sh
git fetch origin
git switch --no-track -c feat/b-assets origin/main
npm ci
npm run check
npm run dev
```

提交前执行 `git status --short`，只暂存自己负责的文件。B、C、D、E 经本人授权后推送个人分支，向 `main` 提 PR，附复现步骤、测试结果、接口变化和已知限制。Kiao 在 `main` 验收和合并。禁止强推。依赖或接口变更先给出输入输出示例，避免多人同时重写锁文件。

### 可直接给队友的 Codex 开工指令

- **B**　读取根规则和 src/modules/assets/AGENTS.md，用 mocks 中的交叉问答验证清洗与溯源。给出真实历史消息读取的权限需求及验证结果。
- **C**　读取根规则和 src/modules/creation/AGENTS.md，从 assets.json 出发，生成有依据的选题和五幕脚本，通过公共契约校验。
- **D**　读取根规则和 src/modules/video/AGENTS.md，用 script.json 试做一条视频，返回同版本任务结果，记录耗时和失败原因。
- **E**　读取根规则和 presentation/AGENTS.md，用同一案例组织独立 HTML 路演，区分样例和实测证据。

## 验证

停止同一目录下的开发服务器后，在项目根目录依次运行。

```sh
npm run check
npm run build
npm run test:browser
npm start
```

浏览器用例使用隔离数据库和随机本地端口，需 Chrome 或 Edge，非标准安装路径可设置 CHROME_PATH 指向可执行文件。配置 PREVIEW_DIR 后额外输出界面截图。测试覆盖原话校验、版本保护、浏览器保存和下载，不代表真实群聊或成片链路通过。
