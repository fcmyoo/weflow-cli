# 命令详解

> 完整参数以 `weflow-cli <命令> --help` 为准；本文件给**用途、关键选项、写/读边界**。
> 命令面随版本变化——先跑 `scripts/preflight.sh` 看当前版本实际支持什么。

## JSON 返回形状（实测，别想当然）

不同命令的 JSON 形状不一样：

| 命令 | 形状 | 注意 |
|---|---|---|
| `sessions` | `{success, sessions[]}` | `-n` 取最近优先的前 N 个（2026-11-23 起生效；旧版返回全部） |
| `messages` | `{success, talker, messages[]}` | `createTime` 是**秒级**（`new Date(createTime * 1000)`）；`isSend` 区分"我"和对方 |
| `contacts` | `{success, contacts[]}` | `-n` 生效。字段 `username`（可直接当 talker 传）+ `displayName` |
| `fav list` | `{success, favorites[], total}` | **没有 `title` 字段**；字段是 `local_id`/`server_id`/`type`/`type_name`/`update_time`/`from_user`/`chat_name`，正文不在列表里 |
| `bonds` | `{success, counts, cooling[], heating[], onlyWechat[], suspectService[], dropped[]}` | **分组结构不是数组**；另含 `readsLocalData`/`invokesAI`/`writesFiles` 三个布尔，说明安全边界 |
| `capabilities` | `{schema, version, agentVersion, compatibility, read, primitives, workflows, safety}` | `safety.mcpDefaultReadOnly` 是 `false`——**MCP 默认不是只读**；`agentVersion` 与 npm 包版本解耦 |
| `panel --ask` | `{success, status, reply}` | `status` 是 `replied`；**`reply` 里可能是「❌ 大脑暂时离线」**——那是助手侧报错，要照实转述 |
| `assistant status` | `{success, daemonRunning, aiConfigured, privacyMode, memoryBucket, panelPort, ...}` | `daemonRunning: false` 时 `panel --ask` 报 `PANEL_NOT_RUNNING`；`memoryBucket` 就是 `assistant memory --user` 的值 |

**昵称可能有特殊字符**（emoji、少数民族文字、组合字符），打印时注意转义，
不要假设 `name` 是干净的中文。

## 换引擎前先看实测

**视觉能力各引擎差别很大**，别凭榜单选。实测报告（含每个模型的准确率、速度、价格、
以及踩过的坑）见 **`docs/VISION-MODELS.md`**——2026-12-01 在本机用同一把尺子量过：

- `deepseek-chat` 看图能力实测与 `Qwen3-VL-30B-A3B` **基本等价**，但**快约 10 倍**、
  价格更低；**不支持视频**。
- `Qwen3-VL-30B-A3B-Instruct` 是实测里**唯一真正抽了多帧**的视频模型。
- `Qwen3-VL-8B-Instruct` 的视频能力**是假的**——它只取中间一帧当静态图。
- `Qwen3-VL-32B-Instruct` **不接受** `video_url`（尽管文档说 Qwen3-VL 支持视频）。
- `Qwen3-Omni-30B-A3B-Instruct` 实测最差：漏字、漏位，还**幻觉**出图里没有的词。

复跑：`npx tsx scripts/bench_vision.ts --models <列表> --repeat 3`

## 换引擎前先看实测

**视觉能力各引擎差别很大**，别凭榜单选。实测报告（含每个模型的准确率、速度、价格、
以及踩过的坑）见 **`docs/VISION-MODELS.md`**——2026-12-01 在本机用同一把尺子量过：

- `deepseek-chat` 看图能力实测与 `Qwen3-VL-30B-A3B` **基本等价**，但**快约 10 倍**、
  价格更低；**不支持视频**。
- `Qwen3-VL-30B-A3B-Instruct` 是实测里**唯一真正抽了多帧**的视频模型。
- `Qwen3-VL-8B-Instruct` 的视频能力**是假的**——它只取中间一帧当静态图。
- `Qwen3-VL-32B-Instruct` **不接受** `video_url`（尽管文档说 Qwen3-VL 支持视频）。
- `Qwen3-Omni-30B-A3B-Instruct` 实测最差：漏字、漏位，还**幻觉**出图里没有的词。

