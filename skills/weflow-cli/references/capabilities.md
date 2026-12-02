# 能力清单全解（`capabilities --json` 七段）

> `weflow-cli capabilities --json` 是**唯一事实源**——它由代码生成，
> 不会与实现脱节。本文件是它的**导读 + 快照**。
>
> **本文件由 `scripts/gen-capabilities-index.ts` 生成**，命令面一变就重跑：
>
> ```bash
> npx tsx skills/weflow-cli/scripts/gen-capabilities-index.ts
> ```

---

## 一、七段分别回答什么问题

| 段 | 回答什么 | 条目数 |
|---|---|---|
| `schema` | 输出格式的版本标识（`weflow-capabilities/v*`） | `weflow-capabilities/v1` |
| `version` | CLI 版本 | `1.23.0` |
| `agentVersion` | **Agent 自身**版本（与 CLI 版本解耦，迭代节奏不同） | 3 |
| `compatibility` | 已验证可用的微信版本——不是它支持的，是**实测过**的 | 1 |
| `read` | **只读数据能力**：`read.<能力>.cli` 是命令路径，`.mcp` 是对应 MCP 工具名 | 25 |
| `primitives` | **原语**：有 CLI 但**故意不暴露给 MCP** 的能力，附 `whyNotMcp` | 1 |
| `workflows` | **端到端工作流**（本文件主体）：每条给出 preview / execute / 确认要求 | 31 |
| `safety` | 安全边界：本地优先、MCP 暴露面、消息条数上限 | 7 |

**用法**：

```bash
weflow-cli capabilities --json                     # 全量
weflow-cli capabilities --json | jq .workflows     # 只看工作流
```

**别只读 `read` 段**——它只是"能读哪些数据"。
**`workflows` 段才是 agent 的行为契约**：哪条流程要先预览、哪条要用户点头、
哪条会真的调云端模型、哪条不能由机器自动跑。

---

## 二、workflows 段：31 条端到端工作流

每条工作流给出：**预览命令**（preview）、**执行命令**（execute）、
以及要不要用户确认 / 要不要显式选择加入 / 会不会调云端模型。

| 工作流 | 做什么 | 预览 | 执行 | 需确认 | 需显式加入 | 云端 | 纯本地 | 机器可执行 |
|---|---|---|---|---|---|---|---|---|
| `initialization` | 发现数据目录、提取解密密钥 | `init --dry-run --json` | `init` |  |  |  |  | ❌ **不能**（须用户交互） |
| `evidencePackage` | 固化证据包（原始消息 + SHA-256 + 保全说明） | `—` | `evidence <talker> --json --non-interactive` |  |  |  | ✅ 需要 | — |
| `sync` | 增量同步某个会话 | `sync run <talker> --dry-run --json` | `sync run <talker> --yes --json` | ✅ 需要 |  |  |  | — |
| `aiAnalysis` | AI 整理法律争议线索（**不给法律结论**） | `evidence-review <talker> --dry-run --json` | `evidence-review <talker> --yes --json` | ✅ 需要 | ✅ 需要 | ✅ 需要 |  | — |
| `messaging` | 往微信发消息（走官方 bot 的既有会话） | `send <target> <message> --dry-run --json` | `send <target> <message> --yes --json` | ✅ 需要 |  |  |  | — |
| `todoMutations` | 勾掉 / 撤销 / 删除待办 | `todos <done\|undone\|rm> <id> --dry-run --json` | `todos <done\|undone\|rm> <id> --yes --json` | ✅ 需要 |  |  |  | — |
| `skills` | 技能包管理 | `—` | `—` |  |  |  |  | — |
| `scenes` | 会话场景（按会话生效的提示词预设） | `scene <add\|remove\|enable\|disable\|bind\|unbind> … --dry-run --json` | `scene <add\|remove\|enable\|disable\|bind\|unbind> … --yes --json` | ✅ 需要 |  |  |  | — |
| `accessControlMutations` | 黑白名单增删 | `<whitelist\|blacklist> <add\|rm> <target> --dry-run --json` | `<whitelist\|blacklist> <add\|rm> <target> --yes --json` | ✅ 需要 |  |  |  | — |
| `secretConfiguration` | 把密钥从环境变量写进配置 | `config set-env <key> <environment> --dry-run --json` | `config set-env <key> <environment> --yes --json` | ✅ 需要 |  |  |  | — |
| `databaseKeyReset` | 清空已记住的数据库密钥 | `config forget-keys --dry-run --json` | `config forget-keys --yes --json` | ✅ 需要 |  |  |  | — |
| `assistantDaemon` | 启停助手守护进程 | `assistant <start\|stop> --dry-run --json` | `assistant <start\|stop> --yes --json` | ✅ 需要 |  |  |  | — |
| `localPanel` | 问助手（本地面板） | `panel --dry-run --json` | `panel --yes --json` | ✅ 需要 |  |  |  | — |
| `messageChannelAuthentication` | 消息通道登录 | `—` | `—` | ✅ 需要 |  |  |  | — |
| `interactiveKeyCapture` | 捕获共享口令（**必须用户本人交互**） | `—` | `—` |  |  |  |  | ❌ **不能**（须用户交互） |
| `foregroundMessageProcesses` | 前台收发消息进程（**必须用户本人交互**） | `—` | `—` |  |  |  |  | ❌ **不能**（须用户交互） |
| `vaultSync` | 把 Vault 推到远端仓库（会 git push） | `vault sync --dry-run --json` | `vault sync --yes --json` | ✅ 需要 |  |  |  | — |
| `vaultInitialization` | 初始化 Vault | `vault init --path <local-directory> --dry-run --json` | `vault init --path <local-directory> --yes --json` | ✅ 需要 |  |  |  | — |
| `semanticIndex` | 构建语义索引（换 embedding 供应商后必须重建） | `search-index --dry-run --json` | `search-index --yes --json` | ✅ 需要 |  |  |  | — |
| `knowledgePipeline` | 端到端知识流水线 | `pipeline run --no-ai --dry-run --json` | `pipeline run --no-ai --yes --json` | ✅ 需要 |  |  |  | — |
| `vaultContentMutations` | 改 Vault 内容 | `—` | `—` | ✅ 需要 |  |  |  | — |
| `dailyFavoriteMutations` | 改公众号日报的收藏项 | `—` | `—` | ✅ 需要 |  |  |  | — |
| `dailyReader` | 起本地阅读器 | `—` | `—` | ✅ 需要 |  |  |  | — |
| `reportGeneration` | 生成报告 | `—` | `—` | ✅ 需要 |  |  |  | — |
| `todoExtraction` | 从聊天里提取待办 | `todos extract --days <n> --dry-run --json` | `todos extract --days <n> --yes --json` | ✅ 需要 |  |  |  | — |
| `vaultRag` | 基于 Vault 的问答 | `vault rag <question> --dry-run --json` | `vault rag <question> --yes --json` | ✅ 需要 |  |  |  | — |
| `semanticQuery` | 语义检索 | `search <query> --dry-run --json` | `search <query> --yes --json` | ✅ 需要 |  |  |  | — |
| `ragChat` | 带引用的问答 | `chat <question> --dry-run --json` | `chat <question> --yes --json` | ✅ 需要 |  |  |  | — |
| `diagnostics` | 诊断 | `—` | `—` |  |  |  |  | — |
| `mcpConfiguration` | 生成 MCP 客户端配置 | `—` | `—` | ✅ 需要 |  |  |  | — |
| `destructiveClear` | **破坏性**清空 | `—` | `—` | ✅ 需要 |  |  |  | — |

