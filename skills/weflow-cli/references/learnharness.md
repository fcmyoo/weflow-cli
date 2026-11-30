# LearnHarness 中文版（`lh`）——学科技能

> 这是**本仓库自带的第二套封装**（`learnharness-zh/`）：把 LearnHarness
> （一个「教你硬知识」的 AI 学习智能体）包成国内学习场景能用的形态。
>
> **它和 weflow-cli 主 CLI 是两套东西**：主 CLI 管你的**微信数据**，
> `lh` 管你的**学习对话**。两者互不依赖，可以只用其一。

---

## 0. 前置条件：LearnHarness 得先跑起来

`lh` 是**客户端**，不是模型。它要连到一个正在运行的 LearnHarness 实例：

```bash
cd ../learnharness && npm ci && npm run plugins:setup && npm run dev   # → http://localhost:3000
```

| 项 | 值 |
|---|---|
| 环境变量 | `LH_BASE_URL`（默认 `http://127.0.0.1:3000`） |
| 临时覆盖 | 任何命令加 `--base=http://127.0.0.1:3100` |
| 进程内默认超时 | HTTP 请求 20 秒；**等老师回复 180 秒** |
| 运行时 | Node 20+，**零第三方依赖** |

**先探活再干活**——`lh health` 返回 `models:0` 有**两种**含义，
两种都会让后面每一步失败，但原因不同：

1. 实例在跑，但**没配模型**；
2. **连上的根本不是 LearnHarness**（本机实测：3000 端口有别的 HTTP 服务，
   `/api/models` 返回空数组、`/api/chats` 返回 404——`health` 照样返回
   `{"ok":true,...,"models":0}`，**看起来一切正常**）。

所以 `models:0` 要**再确认一次**：跑 `lh list`，若报 `HTTP 404 .../api/chats`
就说明接口对不上（实例不对或版本不兼容），而不是模型没配。

```bash
node learnharness-zh/bin/lh.mjs health
# → {"ok":true,"base":"http://127.0.0.1:3000","models":3}
```

---

## 1. CLI 命令（14 个）

**通用约定**（源码 `bin/lh.mjs`）：

- **默认输出单行 JSON**；加 `--json` 缩进成多行。
- **旗标值必须用等号**：`--topic=导数`。写成 `--topic 导数` 会**静默出错**——
  `--topic` 被当成布尔真值 `true`，`导数` 落到位置参数里而被忽略。
  实测（假实例）：

  ```bash
  node $LH lesson --topic 导数
  # → {"ok":true,"chatId":"...","topic":true,...}     ← topic 是 true，不是导数
  # 发给老师的正文是：「我想学：true」                   ← 静默把错内容喂给模型
  ```

  **不报错、不 exit 1、只是内容错了**——这是最容易被忽略的一类坑。
  记法：凡是带值的旗标，一律 `--键=值`。
- 失败时输出 `{"ok":false,"error":"...","status":...}` 并 **exit 1**。
- 位置参数：`lh ask <chatId> "文本"`（`chatId` 第一个，其余全部拼成文本）。

| 命令 | 作用 | 参数 / 旗标 |
|---|---|---|
| `lh health` | 探活 + 数模型 | 返回 `{ok, base, models, sample}`；`models:0` = 没配模型 |
| `lh models` | 模型目录 | — |
| `lh list` | 会话列表 | — |
| `lh show <chatId>` | 单个会话详情 | — |
| `lh graph` | 知识图谱（命题节点 + 推理边） | — |
| `lh new` | **新建空会话（不发言）** | `--title=<标题>` `--kind=<类型>`（如 `practice`） |
| `lh send <chatId> "文本"` | 只发不等回复 | 返回 `{ok, chatId, sent}`（`sent` 是字数） |
| `lh ask <chatId> "文本"` | **发一条并等到本轮结束**（最常用） | `--timeout=<毫秒>`；返回 `{ok, chatId, text, settled}` |
| `lh watch <chatId>` | 只看 SSE 事件（**排障用**） | `--timeout=<毫秒>`；带 `events` 全量事件流 |
| `lh lesson --topic=<主题>` | **一条龙开课**：建会话 + 中文开场 + 等首轮回复 | `--goal=<目标>` `--level=<水平>` `--minutes=<分钟>` `--kind=<类型>` `--timeout=<毫秒>` |
| `lh drill <chatId>` | 要一道练习题（**不提前给答案**） | `--weak=<易错点>` `--topic=<主题>` |
| `lh review <chatId>` | 复盘成错题本格式 | — |
| `lh clarify <chatId> "补充"` | 追问（带中文教学规则重述） | — |
| `lh help` | 帮助 | — |

