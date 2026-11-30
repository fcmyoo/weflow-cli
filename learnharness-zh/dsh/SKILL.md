---
name: learnharness-zh
description: >
  调用 LearnHarness 中文版（lh）做学科技能：开一节中文课、继续追问、要练习题、复盘成错题本、
  看知识图谱。用于：想学某个知识点、想要老师一步步讲、想要一道练习题、想把今天的内容整理成
  错题本、跨会话接续上次的学习。
  触发词：LearnHarness、lh、学一个、知识点、开课、上一节课、错题本、复习、练习题、
  讲题、复习题、学习记录、知识图谱。
---

# LearnHarness 中文版（`lh`）

> 这是 **LearnHarness**（一个「教你硬知识」的 AI 学习智能体）的**中国学习场景外壳**：
> 中文教学口径 + 一套 CLI + 一个 MCP server + UI 汉化工具链。
> **不改 LearnHarness 源码**——它照常升级，这里只是外壳。

**它做什么**：一次只走一个推理步，按国内教材/考纲口径讲（先结论 → 再依据 → 最后一个自测题），
出题不提前给答案，复盘直接产出可抄进错题本的内容。

---

## 何时用

| 用户想要 | 走哪条路 |
|---|---|
| 学一个新主题、上一节课 | `lh lesson` |
| 接着上次问、追问某一步 | `lh ask` / `lh clarify` |
| 要一道题练手（**不提前给答案**） | `lh drill` |
| 把今天的内容复盘成错题本 | `lh review` |
| 看有哪些学习会话 / 知识图谱 | `lh list` / `lh graph` |
| 只是想让 AI 读懂这个工具怎么用 | 读本文件 |

**不用于**：改 LearnHarness 源码、翻译界面（那是汉化脚本的活，见文末）。

---

## 0. 先探活（别跳过）

`lh` 是**客户端**，要连到一个正在跑的 LearnHarness 实例。

```bash
node <仓库路径>/learnharness-zh/bin/lh.mjs health
# → {"ok":true,"base":"http://127.0.0.1:3000","models":3,"sample":[...]}
```

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `LH_BASE_URL` | `http://127.0.0.1:3000` | 实例地址；也可每条命令加 `--base=<url>` |
| — | 20 秒 | 普通 HTTP 请求超时 |
| — | 180 秒 | **等老师回复**的 SSE 超时（长课用 `--timeout=600000`） |

**`models:0` 有两种含义**，都会让后面每一步失败：

1. 实例在跑，但**没配模型**；
2. **连的根本不是 LearnHarness**（别的 HTTP 服务占着这个端口；
   实测本机 3000 端口就是这种情况——`/api/models` 返回空数组、`/api/chats` 返回 404，
   而 `health` 照样返回 `{"ok":true,...,"models":0}`，**看起来一切正常**）。

**分辨办法**：再跑一次 `lh list`。报 `HTTP 404 .../api/chats` 就是接口对不上
（实例不对或版本不兼容），不是模型没配。

---

## 1. CLI：14 个命令

```bash
LH=learnharness-zh/bin/lh.mjs   # 按实际路径调整
node $LH <命令> [参数] [--旗标]
```

**通用约定**（源码 `bin/lh.mjs`）：

- **默认输出单行 JSON**；加 `--json` 缩进成多行。
- **旗标值必须用等号**：`--topic=导数`。
- 失败输出 `{"ok":false,"error":"..."}` 并 **exit 1**。
- 位置参数：`lh ask <chatId> "文本"`。

