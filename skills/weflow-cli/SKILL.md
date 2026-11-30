---
name: weflow-cli
description: >
  直接调用 weflow-cli 查询、导出与分析本机微信数据。用于：查微信聊天记录、按人或按群搜索消息、
  导出聊天记录为 HTML/Excel/Markdown/JSON/TXT、生成公众号日报、检索微信收藏、查朋友圈缓存、
  语义搜索知识库与聊天、提取待办、查微信读书书架与笔记、关系分析（谁在等我回话/关系温度/
  欠账清单/生意线索/那年今日/共同群与引荐人）、带引用的问答、公众号观点时间线、红包转账流水、
  媒体文件精确定位、聊天证据包固化、读本地文档（Word/Excel/PPT/PDF/HTML）、联网搜索、
  检查与修复助手记忆、接 MCP 到编辑器。
  触发词：微信、WeChat、weflow、聊天记录、聊天导出、聊天搜索、聊天分析、消息记录、
  公众号、公众号日报、订阅号、收藏、朋友圈、知识库、语义检索、待办、微信读书、
  关系分析、共同群、引荐人、证据包、引用转发、读文档、读文件、Word、Excel、PPT、PDF、
  联网搜索、网页搜索、助手记忆、记忆修复。
---

# weflow-cli

把本机微信数据变成可查询、可导出的命令行能力。所有命令**只读本机数据库**，
不上传聊天内容——除非用户显式启用了需要联网的功能（公众号抓取、微信读书、云端 AI）。

## 何时使用

出现下列意图时使用本技能：

| 意图 | 入口命令 |
|---|---|
| 想知道**和某人说了什么** | `messages <talker>` |
| 想要一份**聊天记录存档** | `export <talker> <格式>` |
| 想看**最近有哪些会话** | `sessions` |
| 想查**某人的 wxid** | `contacts -k <关键词>` |
| 想找**收藏里的文章** | `fav list` |
| 想看**公众号最近推了什么** | `daily` / `daily-stats` |
| 想**在全部聊天里找某个话题** | `search <query> --line chat` |
| 想**问一句带引用的**（结论挂原话） | `ask <question>` |
| 想知道**谁在等我回话** | `awaiting` |
| 想看**关系在变冷还是变热** | `bonds` |
| 想查**我答应过谁什么、做了没有** | `promises` |
| 想看**共同在哪些群 / 谁能引荐** | `network` |
| 想看**某号历次说法的时间线** | `timeline --source <名>` |
| 想看**红包转账流水** | `ledger` |
| 想**提取待办** | `todos extract` |
| 想找**某个图片/文件在哪** | `media --md5 <前缀>` |
| 想**固化证据** | `evidence <talker>` |
| 想看**朋友圈** | `sns timeline` |
| 想看**微信读书** | `weread shelf` / `weread notes` |
| 想**检查或修复助手的记忆**（摘要被污染、事实核验、重算摘要） | `assistant memory --user <id>` |
| 想**读一个本地文档**（Word/Excel/PPT/PDF/HTML） | `panel --ask`（助手侧有 `read_document` 工具） |
| 想**联网查资料** | `panel --ask`（助手侧有 `web_search` 工具） |
| 想**列出/体检本机技能包** | `skill list` / `skill check` |
| 想把 **weflow-cli 接进 MCP 客户端** | `mcp-config` |

**不用于**：代替用户发送消息（除非用户明确要求且用 `draft --pick N --send`）、
访问他人账号数据、绕过设备权限。

## 两条路：CLI 命令，还是问助手

weflow-cli 有两套能力，**不要混用**：

| 你要做的事 | 走哪条路 | 为什么 |
|---|---|---|
| 查会话、导聊天记录、搜收藏、跑分析、读微信数据 | **CLI 命令** | 直接、可脚本化、只读、无推理成本 |
| **读一个本地文档**（Word/Excel/PPT/PDF/HTML） | **`panel --ask`** | 只有助手有 `read_document` 工具，**CLI 没有对应命令** |
| **联网搜资料** | **`panel --ask`** | 只有助手有 `web_search` 工具，**CLI 没有对应命令** |
| 语义检索、带引用的问答 | CLI `search` / `ask`，或 `panel --ask` | CLI 版只出检索结果；助手版会综合成答案 |

**判断口诀**：要**数据**就用 CLI；要**答案**、要**读外部文件**、要**联网**，就问助手。

### `panel --ask` 的约定

```bash
weflow-cli panel --ask "帮我看看这个 Excel 里的销售数据" --yes --json
```

