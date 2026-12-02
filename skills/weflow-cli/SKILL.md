---
name: weflow-cli
description: >
  直接调用 weflow-cli 查询、导出与分析本机微信数据。用于：查微信聊天记录、按人或按群搜索消息、
  导出聊天记录为 HTML/Excel/Markdown/JSON/TXT、生成公众号日报、检索微信收藏、查朋友圈、
  语义搜索知识库与聊天、提取待办、微信读书书架与笔记、关系分析（谁在等我回话/关系温度/
  欠账清单/生意线索）、带引用的问答、公众号观点时间线、红包转账流水、
  媒体文件定位、聊天证据包固化、读本地文档（Word/Excel/PPT/PDF/HTML）、联网搜索、
  修复助手记忆、头像与表情包、Obsidian 知识库检索、
  把会话/收藏/文章/PDF 整理成知识卡、接 MCP。
  触发词：微信、WeChat、weflow、聊天记录、聊天导出、聊天搜索、聊天分析、
  微信群、群成员、公众号、订阅号、收藏、朋友圈、聊天图片、聊天视频、聊天文件、
  头像、红包、转账、知识库、语义检索、待办清单、微信读书、读书笔记、
  关系分析、共同群、引荐人、证据包、引用转发、读文档、Word、Excel、PPT、PDF、
  联网搜索、助手记忆、记忆修复、Obsidian、笔记、知识卡。
---

# weflow-cli

把本机微信数据变成可查询、可导出的命令行能力。所有命令**只读本机数据库**，
不上传聊天内容——除非用户显式启用了需要联网的功能（公众号抓取、微信读书、云端 AI）。

## 何时使用

出现下列意图时使用本技能。**这是入口索引**：命令按用途分组，
完整选项见 `references/commands.md`。

| 意图 | 命令 |
|---|---|
| **查聊天**：谁在聊、聊了什么、某人 wxid、群成员、头像、未读 | `sessions` `messages` `contacts` `contact-schema` `avatar` `extras` `sync` `cache` |
| **收藏 / 朋友圈 / 媒体**：收藏的文章、朋友圈动态、图片文件在哪 | `fav` `sns` `media` `ledger` |
| **看聊天里的照片 / 视频**：图里是什么、视频在拍什么 | **问助手**（`look_at_image` / `look_at_video`） |
| **导出存档**：聊天记录、批量导出、图片视频、表情包、证据包 | `export` `export-batch` `media-export` `emoji` `evidence` `evidence-review` |
| **搜索与问答**：按意思找、按字面找、带引用的答案、RAG | `search` `chat` `ask` `search-index` |
| **关系洞察**：谁在等我回话、关系冷热、欠账、线索、那年今日、共同群 | `awaiting` `bonds` `promises` `leads` `today` `network` `timeline` |
| **知识库**：概念页、Obsidian、笔记成卡、端到端流水线 | `wiki` `vault` `obsidian` `pipeline` `chat-notes` `fav-notes` `article-notes` `pdf-notes` `user-notes` |
| **公众号**：日报、推送统计、本地阅读器 | `daily` `daily-stats` `daily-server` |
| **微信读书**：书架、笔记划线、统计、书评 | `weread` |
| **待办**：提取、清单、标记完成 | `todos` |
| **助手与 Agent**：记忆修复、面板问答、场景、技能包、插件、评测 | `assistant` `panel` `scene` `skill` `plugin` |
| **统计报告**：月报、年报、消费报告、学习回顾、判断层 | `report` `annual-report` `chat-stats` `review` `decide` `replay` |
| **环境与权限**：体检、初始化、密钥、配置、登录、收发、黑白名单、审计 | `check` `setup` `init` `dbkey` `scan` `capture-passphrase` `config` `login-wechat` `logout-wechat` `send` `listen` `whitelist` `blacklist` `audit` `import` |
| **接入**：MCP 配置、能力清单 | `mcp-config` `capabilities` |

**不用于**：代替用户发送消息（除非用户明确要求且用 `draft --pick N --send`）、
访问他人账号数据、绕过设备权限。

### 助手侧还有 40 个工具（CLI 没有对应命令）