复跑：`npx tsx scripts/bench_vision.ts --models <列表> --repeat 3`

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
| `check` | 只读 | 体检：依赖、目录、能读几个库 | `--json` · `--report`（脱敏，可直接贴给别人）`--fix`（**会改配置**，非只读） |
| `setup` | 写盘·联网 | 建自管 Python venv 并装依赖 | `--dry-run` `--yes` `--recreate` `--with-3x` `--with-voice` `--non-interactive` |
| `init` | 写盘 | 发现数据目录 + 提取解密密钥 | `--path <目录>` `--refresh` `--test-missing-keys` `--dry-run` `--search-drives`（跨盘搜标准目录名，耗时较长）`--full-scan`（目录名被改过时的深度扫描）`--passphrase <64位hex>`（跳过自动提取，也可用环境变量 `WEFLOW_PASSPHRASE`） |
| `capture-passphrase` | 联网 | Linux/macOS 捕获微信共享口令（需退出再登录微信） | `--timeout <秒>` `--no-sudo` |
| `config show` | 只读 | 看当前配置（`--json` 脱敏，不含路径/密钥） | `--json` |
| `config set <键> <值>` | 写盘 | 改配置 | `--dry-run` `--yes` |
| `config set-env <键> <环境变量>` | 写盘 | **从环境变量取密钥写入**（推荐姿势） | `--dry-run` `--yes` |
| `config clear` | 写盘 | 清空全部配置（破坏性） | `--dry-run` `--yes` |
| `config forget-keys` | 写盘 | **忘掉已保存的密钥**（换账号或轮换密钥时用；只清密钥，不动其他配置） | `--dry-run` `--yes` |
| `capabilities` | 只读 | **AI 能力清单（唯一事实源）** | `--json` |
| `config set aiEngine <引擎>` | 写盘 | 换 AI 引擎：`deepseek` / `ollama` / `lmstudio`。**换引擎 = 换模型**，能力面随之变（视觉/视频支持不一样） | `--dry-run` `--yes` |
| `config set aiBaseUrl <url>` + `aiModel <名>` | 写盘 | 接**任意 OpenAI 兼容端点**（硅基流动、OpenRouter、302.ai…）。密钥仍读 `deepseekApiKey` 那个键位 | `--dry-run` `--yes` |
| `config set aiEngine <引擎>` | 写盘 | 换 AI 引擎：`deepseek` / `ollama` / `lmstudio`。**换引擎 = 换模型**，能力面随之变（视觉/视频支持不一样） | `--dry-run` `--yes` |
| `config set aiBaseUrl <url>` + `aiModel <名>` | 写盘 | 接**任意 OpenAI 兼容端点**（硅基流动、OpenRouter、302.ai…）。密钥仍读 `deepseekApiKey` 那个键位 | `--dry-run` `--yes` |
| `scan` | 只读 | 扫描数据目录里的账号 | `--path` `--json` |
| `dbkey` | 写盘 | 从运行中的微信进程提取密钥 | `--timeout` `--dry-run` `--yes` `--force`（已有配置也强制重捕）`--scan`（改用内存扫描，不注入 DLL）`--save`（配合 `--scan` 把「盐→密钥」写进配置）`--time-budget <秒>`（`--scan` 的扫描上限，默认 120） |

