# 配置键全表（68 个）

> 键名、默认值、注释、加密标记**全部从 `src/services/configService.ts` 解析**——
> 上游加一个键，这张表自动跟上。手抄必然漂。
>
> **本文件由 `scripts/gen-config-keys.ts` 生成**，配置项变了就重跑：
>
> ```bash
> npx tsx skills/weflow-cli/scripts/gen-config-keys.ts
> ```

## 怎么改配置

```bash
weflow-cli config show                     # 看当前状态（脱敏）
weflow-cli config set <键> <值> --dry-run  # 先预览
weflow-cli config set <键> <值> --yes      # 真改
weflow-cli config set-env <键> <环境变量> --yes   # **从环境变量取密钥**（推荐）
weflow-cli config clear --yes              # 清空全部（破坏性）
```

> **密钥不要写在命令行**——会进 shell 历史。一律用 `config set-env`。

## 数据目录与密钥（13）

本机微信数据在哪、怎么解密

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `dbPath` | `''` | — | — |
| `wxid` | `''` | — | — |
| `decryptKey` | `''` | 🔒 是 | — |
| `decryptKey3x` | `''` | 🔒 是 | — |
| `dataVersion` | `''` | — | — |
| `dbPath3x` | `''` | — | — |
| `ntDbPath` | `''` | — | — |
| `ntKey` | `''` | 🔒 是 | — |
| `ntSalt` | `''` | — | — |
| `dbKeyMap` | `''` | 🔒 是 | — |
| `contactDbPath` | `''` | — | — |
| `contactKey` | `''` | 🔒 是 | — |
| `contactSalt` | `''` | — | — |

## AI 引擎与密钥（18）

摘要 / 起草 / 决策 / 语音 各用哪家模型

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `aiEngine` | `'deepseek'` | — | — |
| `wereadApiKey` | `''` | 🔒 是 | 微信读书 |
| `deepseekApiKey` | `''` | 🔒 是 | AI 引擎 API Key |
| `typesafeApiKey` | `''` | 🔒 是 | TypeSafe (Jev) 决策模型 API Key —— 日报的主题/相关度判断用它 |
| `dashscopeApiKey` | `''` | 🔒 是 | 阿里云百炼（DashScope）API Key —— 语义检索 / RAG 的 embedding 用它（可回退到这家） |
| `siliconflowApiKey` | `''` | 🔒 是 | 硅基流动（SiliconFlow）API Key —— 语义检索的 embedding 默认用它（免费 BAAI/bge-m3） |
| `visionVideoModel` | `'Qwen/Qwen3-VL-30B-A3B-Instruct'` | — | 视频理解用的视觉模型（走硅基流动）。**与助手主模型分开**： DeepSeek 的 API **不接受 `video_url`**（实测 422：`unknown variant video_url`）， 而助手主模型默认就是 DeepSeek——所以"读视频"这件事只能由另一台模型做： 视频先交给 Qwen3-VL 描述，**描述文本**再回灌给主模型。 默认值 Qwen3-VL-30B-A3B-Instruct：实测只有它真正做多帧时序理解 （8B 只取中间帧、32B 不支持 video_url、Omni 漏字漏位还幻觉）。 |
| `visionVideoPrompt` | `''` | — | 视频理解的视觉提问模板。留空用内置默认（**拍摄者视角**：先说拍的人当时在干什么、 他看到了什么，再说画面里的人——拍摄者本人通常不在画面里；细节最多三句，不罗列物品； 没有文字就不提文字）。 之所以做成配置：不同场景要问的东西不一样。两条**不要退回去**： 1）别退回"把画面里的字抄出来"——实测那句话会逼模型在没有文字的画面上硬解字符， 同一段视频四次给出四个不同答案（见 D-226）。 2）别退回"说说画面里谁在干什么"——那会得到一段画面说明书，答的不是用户问的事 （见 D-227）。只问某一样东西请用 `look_at_video` 的 `focus` 参数，别改这个模板。 |
| `minimaxApiKey` | `''` | 🔒 是 | MiniMax 开放平台 API Key —— 语音转写（asr-1.0）用它；与 DashScope 二存一即可 |
| `judgeProvider` | `'native'` | — | 决策模型走哪条通路：native（默认，api.typesafe.ai）/ openrouter / chat / local（本机决策模型） |
| `openrouterApiKey` | `''` | 🔒 是 | OpenRouter API Key —— judgeProvider=openrouter 时用它（D-120） |
| `openrouterJudgeModel` | `''` | — | OpenRouter 上用的模型 id（默认 typesafe/jev-router，即 TypeSafe 发布的决策模型） |
| `judgeLocalUrl` | `''` | — | 本地决策模型服务地址 —— judgeProvider=local 时用它（默认 http://127.0.0.1:8090，见 D-127） |
| `judgeEndpoint` | `''` | — | Jev（TypeSafe systemone）的 host 覆盖：官方在国区不通，可指第三方中转 |
| `localModel` | `''` | — | 本地推理引擎模型名 (ollama/lmstudio) |
| `aiBaseUrl` | `''` | — | 自定义 AI 端点 (OpenAI 兼容中转站); 设置后云端引擎走此地址 |
| `aiModel` | `''` | — | 自定义端点使用的模型名 |
| `aiApiKey` | `''` | 🔒 是 | — |

## 语义检索（1）

embedding 供应商与索引

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `embeddingProvider` | `'siliconflow'` | — | 语义检索用哪家 embedding：siliconflow（默认，免费 bge-m3）/ dashscope。换这家必须重建索引 |