**怎么用这一段**：
- `confirmationRequired` = true 的工作流，**必须先跑 preview、把结果告诉用户、拿到确认再执行**。
- `explicitOptIn` = true 的（目前只有 `aiAnalysis`）还需要用户**明确同意**才能调云端模型。
- `cloudRequiresAllowCloud` = true 的还需要 `--allow-cloud` 这类开关。
- `machineExecutionAllowed` = false 的（`initialization`、`interactiveKeyCapture`、
  `foregroundMessageProcesses`）**只能由用户本人交互完成，工具不能代做**——
  这条直接决定 agent 该不该自己动手。
- `previewExposesPaths` = false 的预览**不会把本机路径泄进输出**，可以放心先预览。

---

## 三、safety 段：安全边界

| 项 | 值 | 含义 |
|---|---|---|
| `localByDefault` | true | 默认只在本机跑 |
| `aiDisabledByDefaultForExport` | true | 导出默认**不**调 AI |
| `unknownMessageTypesPreserved` | true | 未知消息类型原样保留 |
| `nonInteractiveTalkerResolution` | true | 会话标识可非交互解析 |
| `mcpDefaultReadOnly` | **false** | **MCP 默认不是只读**——接 MCP 前先读这段 |
| `mcpMessageLimit` | 默认 100，上限 1000 | MCP 一次最多取多少条消息 |

**MCP 暴露面**（`mcpSurface`）：

- 派生规则：assistant tools minus save_memory, look_at_image, set_todo_status, escalate, read_file, read_document, web_search and answer_directly
- 会写文件：`export_chat`
- 会调云端模型：`who_owes_reply`、`search_chats`、`search_semantic`、`draft_reply`
- 调用前需确认：`search_chats`、`who_owes_reply`、`draft_reply`、`search_semantic`

---

## 四、primitives 段：有 CLI、但不暴露给 MCP

### `decide`

- 命令：`decide --request <file> --yes \| decide --over <glob> --ask <text> --yes`
- 预览：`decide --dry-run`
- 确认：✅ 需要
- **不暴露给 MCP 的原因**：an MCP client must not be able to drive local outbound calls

---

## 五、compatibility 段

已实测可用的微信版本：
- **wechat**：4.1.15.56（验证于 2026-10-26）

> 换微信版本后**先跑 `weflow-cli check`**——这一段只说明"验证过哪个版本"，
> 不是"支持哪些版本"。

---

## 相关文件

| 文件 | 内容 |
|---|---|
| `scripts/gen-capabilities-index.ts` | 生成本文件的脚本 |
| `references/commands.md` | 命令与选项全表 |
| `references/assistant-tools.md` | 助手侧 40 个工具（同样由脚本生成） |
| `references/config.md` | 配置键全表 |
