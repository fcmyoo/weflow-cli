# 命令详解

> 完整参数以 `weflow-cli <命令> --help` 为准；本文件给**用途、关键选项、写/读边界**。
> 命令面随版本变化——先跑 `scripts/preflight.sh` 看当前版本实际支持什么。

## 标记说明

| 标记 | 含义 |
|---|---|
| **只读** | 不写盘、不联网、不调模型 → 可直接执行 |
| **写盘** | 产出文件或改配置 → 先 `--dry-run`，再 `--yes` |
| **联网** | 会发网络请求 |
| **Key** | 需要 API Key |

---

## 1. 环境与初始化

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `check` | 只读 | 体检：依赖、目录、能读几个库 | `--json` · `--report`（脱敏，可直接贴给别人） |
| `setup` | 写盘·联网 | 建自管 Python venv 并装依赖 | `--dry-run` `--yes` `--recreate` |
| `init` | 写盘 | 发现数据目录 + 提取解密密钥 | `--path <目录>` `--refresh` `--test-missing-keys` `--dry-run` |
| `capture-passphrase` | 联网 | Linux/macOS 捕获微信共享口令（需退出再登录微信） | `--timeout <秒>` `--no-sudo` |
| `config show` | 只读 | 看当前配置（`--json` 脱敏，不含路径/密钥） | `--json` |
| `config set <键> <值>` | 写盘 | 改配置 | `--dry-run` `--yes` |
| `config set-env <键> <环境变量>` | 写盘 | **从环境变量取密钥写入**（推荐姿势） | `--dry-run` `--yes` |
| `config clear` | 写盘 | 清空全部配置（破坏性） | `--dry-run` `--yes` |
| `capabilities` | 只读 | **AI 能力清单（唯一事实源）** | `--json` |
| `scan` | 只读 | 扫描数据目录里的账号 | `--path` `--json` |
| `dbkey` | 写盘 | 从运行中的微信进程提取密钥 | `--timeout` `--dry-run` `--yes` |

## 2. 聊天数据查询（全部只读）

| 命令 | 用途 | 关键选项 |
|---|---|---|
| `sessions` | 会话列表 | `-k <关键词>` `-n <条数>`（旧版不生效，2026-11-23 已修）`--json` |
| `messages <talker>` | 某会话的消息 | `-n`（条数）`-o`（偏移，翻页）`-s/-e`（时间上下界）`--non-interactive` `--json` |
| `contacts` | 联系人（**拿 wxid 用它**） | `-k <关键词>` `-n` `--json` |
| `contact-schema` | 群成员 / 联系人扩展字段 | `--contacts` `-n` `--json` |
| `extras [kind]` | NT 库里其余的表（general/session/emoticon/solitaire/bizchat） | `--db` `--unread` `--json` |
| `sns timeline` | 朋友圈本地缓存 | `-u <wxid>` `-k` `-n` `-o` `--start/--end` `--json` |
| `sns users` / `sns stats` | 有动态的人 / 缓存统计 | `--json` |
| `fav list` | 微信收藏 | `-t <类型>` `-k <关键词>` `-n` `-o` `--json` |
| `ledger` | 红包与转账流水 | `--days` `--talker` `--json` |
| `media` | 按 md5 精确找到本地图片/文件/视频 | `--md5 <前缀>` `--type` `--missing-only` `--json` |
| `avatar` | 导出联系人头像 | `--list` `--all` `--out <路径>` `--json` |
| `cache status/list` | 数据库缓存状态 | `--json` |
| `sync status/verify/cursor-probe` | 增量检查点与覆盖报告 | `--json` |

### 关系与分析（全部只读、不联网、不调模型）

| 命令 | 用途 | 关键选项 |
|---|---|---|
| `bonds` | 关系温度：谁在冷却、谁在变热、谁只有微信这一条线 | `--days` `--top` `--skip` `--json` |
| `promises` | 欠账清单：说过要给谁做什么、做了没有（带原话） | `--days` `--talker` `--limit` `--json` |
| `leads` | 生意线索：报价/采购/合作/需求信号 | `--days` `--min-score` `--limit` `--json` |
| `today` | 那年今日：几年前在聊什么 | `--years 1,3,5` `--talker` `--json` |
| `network` | 共同群 / 谁能引荐 | `--groups` `--with <名字>` `--intro <名字>` `--json` |

## 3. 导出（全部写盘）

