/**
 * 生成 `references/assistant-tools.md`——助手侧工具清单。
 *
 * 为什么需要它：助手有 39 个工具，**CLI 命令里一个对应物都没有**。
 * skill 里若不写全，agent 根本不知道这些能力存在——
 * 而这份清单会随版本变（工具增删、MCP 排除项调整），手写必然漂。
 *
 * **所以它是生成的**，不是手维护的。改完 `src/services/assistantTools.ts` 就重跑：
 *
 * ```bash
 * npx tsx skills/weflow-cli/scripts/gen-assistant-tools.ts
 * ```
 *
 * 独立复制到别处也能跑（它只依赖本仓库的 src/）：
 * 把脚本放进 weflow-cli 仓库根目录再执行。
 */
import { TOOL_DEFS, MCP_TOOL_DEFS } from '../../../src/services/assistantTools.js'
import { writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const mcpNames = new Set((MCP_TOOL_DEFS as any[]).map(t => t.function?.name || t.name))

/**
 * 工具描述的**补充注解**——`TOOL_DEFS` 的描述是给模型看的（短），
 * 而 skill 需要补上「怎么用 + 有什么限制」这些**不在描述里**的信息。
 *
 * 为什么手写在这里而不是改 `TOOL_DEFS`：那份描述是**运行时提示词**，
 * 每轮都会发给模型，加长它等于每轮都多花 token；
 * 而这些注解是**给人（和长上下文 agent）看的**。
 *
 * 键必须是真的工具名——`validate-skill-docs.ts` 会校验。
 */
const NOTES: Record<string, string> = {
  look_at_image:
    '**唯一能让模型"看见"图片内容的能力**——把图交给模型看，不只是"这里有一张图"。'
    + '两条路：(1) 聊天记录里的图——`image` 填 get_messages 输出里 `[图片 #1234]` 的编号，'
    + '`contact` 填会话；(2) 本轮来信自带的图——`image` 填 `#信1`（只有来信带图时才有这个句柄），'
    + '不用 contact。'
    + '**限制**：`strict` 隐私模式下不可用（图片不出本机，工具不会出现在工具表里）；'
    + '一轮最多看两张；MCP 客户端看不到（那条路只传文本，图没人接）。'
    + '本机取图走 `scripts/read_image.py`——它按 local_id 定位，而 **local_id 只在单个分片内唯一**，'
    + '跨分片重号时脚本取 create_time 最新的那条（与助手侧展示顺序一致）。',
  get_messages:
    '读某个会话的消息。**图片消息会渲染成 `[图片 #N]`**——那个 N 就是 `look_at_image` 的 '
    + '`image` 参数（strict 模式下不带句柄，因为那时看图被禁）。'
    + '`createTime` 是**秒级**。',
  search_chats: '**字面**搜索——按关键词匹配聊天内容。',
  search_semantic: '**语义**搜索——按意思找（需要 embedding 供应商的 key，没配就没有这个工具）。',
  read_document: '读本机文档（Word/Excel/PPT/PDF/HTML）。**CLI 没有对应命令**——只能问助手。',
  draft_reply: '起草回复。**只起草，绝不发送**——发送要走 CLI 的 `draft --pick N --send`。',
}

const rows = (TOOL_DEFS as any[]).map(t => ({
  name: t.function?.name || t.name,
  desc: (t.function?.description || t.description || '').split('\n')[0].trim(),
  mcp: mcpNames.has(t.function?.name || t.name),
  note: NOTES[t.function?.name || t.name],
}))

function cat(n: string): string {
  if (/^(list_sessions|get_messages|list_contacts|look_at_image|get_sns|get_weread|get_todos|get_stats|get_reading_stats|get_daily_report|get_review)$/.test(n)) return '查数据'
  if (/^(search_|read_|fetch_|web_search|list_skills|lint_|get_concepts)/.test(n)) return '搜与读'
  if (/^(draft_reply|set_todo_status|save_memory|answer_directly|escalate)$/.test(n)) return '动作'
  if (/^(format_article|list_themes|obsidian_)/.test(n)) return '知识库与排版'
  if (/^(check_skills|read_skill)$/.test(n)) return '技能'
  return '其他'
}

const groups = new Map<string, typeof rows>()
for (const r of rows) {
  const c = cat(r.name)
  if (!groups.has(c)) groups.set(c, [])
  groups.get(c)!.push(r)
}

const B = String.fromCharCode(96)
const lines: string[] = []

lines.push('# 助手侧工具清单（CLI 没有对应命令）')
lines.push('')
lines.push('> 微信里的助手（' + B + 'panel --ask' + B + ' / MCP）有一整套工具面，**CLI 命令里没有对应物**。')
lines.push('> 本文件由 ' + B + 'src/services/assistantTools.ts' + B + ' 的 ' + B + 'TOOL_DEFS' + B + ' 生成——')
lines.push('> 工具面**随本机配置变化**（没配 embedding key 就没有语义检索，没装 ' + B + 'read_document' + B + '')
lines.push('> 的依赖就读不了 Word/Excel）。**查当前实际可用：' + B + 'weflow-cli capabilities --json' + B + '**')
lines.push('')
lines.push('MCP 暴露的工具名是 ' + B + 'mcp__weflow-cli__<工具名>' + B + '。')
lines.push('')

for (const [c, list] of groups) {
  lines.push('## ' + c)
  lines.push('')
  lines.push('| 工具 | 说明 | MCP | 补充注解 |')
  lines.push('|---|---|---|---|')
  for (const r of list) {
    const note = (r.note || '').replace(/\|/g, '\\|')
    lines.push('| ' + B + r.name + B + ' | ' + r.desc.replace(/\|/g, '\\|') + ' | '
      + (r.mcp ? '是' : '—') + ' | ' + (note || '—') + ' |')
  }
  lines.push('')
}

const out = lines.join('\n')
// 输出路径基于**脚本自身位置**，这样从任何 cwd 执行都对
const HERE = dirname(fileURLToPath(import.meta.url))
const target = resolve(HERE, '..', 'references', 'assistant-tools.md')
writeFileSync(target, out, 'utf8')
console.log('已写入', target)
console.log('生成完毕，字数:', out.length, ' 工具数:', rows.length)
console.log('MCP 暴露:', mcpNames.size)