| 命令 | 作用 | 参数 / 旗标 |
|---|---|---|
| `lh health` | 探活 + 数模型 | 返回 `{ok, base, models, sample}` |
| `lh models` | 模型目录 | — |
| `lh list` | 会话列表 | — |
| `lh show <chatId>` | 单个会话详情 | — |
| `lh graph` | 知识图谱（命题节点 + 推理边） | — |
| `lh new` | **新建空会话（不发言）** | `--title=<标题>` `--kind=<类型>`（如 `practice`） |
| `lh send <chatId> "文本"` | 只发不等回复 | 返回 `{ok, chatId, sent}`（`sent` 是字数） |
| `lh ask <chatId> "文本"` | **发一条并等本轮结束**（最常用） | `--timeout=<毫秒>`；返回 `{ok, chatId, text, settled}` |
| `lh watch <chatId>` | 只看 SSE 事件（排障用） | `--timeout=<毫秒>`；带完整 `events` |
| `lh lesson --topic=<主题>` | **一条龙开课**：建会话 + 中文开场 + 等首轮回复 | `--goal=` `--level=` `--minutes=` `--kind=` `--timeout=` |
| `lh drill <chatId>` | 要一道练习题（**不提前给答案**） | `--weak=<易错点>` `--topic=<主题>` |
| `lh review <chatId>` | 复盘成错题本格式 | — |
| `lh clarify <chatId> "补充"` | 追问（带中文教学规则重述） | — |
| `lh help` | 帮助 | — |

### `ask` 与 `send` 怎么选

| | `send` | `ask` |
|---|---|---|
| 发出消息 | ✅ | ✅ |
| 等老师回复 | ❌ 立刻返回 | ✅ 等到本轮结束 |
| 返回里有正文 | ❌ 只有字数 | ✅ `text` 是老师回复原文 |
| 何时用 | 连续投递多条 | **绝大多数场景** |

### ⚠️ 旗标写成空格会**静默出错**

```bash
node $LH lesson --topic 导数
# → {"ok":true,"chatId":"...","topic":true,...}    ← topic 是 true，不是导数
# 发给老师的正文是：「我想学：true」                  ← 错内容已喂给模型
```

**不报错、不 exit 1、只是内容错了**。带值的旗标一律 `--键=值`。

### `lesson` 为什么返回的不是课文

它做三件事：建会话 → 用中文模板发开场 → 等首轮回复。
开场模板要求老师**先出 3 个诊断问题测你的理解边界**，而不是直接开讲。

所以典型流程是：

```bash
node $LH lesson --topic=导数 --goal=高考能拿分 --level=高一 --minutes=30
# → {"ok":true,"chatId":"CHAT_1","topic":"导数","text":"<3 个诊断问题>","settled":true}
node $LH ask CHAT_1 "切线斜率我懂，但原函数加常数为什么导数不变还是没想通"
node $LH drill CHAT_1 --weak=复合函数求导的链式法则
node $LH review CHAT_1
```

### 各命令的中文口径（`lib/zh.mjs`）

| 命令 | 模板要求 |
|---|---|
| `lesson` | 全程简体中文、术语首次给「中文 + 英文原词」；**一次只走一个推理步**；先结论→再依据→最后一个自测题；不确定就直说，**不许编造页码、版本号或政策原文**；每段结尾一句话总结 |
| `drill` | 一次只给一道题、**不提前给答案**；题目要能逼你自己想起知识点，不能只考背定义；答完再判，且**指出错在哪一步**而不是只说对错 |
| `review` | 输出**可直接抄进错题本**的内容：① 今天建立/修正了哪几个命题（一句话一条）② 卡住的步骤及原因 ③ 3 道自测题（只给题，答案放最后用 `---` 隔开） |
| `clarify` | 补充具体情况后**重新带上中文教学规则** |

---

## 2. MCP server（7 个工具）

`learnharness-zh/mcp/server.mjs`，stdio 协议 `2024-11-05`，**零依赖**。

```jsonc
{
  "mcpServers": {
    "lh-study": {
      "command": "node",
      "args": ["<绝对路径>/learnharness-zh/mcp/server.mjs"],
      "env": { "LH_BASE_URL": "http://127.0.0.1:3000" }
    }
  }
}
```

