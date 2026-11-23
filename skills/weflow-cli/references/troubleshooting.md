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

## 通用的排查顺序

1. `weflow-cli check --json` —— 环境与初始化状态
2. `weflow-cli check --report` —— 脱敏版，可直接贴给 issue
3. `weflow-cli capabilities --json` —— 当前版本实际支持什么
4. `weflow-cli <命令> --help` —— 该命令的真实参数（**不要凭记忆**）
