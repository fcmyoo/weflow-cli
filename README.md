<div align="center">

<h1>𝗪𝗲𝗙𝗹𝗼𝘄 𝗖𝗟𝗜 <img src="./logo.png" width="280" valign="middle" alt="weflow-cli logo" /></h1>

**简体中文** · [English](./README.en.md)

</div>

**把微信变成你的本地第二大脑。** 聊天记录、公众号、收藏、知识库四件事，全部在本机完成——不登录你的账号，也不上传聊天内容。

**[三分钟上手](#三分钟上手)** · **[能力一览](#它替你做什么)** · **[文档](#文档)** · **[更新记录](./CHANGELOG.md)** · **[反馈问题](https://github.com/zhuobichen/weflow-cli/issues)** · **[与同类怎么选](#与同类工具怎么选)**

[![npm](https://img.shields.io/npm/v/weflow-cli?style=flat-square)](https://www.npmjs.com/package/weflow-cli)
[![Node.js](https://img.shields.io/badge/Node.js-22.13%2B-339933?style=flat-square)](https://nodejs.org/)
[![WeChat](https://img.shields.io/badge/WeChat-4.1.15.56%20tested-07C160?style=flat-square&logo=wechat&logoColor=white)](./docs/PROJECT_STATE.md)
[![Local-first](https://img.shields.io/badge/local--first-zero%20telemetry-8A2BE2?style=flat-square)](./SECURITY.md)
[![License](https://img.shields.io/badge/License-MIT-f4b400?style=flat-square)](./LICENSE)

---

## 它替你做什么

微信只让你在客户端里翻。weflow-cli 把这些数据交回你手里，并且**回答微信自己答不上来的问题**。

| 你想做的事 | 命令 |
| --- | --- |
| 导出聊天记录（HTML / Markdown / JSON / TXT / Excel） | `weflow-cli export "联系人" html` |
| 查某人某段时间说了什么 | `weflow-cli messages "联系人" -n 20` |
| 找一句话在哪说的（可限时间/群聊） | `weflow-cli search-messages -q "关键词" --since 30d` |
| 谁在等我回话 | `weflow-cli awaiting --dry-run` |
| 我答应过谁什么，后来做了没有 | `weflow-cli promises --days 180` |
| 和谁的关系在变淡 | `weflow-cli bonds` |
| 那几年的今天我们在聊什么 | `weflow-cli today --years 1,3,5` |
| 我和他共同在哪些群、谁能引荐 | `weflow-cli network --with "联系人A"` · `--intro "联系人A"` |
| 某个号的观点怎么变的 | `weflow-cli timeline --source "某号"` |
| 公众号日报 + AI 摘要分类（可邮件推送） | `weflow-cli daily --date YYYY-MM-DD` |
| 本地日报阅读器 | `weflow-cli daily-server` |
| 微信收藏检索 | `weflow-cli fav list -t article -k 关键词` |
| 知识库语义检索 / RAG 问答 | `weflow-cli search "问题"` · `weflow-cli chat "问题"` |
| 概念图谱（3D / 2D，双击即开） | `weflow-cli wiki graph --open` · `--flat` |
| 用自然语言问，每条结论挂原话 | `weflow-cli ask "上个月我答应过谁什么"` |
| 接进 Claude Code 等 MCP 客户端 | `weflow-cli mcp-config` |

`ask` 是这些命令的问答外壳：路由 → 取证据 → 判定 → 组句 → 校验。**判不了就写「看不清」**，没实现的路由直接说没实现，不凑答案。默认档位只有你的问题会出网（用于选路由），判定与组句都在本机；`--profile offline` 连问题也不出去。

## 三分钟上手

需要 Node.js 22.13+、Python 3.10+，以及一台已登录微信的电脑。

```powershell
npm install -g weflow-cli
weflow-cli setup        # 建自管 venv 并装 Python 依赖
weflow-cli init         # 关掉微信后运行，按提示重新登录
weflow-cli check        # 体检：依赖、目录、能读几个库
```

`check` 能列出会话就说明真的读到了。想先看一眼再动手：

```powershell
weflow-cli check --report     # 脱敏结论，可直接贴给别人看
weflow-cli sessions
```

安装细节与常见拦截（PowerShell 执行策略、数据目录不在默认位置、Linux 多一步登录授权）见 **[操作与排障手册](./OPERATIONS.md)**；跨电脑部署见 **[部署指南](./docs/SETUP.md)**。

## 与同类工具怎么选

| | weflow-cli | [Moect](https://github.com/mofan6/Moect) | [WeFlow](https://weflow.top) |
| --- | --- | --- | --- |
| 形态 | 命令行 + MCP | 桌面 GUI | 桌面 GUI |
| 聊天记录导出 | ✅ HTML/MD/JSON/TXT/Excel | ✅ 七种格式 | ✅ 多种格式 |
| 公众号日报（抓取＋AI 摘要＋邮件） | ✅ | ❌ | ❌ |
| 个人知识库 / 语义检索 / 概念图谱 | ✅ | ❌ | ❌ |
| MCP / 给 AI 编辑器的工具接口 | ✅ 39 个工具 | ❌ | ❌ |
| 自然语言问答（结果挂证据） | ✅ | ❌ | ❌ |
| Windows | ✅ | ✅ | ✅ |
| Linux | ✅ 已验证 | ❌ | ✅ |
| macOS | ✅ 可用 | ✅ | ⚠️ 需 sudo（见下） |
| 图形界面 | ❌ | ✅ | ✅ |
| 许可证 | MIT | GPL-3.0 | 未标注 |

**一条线分清**：想要**双击就能用的图形界面**，选 Moect / WeFlow；想让聊天记录**变成能被脚本和 AI 调用的数据**，选 weflow-cli。我们不做 GUI，把力气花在了导出格式的可用性、公众号日报、知识库和 39 个工具接口上。

## 平台与验证状态

| 平台 | 已验证的微信版本 | 验证到哪一步 |
| --- | --- | --- |
| Windows 10/11 x64 | **4.1.15.56** | 读库、导出、日报、收藏、朋友圈、MCP 全部实跑 |
| Linux（Ubuntu 24.04） | **4.1.13.26** | `capture-passphrase` → 21 个库中 20 个通过校验 → 会话/消息/日报实跑 |
| macOS（Ventura 13.7.8） | **4.2.1** | 数据目录/账号/版本探测、V2 图片解密、**读库**（`dbkey --scan-macos --save` 拿到 20/21 个库的密钥，`sessions`/`messages` 读到真实数据）都已实跑 |

**没有验证过的**：其他 Linux 发行版（Debian/Fedora/Arch 未实测）、Windows ARM、Windows 上的微信 4.2+。这些环境不保证可用——先跑 `weflow-cli check`，它会报出卡在哪一步。

macOS 详见 [docs/MACOS.md](./docs/MACOS.md)，Linux 详见 [docs/LINUX.md](./docs/LINUX.md) 与 [English](./docs/LINUX.en.md)。

## 边界与隐私

- **本地优先**：默认在本机处理数据，不内置遥测。只有你显式启用的功能会联网——公众号抓取、微信读书同步、你配置的云端 AI、可选的 Bot 通道。**数据库本身从不作为整体上传。**
- **只读打开**：数据库一律只读，不会在微信的库旁留下文件。读库、查询、导出、日报都不需要管理员权限；只有 Linux 上「捕获口令」那一步会请求一次 `sudo`，可用 `--no-sudo` 禁掉。
- **合法使用**：仅限**你自己拥有并登录的微信账号**、在你自己控制的设备上、处理你本人拥有或明确获授权访问的数据。未经他人明确同意，不得用它监控配偶、员工或任何第三方，也不得部署到他人设备或远程静默运行。请同时留意微信服务条款、账号风控与当地法律——第三方工具可能触发账号限制。本项目不构成法律意见。

完整的安全边界（密钥加密、独立密钥缓存、可选明文缓存之间的差别）见 **[SECURITY.md](./SECURITY.md)**。

## 效果一览

**微信收藏检索**（读本地 `favorite.db`，支持类型过滤与关键词搜索）：

```text
$ weflow-cli fav list -n 3

收藏列表 (共 1042 条, 显示 3 条):
[2026/8/21 19:42:42] [文章] "豆包型人格"爆火，可千万别学
    来源: 中国研究生
```

**一次问答，四个环节都在本机**（`ask` 的判定与组句不出网）：

```text
$ weflow-cli ask "上个月我答应过谁什么"
```

它只做一件事：**把已经查得到的东西，整理成你能核对的一段话**。

## 文档

| 想知道什么 | 去哪看 |
| --- | --- |
| 全部命令清单 | [docs/COMMANDS.md](./docs/COMMANDS.md) |
| 常见问题（导出、4.x 能不能读、要不要 root） | [docs/FAQ.md](./docs/FAQ.md) |
| 安装、排障、日常操作 | [OPERATIONS.md](./OPERATIONS.md) |
| 跨电脑部署 | [docs/SETUP.md](./docs/SETUP.md) |
| AI 助手（记忆、工具、面板、场景、技能） | [docs/AGENT.md](./docs/AGENT.md) |
| MCP 集成（32 个工具、权限边界） | [docs/MCP.md](./docs/MCP.md) |
| 架构与模块边界 | [ARCHITECTURE.md](./ARCHITECTURE.md) |
| 设计取舍（为什么这么做） | [docs/DECISIONS.md](./docs/DECISIONS.md) |
| 项目当前能力与限制 | [docs/PROJECT_STATE.md](./docs/PROJECT_STATE.md) |
| 安全与隐私 | [SECURITY.md](./SECURITY.md) |
| 怎么给它加功能 | [docs/EXTENDING.md](./docs/EXTENDING.md) |

AI 成本：日报只有「AI」「学术」两类会送模型生成摘要，其余只打标签；每期日报结尾会写明这一期花了多少（token 数与决策模型费用）。

## 从源码运行

```powershell
git clone https://github.com/zhuobichen/weflow-cli.git
cd weflow-cli
npm install
npm run build
npm run dev -- check
```

跑测试：`npm test`（TypeScript）与 `python -m pytest test/`（Python）。贡献前请读 [CONTRIBUTING.md](./CONTRIBUTING.md)。

## 致谢

感谢以下开源项目与社区的工作：[sqlcipher](https://github.com/sqlcipher/sqlcipher)、[pywxdump](https://github.com/xaoyaoo/PyWXDump)、[WeChatMsg](https://github.com/LC044/WeChatMsg)、[chatlog](https://github.com/sjzar/chatlog)，以及所有提交过 Issue 与 PR 的人。

> *今人不见古时月，今月曾经照古人*
>
> 夫天地者，万物之逆旅也；光阴者，百代之过客也。

## 许可证

![weflow-cli architecture](./docs/images/weflow-architecture.png)

项目分为五个边界清晰的部分：

| 目录 | 职责 |
| --- | --- |
| `bin/` | Commander CLI 入口与交互流程。 |
| `src/core/` | 微信数据目录发现、密钥、NT/WCDB/SQLCipher 数据库访问。 |
| `src/services/` | 聊天、联系人、导出、配置、消息通道等业务能力。 |
| `scripts/` | 公众号日报、阅读器、知识管道、报告和搜索等 Python 工作流。 |
| `mcp-server/` | 供 MCP 客户端调用的 stdio 服务。 |

查看更完整的模块关系与数据流，请阅读 [ARCHITECTURE.md](./ARCHITECTURE.md)。

### weflow-cli Agent

![weflow-cli Agent architecture](./docs/images/weflow-agent-architecture.png)

Agent 用零依赖的词法路由（高频问法直接派发）加 ReAct 循环决定调什么工具，微信 Bot、本机面板与云手机 harness 共用同一个大脑和同一份记忆。它能查询你的微信数据、联网搜索、读取本机文档（PDF / Word / Excel / PPT 等），并从本地 wiki 概念页与 RAG 语义索引两层知识库里检索。自建 harness 专为持久化独立部署，目前处于初步阶段。

完整能力、工具清单、权限与红线见 [AGENT.md](./docs/AGENT.md)；设计取舍见 [DECISIONS.md](./docs/DECISIONS.md)。

## AI 能力与成本

AI 是**可选**的：不配任何 key 时，查询、导出、收藏、朋友圈、日报抓取（`--no-ai`）照常可用。

| 用途 | 走的服务 | 可换 | 没有 key 时 |
| --- | --- | --- | --- |
| 文章摘要 / 标签 | DeepSeek（`deepseek-chat`） | `aiEngine` 可切 OpenAI 兼容端点 | 只抓正文，不做摘要 |
| 主题与相关度分类 | 决策模型 Jev（`jev-latest`） | 官方或第三方中转（`judgeEndpoint`） | 回退到 LLM 解析；`--classifier llm` 强制回退 |
| 语义检索重排 | 同上（决策模型） | 同上 | `--no-rerank` 直接按相似度返回 |
| 本地知识库嵌入 | 阿里云百炼 `text-embedding-v4`（1024 维） | 需改代码 | 语义搜索不可用；关键词检索仍可用 |

**实测成本（2026-11-03，一天 506 篇公众号）**

```
生成 512 次：输入 935,271 / 输出 185,862 tokens
分类 511 次：$0.0626（决策模型按量计费，它自己返回的数值）
嵌入：按索引规模另算（建一次全量索引约 2,400 万 token 量级）
```

一期日报的成本在 **$0.05–0.10** 量级。价格以各供应商当期价目为准，本项目不代收、不加价、不保证可用性。

**失败时怎么办**：决策模型调不通 → 自动回退到 LLM 解析；LLM 也不可用 → 只保留抓取与本地索引，并在输出里说明"这次没有 AI 部分"。不会静默产出半成品而不报错。

**知道花了多少**：每次日报结尾会写一行本次用量（生成 token 数 + 决策模型费用），同时落一份 `.usage.json` 到当天目录。

## 隐私与安全

- 数据库、密钥配置和导出文件默认保留在本机；密钥字段以机器绑定的加密形式存储。
- **对微信数据库一律只读**：没有 `-wal` 时以 `immutable` 方式直接读，有 `-wal` 时读临时副本——两条路径都不会在微信的库旁写入 `-wal` / `-shm`，也不会改变客户端状态。
- **只读副本有回收策略**：带 `-wal` 的库会复制到临时目录再读（不在原库旁写文件）。
  副本按库复用、过期回收（默认 1 小时）、总量超 2 GB 时按最旧清理；
  `WEFLOW_RO_CACHE=off` 改为用完即删，`WEFLOW_TMPDIR` 可把副本放到别的盘。
- **只有一步会请求提权**：`capture-passphrase` 需要 attach 到正在运行的微信进程，普通用户在 Yama 限制下会被拒，工具会自动用 `sudo` 重试一次并说明原因。读库、查询、导出、日报全程都是普通用户权限；不需要这一步时（已有口令）可以跳过，或先用 `--no-sudo` 让它失败而不是提权。
- 涉及 DeepSeek、公众号抓取、微信读书或 MCP 的联网请求仅在你执行相应工作流时发生。
- 使用 `whitelist`、`blacklist` 和 `audit` 管理或审计消息发送；发送前请确认目标联系人与内容。
- 升级微信、切换账号或迁移电脑后，可能需要重新初始化或扫描 NT 密钥。
- `init` 会先验证已有本地配置；验证通过时不再重复捕获密钥。仅在迁移、切换账号或访问失败后使用 `weflow-cli init --refresh`。
- 测试首次初始化或密钥失效时，优先使用 `weflow-cli init --test-missing-keys`；它只在本次运行模拟密钥缺失，不改动已保存配置。实际密钥失效时可使用 `weflow-cli config forget-keys`，该命令仅清除数据库访问密钥并要求确认。
- 不指定日期运行 `weflow-cli daily` 时，会先检查昨天的日报产物；昨天缺少 `README.md`、文章索引或 `index.html` 时，会先补齐昨天，成功后才生成今天。指定 `--date` 或使用 `--dry-run` 时不执行补日报。
- 语音转写用**本机** Whisper 模型（`faster-whisper`），音频不出本机；转写按内容哈希缓存，可中断续跑。它**不保证准确**——方言、口音和背景音都会带来误差，用途是"能搜到说过什么"，不是逐字记录。转写结果只并入短语索引，不进语义索引（不为方言近似文本再付一次嵌入费用）。
- 消息分片按**时间段**切分（`message_0..3.db` 各覆盖一年多），所以"更早的聊天"取决于那段时间对应的分片是否还在本机；`weflow-cli check --report` 会列出每个分片的读取状态。

## 文档与反馈

- [操作与排障手册](./OPERATIONS.md)：初始化、NT 密钥、环境问题和常见错误。
- [朋友圈功能说明](./docs/SNS_GUIDE.md)：`sns` 命令族怎么用、密钥从哪来、只读缓存的前提与排查清单。
- [跨电脑部署指南](./docs/SETUP.md)：从新 Windows 电脑完成完整安装。
- [MCP 集成指南](./docs/MCP.md)：客户端配置、工具范围与安全边界。
- [详细架构说明](./ARCHITECTURE.md)：模块、数据流与实现边界。
- [项目维护状态](./docs/PROJECT_STATE.md)：当前能力、限制、优先级与交接入口。
- [技术决策记录](./docs/DECISIONS.md)：长期维护中的关键设计取舍。
- [扩展指南](./docs/EXTENDING.md)：加一个工具/配置键/命令/MCP 工具/Python 脚本要改哪几处，以及哪条测试会拦你。**目前没有插件加载器**，这份文档说的就是"为什么没有"和"现在怎么加"。
- [分支与合并记录](./docs/BRANCHES.md)：分支用途、合并时间线与并行开发的对齐约定。
- [发布清单](./docs/RELEASING.md)：版本号、打包敏感内容检查、npm 凭据、国内镜像同步。
- [npm 发布速查](./docs/NPM-PUBLISH.md)：404 / 409 / ETARGET 是失败还是在传播，按症状查表。
- [定期体检](./docs/HEALTH-CHECK.md)：一条命令查出版本漂移、分片漏读、会话不更新与导出失败。
- [电子数据证据指南](./docs/EVIDENCE_GUIDE.md)：证据保全、法律边界与使用注意事项。
- [贡献指南](./CONTRIBUTING.md) 与 [安全策略](./SECURITY.md)：开发、反馈和敏感问题处理。
- [变更记录](./CHANGELOG.md)：版本更新摘要。
- [GitHub Issues](https://github.com/zhuobichen/weflow-cli/issues)：请附上脱敏后的命令输出、操作系统、微信版本和复现步骤。

## 致谢与许可

项目借鉴或使用了 [WeFlow](https://github.com/hicccc77/WeFlow)、[koffi](https://koffi.dev/)、[ExcelJS](https://github.com/exceljs/exceljs)、[Scrapling](https://github.com/D4Vinci/Scrapling) 等优秀项目。

采用 [MIT License](./LICENSE) 发布。

> 本项目与微信、腾讯及相关项目不存在官方隶属关系。