## 2. 聊天数据查询（多数只读；标「写盘」的除外）

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `sessions` | 只读 | 会话列表 | `-k <关键词>` `-n <条数>`（旧版不生效，2026-11-23 已修）`--json` |
| `messages <talker>` | 只读 | 某会话的消息 | `-n`（条数）`-o`（偏移，翻页）`-s/-e`（时间上下界）`--non-interactive` `--json` |
| `contacts` | 只读 | 联系人（**拿 wxid 用它**） | `-k <关键词>` `-n` `--json` |
| `contact-schema` | 只读 | 群成员 / 联系人扩展字段 | `--contacts` `-n` `--room <群名>`（只读某个群的成员）`--json` |
| `extras [kind]` | 只读 | NT 库里其余的表（general/session/emoticon/solitaire/bizchat） | `--db` `--unread` `--json` |
| `sns timeline` | 只读 | 朋友圈本地缓存 | `-u <wxid>` `-k` `-n` `-o` `--start/--end` `--json` |
| `sns users` / `sns stats` | 只读 | 有动态的人 / 缓存统计 | `--json` |
| `fav list` | 只读 | 微信收藏 | `-t <类型>` `-k <关键词>` `-n` `-o` `--json` |
| `fav set-key` | 写盘 | 给收藏库设置解密密钥 | `--json` |
| `ledger` | 只读 | 红包与转账流水 | `--days` `--talker` `--json` |
| `media` | 只读 | 按 md5 精确找到本地图片/文件/视频 | `--md5 <前缀>` `--type` `--missing-only` `--json` |
| `avatar` | 写盘 | 导出联系人头像 | `--list` `--all` `--out <路径>` `--json` |
| `cache status/list` | 只读 | 数据库缓存状态 | `--json` |
| `cache enable/disable/clear/prune` | 写盘 | 缓存开关与清理（`clear` 清全部，`prune` 按策略淘汰） | `--json` |
| `sync status/verify/cursor-probe` | 只读 | 增量检查点与覆盖报告 | `--json` |

### 关系与分析（全部只读、不联网、不调模型）

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `bonds` | 只读 | 关系温度：谁在冷却、谁在变热、谁只有微信这一条线 | `--days` `--top` `--skip` `--json` |
| `promises` | 只读 | 欠账清单：说过要给谁做什么、做了没有（带原话） | `--days` `--talker` `--limit` `--json` |
| `leads` | 只读 | 生意线索：报价/采购/合作/需求信号 | `--days` `--min-score` `--limit` `--json` |
| `today` | 只读 | 那年今日：几年前在聊什么 | `--years 1,3,5` `--talker` `--json` |
| `network` | 只读 | 共同群 / 谁能引荐 | `--groups` `--with <名字>` `--intro <名字>` `--json` |

## 3. 导出（全部写盘）

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `export <talker> <格式>` | 写盘 | 导出聊天。格式：`json` `txt` `html` `md` `excel` | `-o <输出目录>` `-n`（0=全量）`-d <YYYY-MM-DD>`（仅某天）`--from` `--to`（日期或 ISO 时间）`--media`（一并抽出图片与文档到 `_assets`）`--full-images`（用原图而非缩略图，慢数倍）`--transcribe`（云端 ASR 转写未缓存语音，**音频会出网**）`--contract weflow-v1`（JSON 数据契约：`raw` 或 `weflow-v1`）`--zip` `--password <pw>`（WinZip AES-256 加密，需 `pyzipper`）`--non-interactive`（禁止交互选择，匹配不唯一时返回错误）`--json` |
| `export-batch <格式>` | 写盘 | 批量导出多个会话（失败隔离） | `--batch <逗号分隔>` `--all` `--max` `-o` `--media` `--zip` `--password` `--date` `--from` `--to` `--contract` `--full-images` `--non-interactive` `--json` |
| `fav export <格式>` | 写盘 | 导出收藏（`markdown`/`json`） | `-t` `-k` `-n` `-o <文件>` `--json-result` |
| `evidence <talker>` | 只读 | 证据包（原始消息 + SHA-256 + 保全说明） | `-o <目录>` `--case "<说明>"` `--non-interactive` `--json` |
| `evidence-review <talker>` | 只读 | AI 整理法律争议线索（**不给法律结论**） | `-o` `--allow-cloud`（允许内容出网）`--dry-run` `--yes` `--json` |
| `emoji export` | 写盘 | 导出表情包专辑与收藏表情（需管理员终端） | `-o <目录>` `--json` |
| `media-export` | 写盘 | 解密本地缓存的图片（.dat V2）并复制视频 | `--since <YYYY-MM>` `--until <YYYY-MM>` `--out <目录>` `--workers <n>` `--no-video`（只出图片）`--no-wxam` `--ffmpeg <路径>` `--dry-run` `--json` |