### `ask` 与 `send` 的区别

| | `send` | `ask` |
|---|---|---|
| 发出消息 | ✅ | ✅ |
| 等待老师回复 | ❌ 立刻返回 | ✅ 等到本轮结束（SSE） |
| 返回里有正文 | ❌ 只有 `sent` 字数 | ✅ `text` 是老师回复原文 |
| 典型用法 | 连续投递多条 | **绝大多数场景用它** |

### `lesson` 为什么是「一条龙」

它做三件事，顺序固定：**建会话 → 用中文模板发开场 → 等首轮回复**。
开场模板（`lib/zh.mjs` 的 `lessonPrompt`）会要求老师：

1. 先用 **3 个问题**测你现在的理解边界（**不是直接开讲**）；
2. 全程简体中文，术语首次出现给「中文 + 英文原词」；
3. **一次只走一个推理步**，不要一口气讲完整章；
4. 按国内教材/考纲口径：**先结论 → 再依据 → 最后一个自测题**；
5. 不确定就直说，**不许编造页码、版本号或政策原文**；
6. 每段结尾一句话总结这一步成立了什么。

**所以 `lesson` 的返回文本通常不是课文，是老师的 3 个诊断问题**——
要把你的答案用 `lh ask <chatId> "..."` 回给它，才会继续往下教。

### `drill` / `review` / `clarify` 的模板口径

| 命令 | 模板要求 |
|---|---|
| `drill` | 一次只给一道题、**不提前给答案**；题目要能逼你自己想起知识点，不能只考背定义；答完再判，且**指出错在哪一步**而不是只说对错 |
| `review` | 输出**可直接抄进错题本**的内容：① 今天建立/修正了哪几个命题（一句话一条）② 卡住的步骤及原因 ③ 3 道自测题（只给题，答案放最后用 `---` 隔开） |
| `clarify` | 补充具体情况后，**重新带上中文教学规则**（一次一个推理步、先结论后依据等） |

### SSE 事件协议（排查用）

`ask` / `watch` / `lesson` / `drill` 都靠 SSE 等老师回话，
读的是 `GET /api/chats/<id>/stream` 的事件流：

| 事件 | 作用 |
|---|---|
| `message_update` | 携带老师消息（`message.content` 是文本或 `{type:"text",text}` 分片数组）——**`text` 从这里来** |
| `turn-settled` | 本轮结束——**`settled` 只在这个事件出现时才为 true** |
| `error` | 本轮出错（`errorText`） |

**LH 版本一变事件名，`text` 就会静默变空**（不报错，`settled` 也可能仍为 true）。
这时用 `lh watch <chatId>` 把事件流打出来对照上表。

---

## 2. MCP server（7 个工具）

`learnharness-zh/mcp/server.mjs`，stdio 协议 `2024-11-05`，**零依赖**。

接进 MCP 客户端：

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

> MCP 侧**只有 7 个工具**——`send` / `watch` / `show` / `new` 没有对应工具。
> 需要它们就走 CLI。

---

## 3. 界面汉化脚本（改 LearnHarness 源码，可回滚）