- **必须带 `--yes`**：不带会返回 `CONFIRMATION_REQUIRED`（它会真的调 AI、占配额）。
- **需要助手在跑**：先 `weflow-cli assistant status --json` 看 `daemonRunning` 是否 `true`；
  没有就先 `weflow-cli assistant start --yes`（启动是后台的，等几秒再问）。
- **一次一问**，没有批量模式。
- 输出：`{success, status, reply}`。`reply` 是助手的答复原文。
- **失败时 `reply` 里是「❌ 大脑暂时离线: ...」**——那是助手侧的报错，
  不是你的问题，按 `references/troubleshooting.md` 的「助手不回话」一节查。

> 助手侧的工具面**随本机配置变化**：没配 embedding key 就没有语义检索，
> 没装 `read_document` 的依赖就读不了 Word/Excel。这些是**助手**的能力，不是 CLI 的——
> `capabilities --json` 的 `read` 段只列 CLI 侧的命令。

### 本机技能包（`skill list`）

weflow-cli 会扫描本机的 `SKILL.md` 技能包（默认在 `~/.claude/skills` 与
`~/.weflow-cli/skills`），并把它们列进助手的每轮提示词——**模型靠这些描述判断
该不该用某个技能**。

```bash
weflow-cli skill list                 # 列出（含压缩后的描述行）
weflow-cli skill list --query vue     # 按 id / 名称 / 描述 / 触发词过滤
weflow-cli skill show <id>            # 打印某个技能的 SKILL.md 正文
weflow-cli skill check --json         # 体检：读不出的、描述缺失的、跨目录撞名的
```

- `skill list` 的描述行是**压缩过的**（描述开头的 gist + 那句「何时该用」），
  **不是原文**。要看完整描述用 `skill show <id>`。
- **描述里必须写清「什么时候该用它」**——那是模型唯一的判断依据。
  描述只讲「这是什么」的技能，模型不会去用。写「Use when the user asks for X」
  比写「X 的详细说明」有用得多。
- `skill check` 会报出**没有 description** 的技能——那种技能模型基本不会用。

## 第 0 步：先探测，再调用

**不要凭记忆猜命令。** weflow-cli 的命令面随版本变化，不同机器的初始化状态也不同。

```bash
bash scripts/preflight.sh
```

输出 JSON，回答三个问题：装没装、初始化了没、**当前版本实际支持什么**。

- `installed: false` → 停止，告诉用户运行 `npm install -g weflow-cli`
- `initialized: false` → 停止，告诉用户运行 `weflow-cli init`（需用户本人操作，工具不能代做）
- 退出码 2 = 未初始化；其余非 0 = 环境有问题

## 调用约定

### 基本形态

```bash
weflow-cli <命令> [子命令] [参数] [选项]
```

**一律加 `--json`**，除非用户明确要人读的排版输出。JSON 输出是稳定的机器契约。

### 参数传递

- **会话标识**：支持 `wxid`、昵称、备注名、**列表序号**。
  优先用 `contacts -k <关键词> --json` 拿到 `wxid` 再传入后续命令——昵称可能重名，
  直接传昵称会匹配歧义。
- **时间范围**：`messages` 用 `-s/--start`、`-e/--end`（时间戳）；
  `export` 用 `--from`、`--to`（日期或 ISO 时间）。
- **数量**：`messages`/`fav list` 的 `-n/--limit` 是条数；`-o/--offset` 是偏移量，用来翻页。
  `export` 的 `-n 0` 表示全量。
- **密钥**：**不要把 API Key 放进命令行**（会进 shell 历史）。用
  `weflow-cli config set-env <配置键> <环境变量名>` 从环境变量写入。
  常用键：`deepseekApiKey`（摘要/起草）、`siliconflowApiKey` 或 `dashscopeApiKey`（语义检索）。

### 写操作的两段式确认

**只读命令**（`sessions` `messages` `contacts` `contact-schema` `fav list` `sns timeline/users/stats`
`bonds` `today` `network` `promises` `leads` `media` `ledger` `daily-stats` `todos list`
`check` `capabilities` `wiki lint` `obsidian *` `skill *` `audit list/stats`
`whitelist list` `blacklist list` `scan` `extras`）→ 可直接执行。

**写操作**（`export` `export-batch` `fav export` `evidence` `emoji export` `media-export`
`todos done/undone/rm` `config set` `daily` `daily favorites *` `search-index`
`wiki compile` `vault *` `import qchat` `assistant start/stop` `login-wechat`
`panel --ask`）→
**先预览，把预览结果告诉用户，得到确认后再执行**。这是工具内建的约定，不要跳过。

> **不是每个写命令都有 `--dry-run`。** 大多数有（`daily` `search-index` `wiki compile`
> `todos done` `media-export` 等），但 `export` / `export-batch` / `fav export` **没有**——
> 它们靠 `--json` 输出机器可读结果，或用 `-n <小数量>` 先小范围试跑。
> 不确定就先 `weflow-cli <命令> --help` 看选项。

