# MCP × skill：两条路怎么协作

> 这份文档回答一个问题：**当 agent 面前同时有 MCP 工具和本 skill 时，先用哪个、怎么配合。**
> 它是给已经装了 skill 的 agent 看的；没装 skill 的 MCP 客户端靠
> `initialize` 的 `instructions`（那份文本自足，摘了最要紧的边界）。

## 一、先认清手上有什么

| | CLI | 助手（微信 bot / 面板） | MCP |
|---|---|---|---|
| 形态 | 进程，一次一命令 | 常驻守护进程 | 协议 server，工具表常驻 |
| 工具/命令数 | 75 个顶层命令 | 44 个工具 | 41 个工具（40 + `wechat.capabilities`） |
| 拿到契约的方式 | `capabilities --json` | skill 目录 + `list_skills` | `wechat.capabilities` |
| 谁是主语 | 你的终端 | 微信里的那个人 | 调用方（模型） |
| 适合 | 取数据、导出、跑分析 | 有人在微信里问 | 别的 agent 直接接微信数据 |

**三份工具面不是三套能力，是同一套能力的三个入口。** 底层服务代码是同一份
（`src/services/assistantTools.ts`），差别只在**谁在调**和**要不要先拿到契约**。

## 二、MCP 工具的**真实名字**（这里最容易搞错）

MCP 协议里工具名是 `wechat.<名字>`（如 `wechat.list_sessions`）。但 host 把它挂进
agent 工具表时，会加上**服务器名**前缀：

```
mcp__<服务器名>__<工具名>
```

服务器名来自 MCP 配置里的 `mcpServers` 键。`weflow-cli mcp-config` 生成的是
**`weflow`**，所以完整名字是：

```
mcp__weflow__wechat.list_sessions
mcp__weflow__wechat.get_messages
mcp__weflow__wechat.capabilities
```

> ⚠️ **不是** `mcp__weflow-cli__<工具名>`。服务器名是 `weflow`（`mcp-config` 生成的
> 键名），工具名带 `wechat.` 前缀——两处都要对上。写错了 agent 会去找一个
> 不存在的工具，而**不会报错**，只会"工具不存在"。
>
> 若你自己在 MCP 配置里把服务器改名叫别的，前缀跟着改；名字以**你自己的
> `mcpServers` 键**为准。

### 接本地 checkout 时，**别用默认那条**

`weflow-cli mcp-config` 默认生成 `npx -y weflow-mcp`——那拉的是**已发布的 npm 包**，
不是你的本地代码。改了本地仓库也不会生效。要用本地改动：

```jsonc
{
  "mcpServers": {
    "weflow": {
      "type": "stdio",
      "command": "node",
      "args": ["<checkout>/mcp-entry.mjs"],
      "cwd": "<checkout>"
    }
  }
}
```

先在 checkout 里跑 `npm run build`——`mcp-entry.mjs` 加载的是 `dist/`，不是 TypeScript 源码。
（`mcp-config --source` 那条用 `tsx` 直接跑源码，也可以，但它需要 devDependency。）

## 三、协作的四条规矩

### 1. 先拿契约，再动手

MCP 这条路上**没有 CLI**，所以 `weflow-cli capabilities --json` 用不了。
契约从工具表拿：

```jsonc
// 调用 wechat.capabilities，参数 {}
// 返回：{ schema, version, agentVersion, workflows, primitives, safety }
```

`workflows` 段是 31 条端到端工作流，每条写着：

| 字段 | 含义 |
|---|---|
| `preview` | 预览命令（先跑这个，把结果给用户看） |
| `execute` | 真正执行的那条 |
| `confirmationRequired` | 要不要用户点头 |
| `machineExecutionAllowed` | **能不能由机器代做** |
| `interactiveRequired` | 是不是必须用户本人交互 |

**`machineExecutionAllowed: false` 的三条是禁令**：`initialization`（`init`）、
`interactiveKeyCapture`（数据库口令捕获）、`foregroundMessageProcesses`
（`listen` / `assistant run` 前台收发消息）。遇到这三条，**把命令原样告诉用户、
让他自己在终端跑**——不要代跑，也不要换个工具"绕过去"。

### 2. 三个不能代做的，工具表里**故意没有**

MCP 那张表里**没有**发消息、改待办、改配置、写助手记忆的工具。
这不是遗漏，是**刻意的**：这些动作不可撤销，而 MCP 客户端是"别人家的进程"，
那一轮是在什么上下文里决定调用的，服务器看不到。

