# 排查

## `check` 报某个库读不了

- 微信升级过 → 密钥可能失效：`weflow-cli init --refresh`
- 只想要测试不破坏现有配置：`weflow-cli init --test-missing-keys`
- 只清密钥不动别的：`weflow-cli config forget-keys`
- 数据目录不在默认位置：`weflow-cli init --path "D:\WeChat\xwechat_files"`

## `messages` 报"没有消息"但你知道有

**先看是不是读取失败被显示成了空结果。** 1.21.17 起 JSON 输出会带 `failure` 字段且**退出码非 0**。

- 退出码非 0 → 按 `failure` 里的真实原因处理（密钥不匹配 / 表不存在 / 库被占用）
- 真的可能没有 → 消息按**时间段分片**存在（`message_0..3.db` 各覆盖一年多），
  更早的聊天取决于那个时段的分片还在不在本机。
  `weflow-cli check --report` 会列出每个分片的读取状态。

## 昵称匹配不唯一

```bash
weflow-cli contacts -k <关键词> --json    # 先拿 wxid
```

拿到 wxid 后再传入 `messages` / `export`。多个候选时加 `--non-interactive`，
让工具直接报"匹配不唯一"而不是猜一个。

**注意**：匹配只搜 wxid / 昵称 / 备注，**不搜"微信号"别名**。
对方微信号与昵称不一致时，用 `contacts -k <昵称片段>` 找。

## 语义搜索搜不到明明有的内容

1. 索引没建 → `weflow-cli search-index --full`
2. 换了 embedding provider 但没重建索引 → 再次 `--full`（向量空间不同，混用会静默错乱）
3. 搜的是聊天线但用了默认的 `--line wiki` → 加 `--line chat` 或 `--line all`
4. 没有 embedding key → 语义检索不可用，**关键词检索仍可用**

## 日报生成很慢或失败

- 深度解析默认关闭，要开加 `--deep`（168 篇从 40 分钟压到约 8 分钟）
- `classify_daily` / `generate_ai_report` 曾连续四天静默失败（输出根 + key 问题）——
  报错时先确认 `~/.weflow-cli/config.json` 里的 key 与输出根
- 只想抓取不要 AI：`weflow-cli daily --no-ai`

## Python 依赖缺失

```bash
weflow-cli setup      # 建自管 venv（Windows 上用预编译轮，免装编译器）
```

手动装：`python -m pip install -r requirements.txt`。
微信 3.x 的可选依赖：`python -m pip install -r requirements-3x.txt`。

## 朋友圈查不到内容

**朋友圈只读本地缓存，且不自动刷新。** 硬前提是**微信客户端先打开过朋友圈**让动态落盘。

- 需要 Windows + 管理员 + 30 秒内打开微信朋友圈：`weflow-cli sns capture-key`
  （JSON 模式返回 `INTERACTIVE_REQUIRED`，不扫进程）
- `sns stats` 读的是元数据表、`sns timeline` 读的是正文表，**两者新鲜度不同**——
  "stats 在涨"不等于"正文在更新"
- 朋友圈**没有任何导出入口**

## 微信读书报错

需要 `wereadApiKey`，从 https://weread.qq.com/r/weread-skills 获取。
用 `weflow-cli config set-env wereadApiKey WEFLOW_WEREAD_KEY` 从环境变量写入。

## 助手不回话

1. 白名单为空 → **助手默认拒绝所有来信**。
   `weflow-cli config set assistantWhitelist "你的@im.wechat ID"`
2. 会话 24 小时未活跃需重新扫码
3. 守护进程没跑 → `weflow-cli assistant status`
4. 看它最近几轮怎么走的 → `weflow-cli assistant trace --last 3 --json`

## `panel --ask` 回「❌ 大脑暂时离线」

`reply` 里是这句，说明**助手调用模型失败**，不是你的问题。按顺序查：

1. **守护进程是不是旧进程**：改了源码或升级过版本后，跑着的守护进程**还在用旧代码**。
   `weflow-cli assistant stop --yes` 再 `weflow-cli assistant start --yes`，等几秒再试。
   > 这是最常见的一种：代码明明修好了，助手却还在报同一个错——
   > **守护进程加载的是启动那一刻的代码，不热更新**。
2. **看 `assistant status --json`**：`aiConfigured` 必须是 `true`；`daemonRunning` 必须是 `true`。
3. **报错里带 `401`/`403`** → key 不对或没权限 → `weflow-cli config set-env deepseekApiKey <环境变量名>`。
4. **报错里带 `unexpected end of hex escape`** → 请求体里混进了**半个 emoji**
   （孤立代理项）。本 fork 已修（截断改为按码点安全 + 出站前统一清洗），
   旧版本仍会犯——升级并重启守护进程即可。
5. **报错里带 `Failed to parse the request body as JSON`** → 同上，指向同一个病因，
   别被"请求体坏了"带偏（请求体经 `JSON.stringify` 出来必然合法）。

## 助手读不了 Word/Excel/PDF