微信里的助手有一整套工具面，**CLI 命令里没有对应物**——要它们就用 `panel --ask`。
完整清单见 `references/assistant-tools.md`；最常用的一组：

`list_sessions` `get_messages` `look_at_image`（看图） `look_at_video`（看视频） `search_chats`（字面搜）
`search_semantic`（按意思搜） `read_document`（本地 Word/Excel/PPT/PDF/HTML）
`draft_reply`（**只起草，绝不发送**） `save_memory` `obsidian_search`

> 工具面**随本机配置变化**。查实际可用：`weflow-cli capabilities --json`。
> 助手侧的命令名是 `mcp__weflow-cli__<工具名>`。

### 插件（`plugin`）

把**外部 MCP server** 的工具并进工具面（进程外运行，**默认逐次确认**）：
`plugin list` `plugin add <目录>` `plugin doctor` `plugin trust <id>` `plugin run <id>`。
**插件起不来时它的工具根本不会出现**（表现为"工具不存在"而不是报错），先跑 `plugin doctor`。

## 两条路：CLI 命令，还是问助手

| 你要做的事 | 走哪条路 | 为什么 |
|---|---|---|
| 查会话、导聊天记录、搜收藏、跑分析、读微信数据 | **CLI 命令** | 直接、可脚本化、只读、无推理成本 |
| **读本地文档**、**联网搜资料**、要**综合答案** | **`panel --ask`** | 只有助手有 `read_document` / `web_search`，**CLI 没有对应命令**；CLI 的 `search`/`ask` 只出检索结果，助手会综合成答案 |
| **看聊天里的照片 / 视频** | **`panel --ask`** | 助手有 `look_at_image` 把图**交给模型看**、`look_at_video` 把视频**交给视觉模型**换一段描述；CLI 只能**导出来** |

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

### 看聊天里的照片与视频（唯一能"看懂"它们的路）

助手有 `look_at_image`（图**交给模型看**）与 `look_at_video`（视频交给**视觉模型**换文字描述）。
**CLI 没有对应命令**——`media` / `media-export` 只能**导出来**。直接问「那张图里是什么」
「那段视频在拍什么」即可。

**两者走不同的路**：图由主模型直接看；视频不行——DeepSeek 的 API **不接受 `video_url`**
（实测 422），走两级：视觉模型描述 → 回灌主模型。默认按**拍摄者视角**说——拍的人当时
在干什么、看到什么；**小字（车牌、招牌）读不准**——同一视频四次四个答案，只要某一样时
传 `focus`（如 `"车牌号"`），仍可能错，让人核对原视频。

限制：`strict` 下两者都不可用；一轮最多两张图、一段视频；`look_at_image` MCP 看不到，
`look_at_video` 返回文本、MCP 可用。**视频取不到是常态**（微信定期清理旧视频）。
详见 `references/assistant-tools.md`。

### 本机技能包（`skill list`）

weflow-cli 扫描本机的 `SKILL.md` 技能包（默认 `~/.claude/skills` 与 `~/.weflow-cli/skills`），
列进助手的每轮提示词——**模型靠这些描述判断该不该用某个技能**。

```bash
weflow-cli skill list                 # 列出（含压缩后的描述行）
weflow-cli skill list --query vue     # 按 id / 名称 / 描述 / 触发词过滤
weflow-cli skill show <id>            # 打印某个技能的 SKILL.md 正文
weflow-cli skill check --json         # 体检：读不出的、描述缺失的、跨目录撞名的
```

- 描述行是**压缩过的**（gist + 「何时该用」），看完整描述用 `skill show <id>`。
- **描述里必须写清「什么时候该用它」**——那是模型唯一的判断依据。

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

**一律加 `--json`**，除非用户明确要人读的排版输出。

### 参数传递

- **会话标识**：支持 `wxid`、昵称、备注名、**列表序号**。
  优先用 `contacts -k <关键词> --json` 拿到 `wxid` 再传入后续命令——昵称可能重名，
  直接传昵称会匹配歧义。
- **时间范围**：`messages` 用 `-s/--start`、`-e/--end`（时间戳）；
  `export` 用 `--from`、`--to`（日期或 ISO 时间）。