## 4. 分析洞察（多数需联网与 Key）

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `ask <question>` | 联网·Key | **问一句：路由 → 取证据 → 判定 → 组句 → 校验，每条结论挂原话** | `--profile balanced\|offline\|cloud` `--thread <id>` `--fresh` `--json` |
| `awaiting` | 联网·Key | 谁在等我回话（逐会话问判断模型，可能慢） | `--days` `--limit` `--min-prob` `--dry-run` `--yes` `--json` |
| `draft <talker>` | 联网·Key | 起草回复。**默认只出文本**；`--pick N --send` 才真发 | `--count <n>`（候选条数，默认 3）`--pick <n>`（选第几条；**不带 `--send` 时只把那条原文打出来**）`--send`（**必须同时给 `--pick`**，不允许"自己挑一条发"）`--rate-window <ms>` `--rate-max <n>`（发送限流，与 `send` 同一份策略）`--gate-commitment`（承诺未兑现时也拒绝起草，默认只在提示词里约束）`--dry-run` `--yes` |
| `search <query>` | 联网·Key | 语义检索。`--line chat` 搜聊天、`--line wiki` 搜知识库（**默认**）、`--line all` 都搜 | `--top-k <n>`（默认 10）`--line` `--no-rerank`（**不调决策模型重排**，回退到引入重排之前）`--no-hybrid`（不融合本地 BM25 名次；默认融合，门控后实测只增不减）`--rerank-pool <n>`（重排看多少候选，默认 100，越大越准也越贵）`--no-dedup`（不折叠同文本的多号转载；默认折叠，结果带 `duplicateCount`）`--with-text [n]`（给命中挂本地正文）`--fetch-missing [n]`（正文太薄时按 url 抓一次，复用日报缓存）`--mmr`（MMR 去冗余，压近似邻居，牺牲单点召回）`--from <公众号>`（只查这个号，不走向量）`--phrase`（**原样短语本地定位**，FTS5/trigram，不走向量、不出境、不花钱）`--api-key` `--dry-run` `--yes` `--json` |
| `chat [question]` | 联网·Key | RAG 问答 | `--top-k` `--line` `--talker` `--api-key` `--dry-run` `--yes` |
| `timeline --source <名>` | 联网·Key | 某号观点时间线 | `--list` `--limit` `--ai` `--json` |
| `report` | 写盘·联网·Key | 聊天月报（AI 分析任务与回复） | `--month <YYYY-MM>` `--talker` `--from-whitelist` `--no-ai` `--api-key` `-o` `--dry-run` `--yes` |
| `annual-report [年]` | 写盘·联网·Key | 年度数字生活报告 | `--share` `--skip-ai` `--api-key` `--output` `--dry-run` `--yes` |
| `chat-stats` | 写盘·联网·Key | 个人信息消费报告（支付 + 转账） | `--period week\|month` `-o` `--dry-run` |
| `decide --request <file>` | 联网·Key | 本机判断层：state + 类型化问题 → 带概率的答案 | `--ask <文本>` `--over <glob>`（要覆盖哪些问题文件）`--max-chars <n>` `--model` `--dry-run` `--yes` |
| `replay` | 写盘 | 关系网络时间重放 → 可播放的单文件 HTML | `--out <文件>` `--min-weight` `--json` |
| `todos extract` | 写盘·联网·Key | AI 扫描聊天提取待办 | `--days` `--dry-run` `--yes` |
| `todos list/done/undone/rm/remind` | 混合 | 待办清单与状态 | `--status` `--urgency` `--dry-run` `--yes` |