助手侧 `read_document` 工具依赖五个包：`beautifulsoup4` / `python-docx` / `openpyxl` /
`python-pptx` / `xlrd`。**缺包时只有那一类文件读不了**，其余格式照常。

```bash
~/.weflow-cli/venv/Scripts/python.exe -m pip install beautifulsoup4 python-docx openpyxl python-pptx xlrd
```

> 这五个包**在 `requirements.txt` 里声明着**，但装完 `setup` 仍可能缺——
> 声明与实装是两件事。装完要**重启守护进程**才生效。

## 某个技能模型从来不用 / 助手不知道什么时候该用它

技能描述是模型判断「该不该用这个技能」的**唯一依据**——正文要按需 `read_skill`
才读得到，目录里看不到的技能，模型根本不会去读。

先看它在目录里长什么样：

```bash
weflow-cli skill list --query <技能名>
```

三种常见原因：

1. **描述里没有写「何时该用」**。只写了「这是什么」的技能，模型无从判断。
   补一句 `Use when the user asks for X`（或中文「当用户要 X 时使用」）——
   这是**技能作者**要改，改在那个技能的 `SKILL.md` frontmatter 里。
2. **目录行是被压缩过的**。`skill list` 显示的是「描述开头的 gist + 那句触发条件」，
   不是原文。要看完整描述用 `weflow-cli skill show <id>`。
3. **技能根本没被扫到**。用 `weflow-cli skill check --json` 体检：
   会报出读不出的目录、frontmatter 不闭合的、跨目录撞名的。

> 2026-11-30 修过一次根因：目录行原先按 80 字盲切，本机 55 个超长描述里
> **40 个的触发条件被整段切掉**——技能照常列在那里，模型却不会用。
> 现在改成「从触发关键词的位置开始留」，同一把尺子下丢失降到 11/55
> （那 11 个是描述**本身**就没写触发条件）。

## preflight 报 `initialized: false`

退出码 2 表示**工具可用但数据没初始化**。这时只读命令会返回空——
需要用户本人跑 `weflow-cli init`（要退出微信、可能需要管理员权限），**工具不能代做**。

## 微信版本低于已验证版本

`weflow-cli check --json` 的 `wechatClient.compatibility.verdict` 会给
`older-than-verified` / `newer-than-verified` / `verified`。
低于已验证版本一般兼容；**高于**已验证版本时读不出数据先怀疑这里。

## `sessions -n 8` 返回了一千多条

**已在本机修复**（2026-11-23）。此前 `sessions` 的 `-n/--limit` 不生效，会返回全部会话
（本机实测 1728 条）——`listSessionsDetailed` 收了 limit 却从不使用，NT 后端的
`getSessions()` 也没有 limit 参数（它要跨所有分片聚合才能排序）。

现在截断发生在聚合之后，取的是**最近优先**的前 N 个。若你用的是旧版本：

```bash
weflow-cli --version              # 确认版本
weflow-cli sessions -k 关键词 --json | jq '.sessions[:8]'   # 旧版的变通办法
```

> `contacts -n` 与 `messages -n` 一直生效（走的是另一个实现），只有 `sessions` 有过这个问题。

## 助手的摘要里混进了编造的内容

助手把旧对话压成摘要（L2）时用的是「就地改写」——压进去的原话随后就删了，
所以**摘要一旦混进模型编造的内容，就没有任何办法自动清掉**：模型会在后续对话里
反复复述那句假话。

1.23.0 起可以人工修：

```bash
weflow-cli assistant status --json                    # 先看当前 memoryBucket（就是 --user 的值）
weflow-cli assistant memory --user <bucket> --json            # 先看现状：摘要、事实、压缩归档
weflow-cli assistant memory --user <bucket> --rebuild-summary  # 用归档里的原话重算摘要（会调一次模型）
weflow-cli assistant memory --user <bucket> --reset-summary    # 归档为空时的最后手段：清空摘要
```

**代价要说清楚**：`--reset-summary` 清掉之后，助手**不再知道"之前聊过什么"的概括**，
短期对话体会变差。但事实（L3）与工作窗口（L1）都还在。
`--rebuild-summary` 只覆盖归档里那几批（归档不是完整历史），不是全量重算。

## 助手的工具数与文档对不上

助手工具面随版本变化，且**不同机器上不一样**——工具表按「前置条件是否满足」过滤
（没有 embedding key 就不提供语义检索，没有 wereadApiKey 就不提供微信读书）。

**不要写死工具数量**。要查当前版本实际提供什么：

```bash
weflow-cli capabilities --json
```

`read` 段是「能力 → 命令路径」的映射，`safety` 段记录哪些需要确认、哪些会写文件。
`agentVersion` 是助手自己的版本号（与 npm 包版本解耦）。

## 通用的排查顺序

1. `weflow-cli check --json` —— 环境与初始化状态
2. `weflow-cli check --report` —— 脱敏版，可直接贴给 issue
3. `weflow-cli capabilities --json` —— 当前版本实际支持什么
4. `weflow-cli <命令> --help` —— 该命令的真实参数（**不要凭记忆**）
