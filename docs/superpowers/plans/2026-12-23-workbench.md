# 内容工作台 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 以一套可运行的模拟案例交付五人并行开发的起点。

**Architecture:** A 维护一套强类型接口，服务端读取模拟数据和 SQLite。组件按负责人拆分，通过公共入口消费同一条数据，路演单独制作。

**Tech Stack:** Node 24、Next.js、TypeScript、Tailwind CSS、Zod、SQLite。

**Spec:** [首版设计](../specs/2026-12-23-workbench.md)

## Global Constraints

- Node 24。模拟数据不得标记成已接入。不改归档。
- Kiao 在本地 `main` 开发和验证，其他成员在个人分支交付。本次不发布、不推送。

---

### Task 1: 贯通示例，交给队友

**Files:** `package.json`、`mocks/*.json`、`src/contracts/index.ts`、`src/lib/workspace.ts`、`src/app/`、`src/components/`、`src/modules/`、`tests/`、`presentation/`、`README.md`。
**Interfaces:** 以 `parseBundle(input: unknown): Bundle` 检查五份数据。服务端返回工作区，客户端以脚本版本写入变更。通过 `npm test` 和浏览器验证同一份数据。

- [x] 先写失败断言 `assert.throws(() => parseBundle(badQuote))` 及过期版本用例，运行 `npm test` 观察失败。
- [x] 建五个样例，用 `z.object(...).superRefine(...)` 逐层核对编号与原话，运行 `npm test` 验证通过。
- [x] 先测数据库重开和并发写入。以 `UPDATE ... WHERE version = ?` 防覆盖，修改脚本后清除旧成片状态。复跑用例。
- [x] 先写浏览器用例，用 `page.getByRole('button', {name: '保存草稿'})` 检查改稿与刷新；用 Next 页面和分区组件贯通各模块，补充四份专属 AGENTS.md 及 Git 操作说明。
- [x] 运行 `npm run check`、`npm run build` 和 `npm run test:browser`。检查桌面、手机、错误与引用，验证清洁安装后再做本地提交。