### 结果回传

- 工具结果**逐条给用户**，不要只说"共 N 条"。
- JSON 里带 `mayHaveMore` / `coverage` / `failure` 字段时**如实转述**——
  结果被截断了就要说截断，不要让用户以为看到的就是全部。
- 读取失败时（`success: false` 或退出码非 0）**原样说明错误**，
  不要把"读取失败"说成"没有消息"。
- 导出类命令的产物落在 `~/.weflow-cli/output/` 或 `--output` 指定处，
  **把路径告诉用户**，并说明是什么格式。

**解析 JSON 时注意**：Node 可能往 **stderr** 写实验性警告
（`ExperimentalWarning: SQLite is an experimental feature`）。
stdout 本身是干净的 JSON——**不要把 stderr 合并进 stdout 去解析**，否则 JSON 会失败。
需要看警告就单独读 stderr。

### 常见返回结构（实测）

不同命令的 JSON 形状不一样，别想当然：

| 命令 | 形状 | 注意 |
|---|---|---|
| `sessions` | `{success, sessions[]}` | `-n` 取最近优先的前 N 个（2026-11-23 起生效；旧版返回全部） |
| `messages` | `{success, talker, messages[]}` | `createTime` 是**秒级**，`new Date(createTime * 1000)`；`isSend` 区分"我"和对方 |
| `contacts` | `{success, contacts[]}` | `-n` 生效。字段 `username`（可直接当 talker 传）+ `displayName` |
| `fav list` | `{success, favorites[], total}` | **没有 `title` 字段**；字段是 `local_id`/`server_id`/`type`/`type_name`/`update_time`/`from_user`/`chat_name`，正文不在列表里 |
| `bonds` | `{success, counts, cooling[], heating[], onlyWechat[], suspectService[], dropped[]}` | **分组结构不是数组**；另含 `readsLocalData`/`invokesAI`/`writesFiles` 三个布尔，说明安全边界 |
| `capabilities` | `{schema, version, agentVersion, compatibility, read, primitives, workflows, safety}` | `safety.mcpDefaultReadOnly` 是 `false`——**MCP 默认不是只读**；`agentVersion` 是助手自己的版本号（与 npm 包版本解耦） |
| `panel --ask` | `{success, status, reply}` | `status` 是 `replied`；**`reply` 里可能是「❌ 大脑暂时离线」**——那是助手侧报错，要照实转述 |
| `assistant status` | `{success, daemonRunning, aiConfigured, privacyMode, memoryBucket, panelPort, ...}` | `daemonRunning: false` 时 `panel --ask` 会报 `PANEL_NOT_RUNNING`；`memoryBucket` 就是 `assistant memory --user` 的值 |

**昵称可能有特殊字符**（emoji、少数民族文字、组合字符），打印时注意转义，
不要假设 `name` 是干净的中文。

### 退出码约定

| 退出码 | 含义 |
|---|---|
| 0 | 成功 |
| 1 | 失败。stdout 里有 `{success:false, code:"...", error:"..."}`，**原样转述**（错误信息常自带下一步建议） |
| 2 | preflight 专用：工具可用但数据未初始化 |

## 绝不做的事

| 动作 | 为什么 |
|---|---|
| 自动发消息（`send`、`draft --pick N --send`） | 会真的发出去。除非用户明确说"发"，且 `--pick N --send --yes` 两步齐全 |
| `vault sync` | 会 `git push` 到远端仓库 |
| `daily --email` / `--mail-to` | 会把内容发到外部邮箱 |
| 修改或删除用户原始微信数据 | 工具全程只读打开数据库，这是不可破的边界 |
| 把密钥写在命令行里 | 会进 shell 历史 |

## 能力清单

**不写死**——用 `weflow-cli capabilities --json` 现场查（preflight 已包含）。
该输出里 `read.<能力>.cli` 是当前版本支持的命令路径，`mcp` 是对应 MCP 工具名，
`safety` 段记录了哪些需要 `confirm`、哪些会写文件、哪些会调云端模型。

命令详解见 `references/commands.md`，端到端配方见 `references/workflows.md`，
报错排查见 `references/troubleshooting.md`。

## 合法与隐私边界

- 仅处理**用户本人拥有并登录的账号**在自己设备上的数据。
- 未经他人明确同意，不得用于监控配偶、员工或任何第三方。
- 数据库一律只读打开，不会改写客户端状态。
- 涉密/争议场景优先用 `evidence` 固化（原始消息 + SHA-256 + 保全说明）。
