# 端到端配方

每条给：前置条件 → 命令序列 → 产物在哪 → 常见坑。

---

## 配方 A：导出某人的聊天记录

前置：已 `init`；已用 `contacts -k` 确认 wxid。

```bash
# 1. 定位会话（昵称可能重名，先拿 wxid）
weflow-cli contacts -k 昵称关键词 --json

# 2. 先小范围试跑，确认能读到这个会话（export 没有 --dry-run）
weflow-cli export <wxid> json -n 5 --output ./output --json

# 3. 确认无误后全量导出
weflow-cli export <wxid> json --output ./output --media --json
```

产物：`./output/<会话>_<时间戳>.json`，图片与文档落在同目录的 `<会话>_assets/`。

### 格式怎么选

| 需求 | 格式 |
|---|---|
| 喂给程序分析 | `json`（可加 `--contract weflow-v1` 拿稳定字段） |
| 人读、给编辑器 | `md`（图片落盘，正文用相对路径引用） |
| 分享给别人看 | `html`（内嵌图片，单文件） |
| 表格分析 | `excel` |
| 纯文本 | `txt` |

### 坑

- `html` 的 `--media` **不生效**（单文件分享不写文档本体），要文档用 `md`。
- Markdown 导出里表情显示成「（空）」——要真实表情读 JSON（`localType=1`，`content` 内含 `[破涕为笑]` 这类标记）。
- `--full-images` 用原图而非缩略图，慢数倍，但导出物体积相当。
- `--transcribe` 会**把语音音频发到云端 ASR**——涉及出境，加之前跟用户确认。
- 消息按**时间段分片**存在（`message_0..3.db` 各覆盖一年多），"更早的聊天"取决于那个时段的分片还在不在本机。

### 批量导出

```bash
weflow-cli export-batch json --all --max 20 --output ./output --json
weflow-cli export-batch json --batch "序号1,wxid_xxx,昵称" --output ./output --json
```

失败隔离：单个会话失败不影响其余。`--zip` 可逐项打包（只含本次产物，不含输出目录里其它会话）。

---

## 配方 B：公众号日报

```bash
weflow-cli daily --date YYYY-MM-DD --dry-run --json   # 先看会抓什么
weflow-cli daily --date YYYY-MM-DD --yes --json         # 确认后生成
```

产物：`~/.weflow-cli/output/biz-daily/<日期>/`，含 `README.md`（AI 摘要）、文章 HTML、索引页。
阅读器：`weflow-cli daily-server` → http://localhost:8765/

### 坑

- 不传 `--keep-images` 时当天 `images/` 目录**会被删**（每天 0.6~1.3 GB）。
- 每期结尾会写明本次花了多少（token 数 + 费用），当天目录里有 `.usage.json`。
- 决策模型调不通会自动回退 LLM 解析；都不行就只保留抓取与索引，并在输出里说明"这次没有 AI 部分"。
- 深度解析默认关闭，要开加 `--deep`（168 篇从 40 分钟压到约 8 分钟）。
- 只生成指定公众号：`--source "号A" --source "号B"`。
- 持久化来源：`weflow-cli config set dailySources "号A,号B"`。

---

## 配方 C：在全部聊天里找话题

```bash
weflow-cli search "他提过几次加班" --line chat --top-k 10 --json
```

需要 embedding key（`siliconflowApiKey` 或 `dashscopeApiKey`）。

- `--line wiki` 搜知识库，`--line chat` 搜聊天记录，`--line all` 都搜。
- 连语音转写一起搜：`--phrase <词> --line all`。
- **换 embedding provider 后必须 `weflow-cli search-index --full` 重建索引**——
  两家向量空间不同，混用会让检索静默错乱。

---

## 配方 D：带引用的问答（结论挂原话）

```bash
weflow-cli ask "我和她在钱这件事上有没有分歧过？" --json
```

`ask` 的链路是：路由 → 取证据 → 判定 → 组句 → 校验，**每条结论都挂原话**。

- `--profile offline` 不出网（只用本地规则）；`cloud` 全出网；默认 `balanced`。
- `--thread <id>` 让"那后来呢"接上上一轮。

---

## 配方 E：固化争议证据

```bash
weflow-cli evidence <wxid> --output ./output/evidence --case "争议说明" --json
```

产出原始消息 + SHA-256 + 保全说明。

引用时保留「**时间戳 + 发送方 + 消息原文**」三元组，不要引用脱离上下文的单句。
需要 AI 整理争议线索用 `evidence-review`——它**只给线索，不给法律结论**。

---