| 工具 | 入参 | 作用 |
|---|---|---|
| `lh_health` | 无 | 实例是否在线 + 可用模型数 |
| `lh_lesson` | `topic`（必填）`goal` `level` `minutes` | 开一节中文课，返回 `chatId` 与第一段回复 |
| `lh_ask` | `chatId` `text`（均必填） | 发一条并等本轮结束，返回老师回复原文 |
| `lh_drill` | `chatId`（必填）`weak` | 要一道练习题 |
| `lh_review` | `chatId`（必填） | 复盘成错题本内容 |
| `lh_list` | 无 | 列出学习会话（id / 标题 / 是否在跑） |
| `lh_graph` | 无 | 取知识图谱，用于跨会话衔接 |

> MCP 侧**只有 7 个工具**：`send` / `watch` / `show` / `new` / `models` 没有对应工具，
> 需要它们就走 CLI。

---

## 3. 排错

| 现象 | 原因 | 怎么办 |
|---|---|---|
| `{"ok":false,"error":"未知命令：xxx"}` | 命令名拼错 | `lh help` |
| `{"ok":false,"error":"用法：lh ask <chatId> \"你要说的话\""}` | 少参数 | 按用法补齐 |
| `{"ok":false,"error":"请求超时（20000ms）：..."}` | 实例没起来或太慢 | `cd learnharness && npm run dev`，或设 `LH_BASE_URL` |
| `{"ok":false,"error":"HTTP 404 .../api/chats"}` | **接口对不上**：连的不是 LH，或版本不兼容 | 换端口 / 起真正的 LH 实例 |
| `{"ok":false,"error":"创建会话失败：返回里没有 id"}` | LH 的 `/api/chats` 返回结构变了 | 对照 LH 版本 |
| `health` 显示 `models:0` | 没配模型 **或** 连错了服务 | 跑 `lh list`，404 就是连错了 |
| `ask` 的 `settled:false` | **没收到 `turn-settled` 事件** | `lh watch <chatId>` 看事件流 |
| `ask` 的 `text` 为空 | 没收到 `message_update` 事件 | 同上 |

### SSE 事件协议（排障必备）

`ask` / `watch` / `lesson` / `drill` 都读 `GET /api/chats/<id>/stream`：

| 事件 | 作用 |
|---|---|
| `message_update` | 携带老师消息（`message.content` 是文本或 `{type:"text",text}` 分片数组）——**`text` 从这里来** |
| `turn-settled` | 本轮结束——**`settled` 只在这个事件出现时才为 true** |
| `error` | 本轮出错（`errorText`） |

**LH 版本一变事件名，`text` 就会静默变空**（不报错，`settled` 也可能仍为 true）。
这时用 `lh watch <chatId>` 把事件流打出来对照上表。

---

## 4. 界面汉化脚本（改 LH 源码，可回滚）

| 命令 | 作用 |
|---|---|
| `node scripts/zh-scan.mjs --lh=<LH源码目录> --out=zh/ui-strings.json` | 盘点源码里**用户可见**的英文串（当前 468 条） |
| `node scripts/zh-apply.mjs --lh=<LH源码目录>` | **预演**：只打印将要替换的位置（当前 122 处），不落盘 |
| `node scripts/zh-apply.mjs --lh=<LH源码目录> --write` | **落盘**：真替换，原文件存 `*.zh.bak` |

映射表在 `zh/zh-map.json`；**没命中的词条会在输出里列出来**——那是补翻的入口。
全量 468 条**不建议一次硬翻**：先跑起来看哪些真的挡路。

---

## 5. 相关文件

| 文件 | 内容 |
|---|---|
| `bin/lh.mjs` | CLI 入口（零依赖，Node 20+） |
| `lib/client.mjs` | HTTP + SSE 客户端（超时与错误分类） |
| `lib/zh.mjs` | 中文教学话术模板（开课 / 追问 / 出题 / 复盘） |
| `mcp/server.mjs` | MCP stdio server（7 个工具） |
| `zh/zh-map.json` | 英→中映射表（可持续追加） |
| `zh/ui-strings.json` | 用户可见英文串盘点（自动生成） |
| `test/smoke.mjs` | 假 LH 实例，CLI 与 MCP 端到端断言 |
