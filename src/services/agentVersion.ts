/**
 * Agent 版本号（与 npm 包版本解耦）。
 *
 * npm 的 `1.22.0` 是整个 CLI 的发布版本，跟 GitHub Release 解耦、发版节奏慢；
 * Agent（ReAct 循环、记忆、判断层、红线、知识库检索）迭代频率远高于发版，
 * 所以用这个独立版本追踪 Agent 自身的行为变化。
 *
 * 规则（见 AGENTS.md Documentation Protocol）：
 * - 每次改 Agent 行为（提示词/守卫/工具/记忆/检索/配置默认值）就 bump 这里；
 * - minor：新增能力或行为语义变化；patch：修复/措辞/小调整；
 * - 同时在 docs/AGENT_ITERATIONS.md 顶端加一条带版本号的迭代记录；
 * - 提交信息里带 agent-vX.Y.Z。
 *
 * 单一真相源：`capabilities --json` 从这里读，用户与脚本都能查询当前安装的版本。
 */
export const AGENT_VERSION = {
  version: '1.1.0',
  released: '2026-11-30',
  note: 'fork 本地四项修复：read_document 的五个解析依赖补进 requirements（bs4/python-docx/openpyxl/python-pptx/xlrd，HTML 改走 BeautifulSoup 后 <script> 内容不再漏进正文）；obsidian 三工具在上游重构 HANDLED_TOOL_NAMES 登记机制后补回显式登记，否则模型调它们只会收到"(未知工具)"；截断改为按码点安全（不再切出半个 emoji），出站消息统一清孤立代理项——半个 emoji 曾让助手对所有端点 400；技能目录行不再按 80 字盲切，改为 gist + 触发条件的压缩——实测 55 个超长描述里有 40 个的"何时该用"曾被整段切掉，技能在模型眼里等于没装；skill 现覆盖 LearnHarness 中文版（lh）——此前整套 lh 命令面（14 个命令 + 7 个 MCP 工具）在文档里一个字都没写，因为校验脚本只扫 cli.cjs，守卫自己就是漏检的根源，现已把 lh 纳入校验并加了反向的"漏写"检查。',
} as const