| 想要 | CLI 有 | MCP 有 | 为什么 |
|---|---|---|---|
| 发消息 | `send` / `draft --send` | ❌ | 不可撤销 |
| 改待办状态 | `todos` | ❌ | 改的是用户的东西 |
| 改配置 | `config set` | ❌ | 影响后续所有调用 |
| 写助手记忆 | `assistant memory` | ❌ | 跨会话持久化 |

**不要用别的工具凑**。比如"导出聊天记录"不等于"发消息"——`export_chat` 只写
`output/exports/` 下的新文件。

### 3. 会出境的四条，先预览再确认

`who_owes_reply` / `search_chats` / `search_semantic` / `draft_reply`
**会把用户数据送到云端模型**。不传 `confirm: true` 只返回**预览**（会送什么、
送给谁、字符数），什么都不会出境。

规矩：**先调一次不带 `confirm` 的，把预览给用户看，用户点头后再带 `confirm: true` 调一次。**

> `draft_reply` **只起草、绝不发送**。它返回候选回复文本，回不回由人决定。

### 4. 失败要照实说

工具返回 `ok: false`、或"没找到""取不到"，就**照实转述**。
特别是**"读取失败"不等于"没有内容"**——微信会清理旧视频和旧图片，
取不到是常态（不是 bug）。把失败说成"没有"，用户就永远不知道自己的数据缺了。

## 四、MCP 与 CLI 怎么分工干活

同一次任务里两者常常都要用：

| 场景 | 用 MCP | 用 CLI |
|---|---|---|
| 「上周谁在等我回话」 | `wechat.who_owes_reply`（先预览） | — |
| 「把这个会话导成 HTML」 | `wechat.export_messages` 取数据 | `export <talker> html` 出文件 |
| 「找三个月前提到 X 的消息」 | `wechat.search_messages` | `search-messages`（同一份索引） |
| 「这批数据做个图」 | `wechat.export_messages` | `export ... excel` + 外部工具 |
| 「初始化微信数据」 | ❌ **不能代做** | ❌ **也不能代做**，让用户自己跑 |

**判断口诀**：**要数据、要导出、要跑分析 → 两条都行，MCP 更省事（不用起进程）；
要写盘、要改配置、要发消息 → 走 CLI，并且先预览。**

### MCP 上多出来的三个（CLI 没有对应命令）

MCP 的工具表比助手侧多三个**手写**工具——它们不在 `TOOL_DEFS` 里，
所以 `references/assistant-tools.md` **不会列它们**（那份是脚本生成的）：

| 工具 | 干什么 | 依赖本地数据 |
|---|---|---|
| `wechat.search_articles` | 搜索已抓取的公众号文章 | `output/biz-daily/` |
| `wechat.get_daily` | 读某天的公众号日报 | `output/biz-daily/` |
| `wechat.get_concept` | 读一个编译好的概念页 | Vault Wiki 输出 |

（在 `docs/MCP.md` 的完整工具表里能查到全部 41 个。）

## 五、`wechat.capabilities` 的分段

| `section` | 返回 |
|---|---|
| `agent`（默认） | `schema` `version` `agentVersion` `workflows` `primitives` `safety` |
| `all` | 全部七段（含 `read` `platform` `compatibility`） |
| `workflows` / `safety` / `primitives` / `read` / `platform` | 单段 |

默认只给 agent 段，因为 `read.cursorReadiness` 那些判据是给**程序**读的，
模型要的是"顺序与禁令"。要全量时传 `section: "all"`。

## 六、还有一层：skill 装在 MCP 客户端里

MCP 客户端的模型如果**同时**装了本 skill，那 skill 是第三层信息源：

- `wechat.list_skills` → 找到 `weflow-cli`
- `wechat.read_skill` → 读它的 `SKILL.md` 正文
- 正文里有 75 个 CLI 命令的完整说明、每条命令的只读/写盘/联网标记、
  参数传递约定、退出码含义——**这些 MCP 工具表里没有**（工具表只有 41 个原子操作）。

三层各管一段：

```
MCP 说明书（instructions）  →  边界与禁令，session 开场就进上下文
MCP 工具（41 个）            →  手，取数据
skill 包（SKILL.md + refs）  →  脑，命令面、配方、排错
```

**MCP 客户端没装 skill 也不至于失控**——`instructions` 里那五条最要紧的边界
是自足的。但**配方和排错只有 skill 有**。