| 命令 | 用途 | 关键选项 |
|---|---|---|
| `export <talker> <格式>` | 导出聊天。格式：`json` `txt` `html` `md` `excel` | `-o <输出目录>` `-n`（0=全量）`--from` `--to` `--media` `--full-images` `--transcribe` `--contract weflow-v1` `--json` |
| `export-batch <格式>` | 批量导出多个会话（失败隔离） | `--batch <逗号分隔>` `--all` `--max` `-o` `--media` `--zip` `--password` `--json` |
| `fav export <格式>` | 导出收藏（`markdown`/`json`） | `-t` `-k` `-n` `-o <文件>` `--json-result` |
| `evidence <talker>` | 证据包（原始消息 + SHA-256 + 保全说明） | `-o <目录>` `--case "<说明>"` `--json` |
| `evidence-review <talker>` | AI 整理法律争议线索（**不给法律结论**） | `-o` `--allow-cloud` `--dry-run` `--yes` |
| `emoji export` | 导出表情包专辑与收藏表情（需管理员终端） | `-o <目录>` `--json` |
| `media-export` | 解密本地缓存的图片（.dat V2）并复制视频 | `--since <YYYY-MM>` `--out <目录>` `--dry-run` `--no-wxam` `--ffmpeg <路径>` `--json` |

## 4. 分析洞察（多数需联网与 Key）

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `ask <question>` | 联网·Key | **问一句：路由 → 取证据 → 判定 → 组句 → 校验，每条结论挂原话** | `--profile balanced\|offline\|cloud` `--thread <id>` `--fresh` `--json` |
| `awaiting` | 联网·Key | 谁在等我回话（逐会话问判断模型，可能慢） | `--days` `--limit` `--min-prob` `--dry-run` `--yes` `--json` |
| `draft <talker>` | 联网·Key | 起草回复。**默认只出文本**；`--pick N --send` 才真发 | `--count` `--pick <n>` `--send` `--rate-window` `--dry-run` `--yes` |
| `search <query>` | 联网·Key | 语义检索。`--line chat` 搜聊天、`--line wiki` 搜知识库、`--line all` 都搜 | `--top-k` `--line` `--no-rerank` `--phrase` `--with-text` `--json` |
| `chat [question]` | 联网·Key | RAG 问答 | `--top-k` `--line` `--talker` `--dry-run` `--yes` |
| `timeline --source <名>` | 联网·Key | 某号观点时间线 | `--list` `--limit` `--ai` `--json` |
| `report` | 写盘·联网·Key | 聊天月报（AI 分析任务与回复） | `--month <YYYY-MM>` `--talker` `--from-whitelist` `--no-ai` `-o` `--dry-run` |
| `annual-report [年]` | 写盘·联网·Key | 年度数字生活报告 | `--share` `--skip-ai` `--output` `--dry-run` |
| `chat-stats` | 写盘·联网·Key | 个人信息消费报告（支付 + 转账） | `--period week\|month` `-o` `--dry-run` |
| `decide --request <file>` | 联网·Key | 本机判断层：state + 类型化问题 → 带概率的答案 | `--ask <文本>` `--over <glob>` `--model` `--dry-run` |
| `replay` | 写盘 | 关系网络时间重放 → 可播放的单文件 HTML | `--out <文件>` `--min-weight` `--json` |
| `todos extract` | 写盘·联网·Key | AI 扫描聊天提取待办 | `--days` `--dry-run` `--yes` |
| `todos list/done/undone/rm/remind` | 混合 | 待办清单与状态 | `--status` `--urgency` `--dry-run` `--yes` |

## 5. 公众号日报

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `daily` | 写盘·联网·Key | 抓取 + AI 摘要 + HTML 阅读器 + 行动建议 | `-d <日期>` `--yesterday` `--source <名>` `--no-ai` `--no-summary` `--keep-images` `--deep` `--email` `--dry-run` `--yes` `--json` |
| `daily --dry-run` | 只读 | **只预览会抓什么**，不写日报 | `--json` |
| `daily favorites add/remove/sync` | 写盘 | 日报阅读器的本地收藏管理 | `--article <路径>` `-d` `--dry-run` `--yes` |
| `daily-server` | 联网 | 本地阅读器（默认 http://localhost:8765） | `-p <端口>` `--open` `--status` |
| `daily-stats` | 只读 | 公众号推送频率与日报处理频率 | `--days` `--limit` `--json` |
| `review` | 写盘·联网·Key | 生成 AI 学习日报 | `--date` `--engine` `-o` `--dry-run` |