## 5. 公众号日报

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `daily` | 写盘·联网·Key | 抓取 + AI 摘要 + HTML 阅读器 + 行动建议 | `-d <日期>` `--yesterday`（**跑昨天，与时刻无关**，公众号发到 24:00 才停，当晚跑的那天永远不全）`--source <名>`（可重复或逗号分隔）`--no-ai` `--no-summary`（只判断不生成，不需要 DeepSeek key）`--skip-classify` `--keep-images`（**默认删**：每天 0.6–1.3G）`--prefetch-bodies [n]`（先并发抓正文进缓存，抓取阶段全命中，实测 450 篇约 75 分钟 → 秒级）/ `--no-prefetch-bodies` `--deep` `--email` `--mail-to <地址>` `--articles-json <file>`（外部文章 JSON，无需本地库）`--rss-feed <url>` `--rss-opml <file>` `--api-key` `--dry-run` `--yes` `--json` |
| `daily --dry-run` | 只读 | **只预览会抓什么**，不写日报 | `--json` |
| `daily favorites add/remove/sync` | 写盘 | 日报阅读器的本地收藏管理 | `--article <路径>` `-d` `--dry-run` `--yes` |
| `daily-server` | 联网 | 本地阅读器（默认 http://localhost:8765） | `-p <端口>` `--open` `--status` |
| `daily-stats` | 只读 | 公众号推送频率与日报处理频率 | `--days` `--limit` `--json` |
| `review` | 写盘·联网·Key | 生成 AI 学习日报 | `--date` `--engine` `--source` `--api-key` `-o` `--dry-run` `--yes` |

## 6. 知识库

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `search-index` | 写盘·联网·Key | 构建语义索引 | `--full` `--phrase` `--days` `--article-days`（文章线单独算的天数）`--include-imports` `--no-pdf` `--pdf-chunks` `--article-chunk-chars` `--article-chunk-overlap`（PDF/文章的分块粒度与重叠）`--api-key` `--dry-run` `--yes` |
| `wiki compile` | 写盘·联网·Key | 知识卡聚成概念页 | `-l <limit>` `--min-refs` `--source <目录>` `-o` `--refresh-sources` |
| `wiki lint` | 只读 | 知识库体检（断链/孤儿/空页/同名） | `--dir <目录>` `--json` |
| `wiki graph` | 写盘 | 导出自包含概念图谱页面（3D/2D） | `--vault` `-o` `--flat` `--min-degree` `--line` `--open` |
| `vault search <query>` | 只读 | 搜知识库 | `--type` `--line` `--top-k` `--days` `--json` |
| `vault init/notes/enrich/tag/rag` | 写盘 | Vault 维护与问答 | 各有 `--dry-run` `--yes` |
| `vault sync-weread` | 写盘·联网·Key | 把微信读书的笔记并进 Vault | `--dry-run` `--yes` |
| `vault promote` | 写盘 | 把知识卡提升成正式概念页 | `--dry-run` `--yes` |
| `pdf-notes` | 写盘·联网·Key | PDF → 知识卡（本机 OCR 转文字再摘要） | `--pdf <文件>` / `--dir <目录>`（递归找 `*.pdf`）/ `--from-chat`（从聊天里找别人发过的 PDF，读 hardlink.db）`--ocr-root <目录>`（本机 OCR 引擎目录）`--ocr auto\|local\|cloud\|none`（`none` 只抽内嵌文本）`--ocr-model <名>` `--pages <范围>`（例 `1-50`）`--dpi <n>`（渲染精度，默认 200）`--window <n>`（一次喂几页，默认 10）`--no-reuse-ocr`（不复用缓存文字，**不复用更快**：实测 30.9s → 2.3s）`--ocr-only`（**只识别不调模型**，不花钱、不需要 `--yes` 与 API key）`--refresh` `--dry-run` `--yes` `--json` |
| `chat-notes` / `fav-notes` / `article-notes` / `pdf-notes` / `user-notes` | 写盘·联网·Key | 把会话/收藏/文章/PDF/自写笔记整理成知识卡 | `--days` `--limit` `--source` `--dry-run` `--yes`；`chat-notes` 另有 `--transcribe-voice`（语音转写后再摘要，音频出网）；`article-notes` 另有 `--since` `--until` `--topic` `--workers`（并发）`--refresh-summaries` |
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
| `assistant eval` | 联网·Key | 跑助手评测（**说真话**：对照真实调用，不看自我评分） | `--json` |
| `assistant rsi` | 联网·Key | 助手的自我改进循环（基于评测结果迭代） | `--json` |
| `assistant memory` | 混合 | 查看/修复某个记忆桶（摘要、事实、压缩归档） | `--user <id>` `--rebuild-summary` `--reset-summary` `--json` |
| `panel` | — | 本机面板窗口。`--ask "问题"` 可在命令行直接问助手 | `--status` `--ask` `--scene` `--yes` `--dry-run` `--json` |
| `assistant status/start/stop` | 混合 | 助手守护进程的启停与状态。`panel --ask` 依赖它 | `--yes` `--json` |
| `mcp-config` | 只读 | 输出 MCP 配置，接进 Claude Code 等客户端 | `-o <文件>` `--json-result` |
| `skill list/show/check` | 只读 | 本机 SKILL.md 技能包的发现与体检。`skill list` 的描述行是**压缩过的**（gist + 触发条件），不是原文——要看全文用 `skill show <id>` | `--query` `--json` |
| `scene list/show/add/remove/enable/disable/bind/unbind` | 混合 | 会话场景（按会话生效的提示词预设） | `--id` `--name` `--keywords` `--scene` `--dry-run` `--yes` |
| `plugin list/add/remove/enable/disable/trust/untrust/doctor/run` | 混合 | MCP 工具插件（进程外运行，默认逐次确认） | `--yes` `--json` |
| `plugin add <目录>` | 写盘 | 注册一个插件目录（该目录里要有 `weflow-plugin.json`） | `--yes` `--json` |
| `plugin doctor` | 只读 | **逐个启动插件并报告**：能否连通、有哪些工具、声明了什么。插件起不来时它的工具**根本不会出现在工具表里**——表现为「工具不存在」而不是报错，所以先跑它 | `--json` |
| `plugin trust <id>` | 写盘 | 信任该插件：调用它的工具不再需要 confirm（**这是放宽安全边界**，别顺手做） | `--yes` `--json` |
| `plugin run <id>` | 写盘·联网·Key | 跑一次**知识源插件**：产出卡片，交给知识库消费端读一遍 | `--yes` `--json` |