| 命令 | 作用 |
|---|---|
| `node learnharness-zh/scripts/zh-scan.mjs --lh=<LH源码目录> --out=zh/ui-strings.json` | 盘点源码里**用户可见**的英文串（当前盘点出 468 条） |
| `node learnharness-zh/scripts/zh-apply.mjs --lh=<LH源码目录>` | **预演**：只打印将要替换的位置（当前 122 处），不落盘 |
| `node learnharness-zh/scripts/zh-apply.mjs --lh=<LH源码目录> --write` | **落盘**：真替换，原文件存 `*.zh.bak` |

映射表在 `learnharness-zh/zh/zh-map.json`，可持续追加。
**没命中的词条会在输出里列出来**——说明还没翻或改了名，这是补翻的入口。

> 全量 468 条**不建议一次硬翻**：先跑起来看哪些真的挡路，再往映射表里加。

---

## 4. 错误怎么读

| 输出 | 含义 | 怎么办 |
|---|---|---|
| `{"ok":false,"error":"未知命令：xxx"}` | 命令名拼错 | 跑 `lh help` |
| `{"ok":false,"error":"请求超时（20000ms）：..."}` | 实例没起来或太慢 | `cd learnharness && npm run dev`，或设 `LH_BASE_URL` |
| `{"ok":false,"error":"创建会话失败：返回里没有 id"}` | LearnHarness 版本不兼容（返回结构变了） | 对照 LH 的 `/api/chats` 返回结构 |
| `{"ok":false,"error":"连接失败..."}` + 提示 `cd learnharness && npm run dev` | 实例没跑 | 同上 |
| `lh health` 的 `models:0` | 实例活着但**没配模型** | 在 LearnHarness 里配置模型，否则每一步都会失败 |
| `ask` 返回 `settled:false` | **没收到 `turn-settled` 事件**——本轮没收敛（被中断，或 LH 的事件名变了） | 换 `lh watch <chatId>` 看 SSE 事件流；`text` 为空多半是同类原因 |
| `ask` 返回 `text:""` 但 `settled:true` | 收到了结束事件但**没有 `message_update` 事件** | `lh watch` 看事件里有没有 `message_update` |

**超时值可以调**：等老师回复默认 180 秒，长课用 `--timeout=600000`。

---

## 5. 一条龙示例

```bash
LH=learnharness-zh/bin/lh.mjs

# 1) 探活（没配模型就别往下走）
node $LH health

# 2) 开课：拿回 chatId，回复通常是 3 个诊断问题
node $LH lesson --topic=导数 --goal=高考能拿分 --level=高一 --minutes=30
# → {"ok":true,"chatId":"...","topic":"导数","text":"...","settled":true}

# 3) 回你的理解
node $LH ask <chatId> "切线斜率我懂，但原函数加常数为什么导数不变我还是没想通"

# 4) 要一道题练手（不提前给答案）
node $LH drill <chatId> --weak=复合函数求导的链式法则

# 5) 收尾：复盘成错题本
node $LH review <chatId>
```

---

## 6. 相关文件

| 文件 | 内容 |
|---|---|
| `learnharness-zh/bin/lh.mjs` | CLI 入口（零依赖） |
| `learnharness-zh/lib/client.mjs` | HTTP + SSE 客户端（超时与错误分类） |
| `learnharness-zh/lib/zh.mjs` | 中文教学话术模板（开课 / 追问 / 出题 / 复盘） |
| `learnharness-zh/mcp/server.mjs` | MCP stdio server（7 个工具） |
| `learnharness-zh/zh/zh-map.json` | 英→中映射表 |
| `learnharness-zh/zh/ui-strings.json` | 用户可见英文串盘点（自动生成） |
| `learnharness-zh/dsh/SKILL.md` | DSH agent 如何调这套东西 |
| `learnharness-zh/test/smoke.mjs` | 假 LH 实例，CLI 与 MCP 端到端断言 |