## 6. 知识库

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `search-index` | 写盘·联网·Key | 构建语义索引 | `--full` `--phrase` `--days` `--include-imports` `--no-pdf` `--dry-run` |
| `wiki compile` | 写盘·联网·Key | 知识卡聚成概念页 | `-l <limit>` `--min-refs` `--source <目录>` `-o` `--refresh-sources` |
| `wiki lint` | 只读 | 知识库体检（断链/孤儿/空页/同名） | `--dir <目录>` `--json` |
| `wiki graph` | 写盘 | 导出自包含概念图谱页面（3D/2D） | `--vault` `-o` `--flat` `--min-degree` `--line` `--open` |
| `vault search <query>` | 只读 | 搜知识库 | `--type` `--line` `--top-k` `--days` `--json` |
| `vault init/notes/enrich/tag/rag` | 写盘 | Vault 维护与问答 | 各有 `--dry-run` `--yes` |
| `chat-notes` / `fav-notes` / `article-notes` / `pdf-notes` / `user-notes` | 写盘·联网·Key | 把会话/收藏/文章/PDF/自写笔记整理成知识卡 | `--days` `--limit` `--source` `--dry-run` |
| `obsidian status/search/read/concept/graph/stats/concepts` | 只读 | 读 Obsidian 库（含**手写笔记**） | `--vault <名>` `--limit` `--json` |
| `pipeline run` | 写盘·联网·Key | 端到端：抓取 → 分类 → 概念页 | `--date` `--interest` `--with-vault` `--with-wiki` `--no-ai` |

## 7. 微信读书

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `weread shelf/notes/search/book/stats/review/discover/profile` | 联网·Key | 书架、笔记划线、搜索、详情、统计、点评、推荐、个人概览 | `-n` `--book-id` `--mode` `--json` |

需要 `wereadApiKey`（从 https://weread.qq.com/r/weread-skills 获取）。

## 8. 助手与 MCP

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `assistant start/stop/status/log/trace` | 混合 | 微信里的第二大脑守护进程 | `--lines` `--last` `--json` |
| `assistant memory` | 混合 | 查看/修复某个记忆桶（摘要、事实、压缩归档） | `--user <id>` `--rebuild-summary` `--reset-summary` `--json` |
| `panel` | — | 本机面板窗口。`--ask "问题"` 可在命令行直接问助手 | `--status` `--ask` `--scene` `--yes` `--dry-run` `--json` |
| `assistant status/start/stop` | 混合 | 助手守护进程的启停与状态。`panel --ask` 依赖它 | `--yes` `--json` |
| `mcp-config` | 只读 | 输出 MCP 配置，接进 Claude Code 等客户端 | `-o <文件>` `--json-result` |
| `skill list/show/check` | 只读 | 本机 SKILL.md 技能包的发现与体检。`skill list` 的描述行是**压缩过的**（gist + 触发条件），不是原文——要看全文用 `skill show <id>` | `--query` `--json` |
| `scene list/show/add/remove/enable/disable/bind/unbind` | 混合 | 会话场景（按会话生效的提示词预设） | `--id` `--name` `--keywords` `--scene` `--dry-run` `--yes` |
| `plugin list/add/remove/enable/disable/trust/untrust/doctor` | 混合 | MCP 工具插件（进程外运行，默认逐次确认） | `--yes` `--json` |

## 9. 系统管理

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `whitelist add/rm/clear/list` | 混合 | 消息白名单（**助手默认拒绝所有来信**） | `--dry-run` `--yes` |
| `blacklist add/rm/clear/list` | 混合 | 黑名单（优先级高于白名单） | `--reason <文本>` `--dry-run` `--yes` |
| `audit list/stats/clear` | 混合 | 发送审计日志 | `-n` `--failed` `--target` |
| `import qchat <路径>` | 写盘 | 导入 QQ 聊天（qchat-cli 的 JSON 导出，按 messageId 去重） | `--own-id <qq>` `--dry-run` |
| `import list/show` | 只读 | 列出/读回已导入的会话 | `-n` `--json` |
| `sync run/status/verify/cursor-probe` | 混合 | 增量同步检查点 | `--since` `--full` `--overlap` |
| `login-wechat` / `logout-wechat` | 写盘·联网 | 绑定/解绑微信消息通道（扫码） | `--dry-run` `--yes` |
| `send <target> <message>` | 写盘·联网 | **发送文本消息** | `--image` `--file` `--rate-window` `--rate-max` `--dry-run` `--yes` |
| `listen` | 写盘·联网 | 监听微信消息 | `--target` |
| `cache enable/disable/clear/prune` | 混合 | 数据库缓存管理 | `--days` |