## 9. 系统管理

| 命令 | 标记 | 用途 | 关键选项 |
|---|---|---|---|
| `whitelist add/rm/clear/list` | 混合 | 消息白名单（**助手默认拒绝所有来信**） | `--dry-run` `--yes` |
| `blacklist add/rm/clear/list` | 混合 | 黑名单（优先级高于白名单） | `--reason <文本>` `--dry-run` `--yes` |
| `audit list/stats/clear` | 混合 | 发送审计日志 | `-n` `--failed` `--target` |
| `import qchat <路径>` | 写盘 | 导入 QQ 聊天（qchat-cli 的 JSON 导出，按 messageId 去重） | `--own-id <qq>` `--dry-run` |
| `import list/show` | 只读 | 列出/读回已导入的会话 | `-n` `--json` |
| `login-wechat` | 联网·写盘 | 扫码登录以获得消息收发权限 | `--base-url <url>` `--dry-run` `--yes` `--json` |
| `logout-wechat` | 联网·写盘 | 退出微信消息通道登录 | `--dry-run` `--yes` `--json` |
| `login-wechat` | 联网·写盘 | 扫码登录以获得消息收发权限 | `--base-url <url>` `--dry-run` `--yes` `--json` |
| `logout-wechat` | 联网·写盘 | 退出微信消息通道登录 | `--dry-run` `--yes` `--json` |
| `sync run/status/verify/cursor-probe` | 混合 | 增量同步检查点 | `--since` `--full` `--overlap` |
| `login-wechat` / `logout-wechat` | 写盘·联网 | 绑定/解绑微信消息通道（扫码） | `--dry-run` `--yes` |
| `send <target> <message>` | 写盘·联网 | **发送文本消息** | `--image` `--file` `--rate-window` `--rate-max` `--dry-run` `--yes` |
| `listen` | 写盘·联网 | 监听微信消息 | `--target` |
| `cache enable/disable/clear/prune` | 混合 | 数据库缓存管理 | `--days` |