## 助手（9）

第二大脑的隐私、白名单、路由开关

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `assistantPrivacy` | `'open'` | — | 隐私模式: open \| balanced \| strict，默认 strict |
| `assistantWhitelist` | `''` | — | 助手白名单 (@im.wechat ID, 逗号/空格分隔); 空 = 拒绝所有人 |
| `assistantGroupWhitelist` | `''` | — | 官方通道明确提供群 ID 时才使用；空 = 拒绝所有群 |
| `assistantGroupRequireMention` | `'true'` | — | 群内是否必须明确 @ 机器人；默认开启 |
| `assistantFastRoute` | `'off'` | — | 助手单轮快路径（D-035）：off(默认，与今天逐字段一致) \| log(只记「本来会走哪条」) \| on |
| `assistantLexiconRoute` | `'on'` | — | 词法快路径（D-168/217）：on(默认，无 Jev 时的零依赖兜底) \| log(只记) \| off。零模型调用，见 assistantIntent.ts |
| `assistantPanelUser` | `''` | — | 本机面板用哪个记忆桶（空 = 自动：白名单恰好一条就用它）。见 src/panel/userId.ts |
| `quickReplyContacts` | `''` | — | — |
| `assistantJevDoubleCheck` | `'off'` | — | Jev 双重判断（D-191/217）：off(默认，词法路由已能零依赖兜底) \| log(只判不拦) \| on(判+不符则拦，可手动开) |

## 技能包（2）

技能目录与停用清单

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `skillDirs` | `''` | — | 技能根目录，逗号/分号分隔（默认 `~/.claude/skills,~/.weflow-cli/skills`）。 注意：本服务只展开**开头**那个 `~`，所以多段清单里后面的 `~` 由消费方自己展开。 |
| `skillDisabled` | `''` | — | 被停用的技能 id，逗号分隔。技能自己也能在自己的 SKILL.md 里写 `enabled: false` |

## 公众号日报（7）

日报的来源、主题与邮件

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `dailySources` | `''` | — | — |
| `dailySourceCategories` | `''` | — | 公众号类别映射，JSON 对象：公众号名称或 gh_ ID -> 类别 |
| `dailyExcludeTopics` | `''` | — | 不在日报里出现的主题，逗号分隔（如 新闻,投资）；展示层开关，改它不用重抓 |
| `dailyAiEnabled` | `'true'` | — | — |
| `dailyKeepImages` | `'false'` | — | — |
| `dailyMaxFailureRate` | `''` | — | — |
| `dailyMailTo` | `''` | — | 日报邮件的收件人（`daily --email` 与定时任务用）；空则发给 SMTP 账号自己 |

## 知识库（1）

Vault 与流水线

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `vaultRepo` | `''` | — | Vault & Pipeline |

## 访问控制（4）

黑白名单

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `whitelist` | `[]` | — | 白名单 |
| `blacklist` | `[]` | — | 黑名单 (绝对禁止收发) |
| `whitelistEntries` | `[]` | — | 白名单带昵称: {wxid, displayName, addedAt}[] |
| `blacklistEntries` | `[]` | — | 黑名单带昵称: {wxid, displayName, addedAt, reason?}[] |

## 消息通道（6）

官方通道收发消息

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `wechatOcToken` | `''` | 🔒 是 | 微信消息通道 |
| `wechatOcAccountId` | `''` | — | — |
| `wechatOcBaseUrl` | `''` | — | — |
| `wechatOcSyncBuf` | `''` | — | — |
| `wechatOcContextTokens` | `''` | — | 持久化的 context_token: wxid -> token (加密 JSON 字符串) |
| `wechatMediaDownload` | `'false'` | — | 官方通道的**入站媒体**是否下载到本地（默认 'false'）：'true' 才下载，落到 output/wechat-media/ |

## 收藏与朋友圈（7）

favorite.db / SNS 库

| 键 | 默认值 | 加密 | 说明 |
|---|---|---|---|
| `snsDbPath` | `''` | — | 朋友圈 (SNS) 数据库 |
| `snsKey` | `''` | 🔒 是 | — |
| `snsSalt` | `''` | — | — |
| `favDbPath` | `''` | — | 收藏 (favorite.db) |
| `favKey` | `''` | 🔒 是 | — |
| `favPassphrase` | `''` | 🔒 是 | — |
| `emoticonSeed` | `''` | — | — |

---

## 三条最容易踩的

1. **换 embedding 供应商必须重建索引**。`embeddingProvider` 从 `siliconflow`
   换成 `dashscope` 后，旧的索引**不能用了**——要重跑 `search-index --full`。
2. **`assistantPrivacy` 改严了助手就不回话了**。`strict` 模式下只对白名单里的
   `@im.wechat` ID 应答。**注意源码自身不一致**：字段默认值是 `'open'`，
   而字段注释写的是"默认 strict"——以 `config show` 显示的**当前值**为准。
   改这个键之前先确认 `assistantWhitelist` 里有谁。
3. **`skillDirs` 决定助手能扫到哪些技能包**。默认
   `~/.claude/skills,~/.weflow-cli/skills`；加了新目录要**重启助手**才生效。

## 相关文件

| 文件 | 内容 |
|---|---|
| `scripts/gen-config-keys.ts` | 生成本文件的脚本 |
| `src/services/configService.ts` | 配置的权威定义（键、默认值、加密集合） |
| `references/capabilities.md` | 能力清单全解（七段） |
