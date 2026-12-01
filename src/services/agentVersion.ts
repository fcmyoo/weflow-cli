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
  version: '1.2.0',
  released: '2026-12-01',
  note: 'fork 本地：skill 补齐 weflow-cli 自身的两块能力面——capabilities --json 的全七段（此前只用了 read 段，workflows 段的 31 条端到端工作流一条都没写进 skill，而那正是 agent 的行为契约：哪条要先预览、哪条要用户点头、哪条不能由机器代做）与 66 个配置键（此前只提过 3 个）；两份都由脚本从源码生成，不手抄。文档校验改成双向：不仅查「写多的名字都存在」，还查「源头有的、文档里也得有」——只查前者时，一整套能力在文档里一个字没写也完全合法。',
} as const
