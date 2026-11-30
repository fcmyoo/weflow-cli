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

const rows = (TOOL_DEFS as any[]).map(t => ({
  name: t.function?.name || t.name,
  desc: (t.function?.description || t.description || '').split('\n')[0].trim(),
  mcp: mcpNames.has(t.function?.name || t.name),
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
  lines.push('| 工具 | 说明 | MCP |')
  lines.push('|---|---|---|')
  for (const r of list) {
    lines.push('| ' + B + r.name + B + ' | ' + r.desc.replace(/\|/g, '\\|') + ' | ' + (r.mcp ? '是' : '—') + ' |')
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