- **数量**：`messages`/`fav list` 的 `-n/--limit` 是条数；`-o/--offset` 是偏移量，用来翻页。
  `export` 的 `-n 0` 表示全量。
- **密钥**：**别把 API Key 放进命令行**（会进 shell 历史）。用
  `config set-env <配置键> <环境变量名>` 从环境变量写入（常用键 `deepseekApiKey`、
  `siliconflowApiKey`/`dashscopeApiKey`）。

### 写操作的两段式确认

**只读命令**（不写盘、不联网、不调模型）→ 可直接执行。
**写操作**（产出文件、改配置、联网、调模型）→
**先预览，把预览结果告诉用户，得到确认后再执行**。这是工具内建的约定，不要跳过。

> 哪些是只读、哪些是写：`references/commands.md` 每行都有**标记列**（只读／写盘／联网／Key）。

> **不是每个写命令都有 `--dry-run`**：`export` / `export-batch` / `fav export` **没有**——
> 它们靠 `--json` 或 `-n <小数量>` 小范围试跑。不确定就 `weflow-cli <命令> --help`。

### 结果回传

- 工具结果**逐条给用户**，不要只说"共 N 条"。
- JSON 里带 `mayHaveMore` / `coverage` / `failure` 字段时**如实转述**——
  结果被截断了就要说截断，不要让用户以为看到的就是全部。
- 读取失败时（`success: false` 或退出码非 0）**原样说明错误**，
  不要把"读取失败"说成"没有消息"。
- 导出类命令的产物落在 `~/.weflow-cli/output/` 或 `--output` 处，**告知用户路径**。

**解析 JSON 时注意**：Node 可能往 **stderr** 写实验性警告
（`ExperimentalWarning: SQLite is an experimental feature`）。
stdout 本身是干净的 JSON——**不要把 stderr 合并进去解析**，否则 JSON 会失败。

### 常见返回结构（实测）

不同命令的 JSON 形状不一样，**别想当然**。最容易踩的四个：

| 命令 | 注意 |
|---|---|
| `messages` | `createTime` 是**秒级**（`new Date(createTime * 1000)`）；`isSend` 区分"我"和对方 |
| `fav list` | **没有 `title` 字段**；正文不在列表里 |
| `bonds` | **分组结构不是数组**（`cooling[]`/`heating[]`…） |
| `capabilities` | `safety.mcpDefaultReadOnly` 是 `false`——**MCP 默认不是只读**；`agentVersion` 与 npm 包版本解耦 |

各命令的完整 JSON 形状见 `references/commands.md`。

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
它有**七段**：`read`（能读哪些数据）、**`workflows`（31 条端到端工作流**——
每条给出 preview / execute / **要不要用户确认** / **能不能自动跑**）**、
`primitives`（有 CLI 但故意不给 MCP 的能力，附原因）**、`safety`**（MCP 暴露面、
哪些工具写文件、哪些调云端、消息条数上限）、`compatibility`（实测过的微信版本）、
`schema` / `version` / `agentVersion`。

**`workflows` 段是 agent 的行为契约**——哪条要先预览、哪条要用户点头、
哪条**不能由机器代做**（如 `init` 必须用户本人交互）。
逐条见 `references/capabilities.md`；**配置项**（66 个键）见 `references/config.md`。

命令详解见 `references/commands.md`，助手工具见 `references/assistant-tools.md`，
端到端配方见 `references/workflows.md`，报错排查见 `references/troubleshooting.md`。

> **清单随版本漂**，命令面一变就重跑 `skills/weflow-cli/scripts/` 下的四个脚本
> （三个生成 + 一个 `validate-skill-docs.ts` 校验）。后者会检查命令名/工具名是否存在、
> 表格列数是否与表头一致、关键选项是否还在。
> **文档里的名字写错，agent 会一直去调不存在的命令，而文档不会报错。**

## 合法与隐私边界

- 仅处理**用户本人拥有并登录的账号**在自己设备上的数据。
- 未经他人明确同意，不得用于监控配偶、员工或任何第三方。
- 数据库一律只读打开，不会改写客户端状态。
- 涉密/争议场景优先用 `evidence` 固化（原始消息 + SHA-256 + 保全说明）。