## 配方 F：查一张图/一个文件在哪

```bash
weflow-cli media --md5 a1b2c3 --type image --json
```

用 `hardlink.db` 把 md5 直接对到本地路径，不扫目录。
`--missing-only` 只列客户端已清理、缓存里没有的。

要**批量导出**解密后的图片与视频：

```bash
weflow-cli media-export --since 2026-11 --out ./output/media --dry-run --json
weflow-cli media-export --since 2026-11 --out ./output/media --json
```

WxAM 原图是 HEVC，**装了 ffmpeg 才能解**（单帧出 `.png`、多帧出 `.gif`）；没有就跳过并提示。

---

## 配方 G：接进 MCP 客户端

```bash
weflow-cli mcp-config > .mcp.json
```

把内容放到 MCP 客户端的配置位置后重启客户端。

**注意**：MCP **默认不是只读**（`capabilities` 的 `safety.mcpDefaultReadOnly` 是 false）。
写操作（`export_chat`）与需确认的调用（`search_chats` / `who_owes_reply` /
`draft_reply` / `search_semantic`）都在工具描述里标着。
**发送消息、发布文章、改配置这三件事没有任何 MCP 工具**——别去找。

---

## 配方 H：建知识库（聊天 → 知识卡 → 概念页）

```bash
weflow-cli chat-notes --days 30 --limit 40 --dry-run --yes --json   # 会话 → 知识卡
weflow-cli wiki compile --source ./output/biz-daily --dry-run --yes --json  # 知识卡 → 概念页
weflow-cli wiki lint --json                                          # 体检：断链/孤儿/空页
weflow-cli wiki graph --flat --open                                   # 导出自包含图谱页
```

**只写本地文件，不发送**。`user-notes` 读你自己写的笔记——**只读，绝不修改**。

---

## 配方 I：让微信助手接管（第二大脑）

```bash
weflow-cli config set deepseekApiKey "sk-..."     # 或 aiBaseUrl + aiModel
weflow-cli login-wechat                            # 扫码绑定消息通道
weflow-cli assistant start                         # 守护进程常驻
weflow-cli assistant status --json
```

助手**默认拒绝所有来信**，必须先配白名单：

```bash
weflow-cli config set assistantWhitelist "你的@im.wechat ID"
```

**不登录微信也能用**：`weflow-cli panel` 打开本机面板，与微信里是**同一个大脑**（同一份记忆、同一条配额）。

隐私档位 `assistantPrivacy`：`strict`（默认，第三方聊天正文不出境）· `balanced` · `open` · `ollama`（完全不出网）。

## 配方 J：让助手读一个本地文档（Word/Excel/PPT/PDF/HTML）

**这是助手侧的能力，CLI 没有对应命令**——`read_document` 是助手的工具。

```bash
# 1. 先确认助手在跑
weflow-cli assistant status --json          # daemonRunning 必须是 true

# 2. 问它（--yes 必需：会调 AI、占配额）
weflow-cli panel --ask "读一下 D:/资料/季度报表.xlsx，告诉我各区域销售额和同比" --yes --json
```

输出是 `{success, status, reply}`，`reply` 是助手的答复原文。

**能读什么**：`.txt` `.md` `.pdf` `.html` `.docx` `.xlsx` `.pptx` `.xls`。

**坑**：

- **依赖五个包**（`beautifulsoup4` / `python-docx` / `openpyxl` / `python-pptx` / `xlrd`）。
  缺包时**只有那一类文件读不了**，其余照常——所以"Excel 读不了但 PDF 能读"就是缺 `openpyxl`。
  装完要**重启守护进程**才生效。
- **HTML 里的 `<script>` 内容不会进正文**（走 BeautifulSoup 解析，脚本先被剥掉）。
- **一次一问**，没有批量模式；要读多个文件就多问几轮。
- 助手**也会记住**这次对话——失败的话（`❌ 大脑暂时离线`）错误文本会进记忆，
  修好后它仍会复述"大脑离线"。修完记得清记忆。

## 配方 K：在命令行问助手一句（不打开面板）

```bash
weflow-cli panel --ask "我最近在等谁回话？按紧急程度排" --yes --json
```

`--scene <id>` 可以只给这一次指定场景，不改会话绑定。

**什么时候用它而不是 CLI**：

| 想要 | 用 |
|---|---|
| 数据（会话列表、消息、导出、检索命中） | CLI 对应命令 |
| 答案（综合、推理、引用原文） | `panel --ask` |
| 读本地文件、联网搜索 | `panel --ask`（CLI 没有） |
