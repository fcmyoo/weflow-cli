/**
 * skill 文档与代码的一致性守卫。
 *
 * **为什么值得一条测试**：写错一个命令名，agent 就会一直去调一个不存在的命令。
 * 而**文档本身不会报错**——Markdown 表格照样渲染得很好，
 * 只有真正执行时才发现。这类失败是纯静默的，也是最伤 agent 的一类。
 *
 * 命令面还随版本变（上游 1.23.0 就加了一批），手写的清单必然漂。
 * 所以校验是**对着真实 CLI / 真实源码跑**的，不靠人肉核对。
 *
 * 覆盖五件事：
 * 1. 文档里提到的每个命令 / 子命令 / 工具 / 工作流 / 配置键都真实存在；
 * 2. **反向**：源头有的，文档里也得有（抓「漏写」）；
 * 3. 每个 Markdown 表格的列数与表头一致（列数错位会让渲染错乱）；
 * 4. 关键选项真实存在（写错的选项 agent 传了会报错）；
 * 5. SKILL.md 正文在微信助手 `read_skill` 的 8192 字上限内。
 *
 * 第 2 条是 2026-11-30 补上的：此前只有第 1 条（只查「写多的」），
 * 结果一整套能力在文档里**一个字都没写**，检查却**完全合法**——
 * 因为它只问"写多的对不对"，不问"该写的有没有"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const SKILL = join(ROOT, 'skills', 'weflow-cli')

const { TOOL_DEFS } = await import('../src/services/assistantTools.js')
const TOOL_NAMES = new Set((TOOL_DEFS as any[]).map(t => t.function?.name || t.name))

/** `capabilities --json` —— 项目自己定义的能力清单（唯一事实源） */
const CAPS = JSON.parse(
  execFileSync('node', [join(ROOT, 'cli.cjs'), 'capabilities', '--json'], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, cwd: ROOT,
  }),
) as any
const WORKFLOW_NAMES = new Set<string>(Object.keys(CAPS.workflows || {}))
const READ_CAP_NAMES = new Set<string>(Object.keys(CAPS.read || {}))
const CAP_SECTION_NAMES = new Set<string>(Object.keys(CAPS))
const SAFETY_FIELD_NAMES = new Set<string>(Object.keys(CAPS.safety || {}))

/** `CliConfig` 的键名（从源码默认值字面量里取） */
function configKeys(): Set<string> {
  const src = readFileSync(join(ROOT, 'src', 'services', 'configService.ts'), 'utf8')
  const m = /private config: CliConfig = \{([^\n]*)\}/.exec(src)
  assert.ok(m, '找不到 CliConfig 默认值那行')
  const out = new Set<string>()
  for (const kv of m[1].matchAll(/([a-zA-Z][a-zA-Z0-9]*):\s*(?:'[^']*'|\[\])/g)) out.add(kv[1])
  return out
}
const CONFIG_KEYS = configKeys()

const FILES = [
  join(SKILL, 'SKILL.md'),
  join(SKILL, 'references', 'commands.md'),
  join(SKILL, 'references', 'workflows.md'),
  join(SKILL, 'references', 'troubleshooting.md'),
  join(SKILL, 'references', 'assistant-tools.md'),
  join(SKILL, 'references', 'capabilities.md'),
  join(SKILL, 'references', 'config.md'),
  join(SKILL, 'references', 'mcp-bridge.md'),
].filter(p => {
  try { readFileSync(p, 'utf8'); return true } catch { return false }
})

/** 文档里出现但不是命令名的词 */
const IGNORE = new Set([
  'read', 'write', 'list', 'get', 'set', 'image', 'contact', 'line', 'fetch', 'from', 'json',
  'md', 'txt', 'html', 'excel', 'zip', 'raw', 'file', 'files', 'text', 'word', 'pdf', 'ppt',
  'src', 'weflow', 'cli', 'mcp', 'tool', 'tools', 'name', 'id', 'key', 'keys', 'path', 'dir',
  'the', 'and', 'for', 'with', 'use', 'when', 'this', 'that', 'not', 'all', 'new', 'old',
  'ts', 'js', 'py', 'sh', 'yaml', 'yml', 'toml', 'csv', 'xml', 'sql', 'db', 'api', 'url',
  'version', 'schema', 'compat', 'capability', 'capabilities', 'workflow', 'workflows',
  'safety', 'primitive', 'primitives', 'agentversion', 'compatibility',
  // `mcp-bridge.md` 表格首列是工作流字段名与 capabilities 的 section 值，不是命令名
  'preview', 'execute', 'confirmationRequired', 'machineExecutionAllowed',
  'interactiveRequired', 'agent', 'section',
])

function help(args: string[]): string {
  try {
    return execFileSync('node', [join(ROOT, 'cli.cjs'), ...args, '--help'], {
      encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch (e: any) { return e.stdout || '' }
}

/** 顶层命令集合 */
function topCommands(): Set<string> {
  const lines = help([]).split('\n')
  const si = lines.findIndex(l => l.startsWith('Commands:'))
  const out = new Set<string>()
  for (let i = si + 1; i < lines.length; i++) {
    const l = lines[i]
    if (!l.trim()) break
    const m = /^  ([a-z][a-z0-9-]*)/.exec(l)
    if (m && m[1]) out.add(m[1])
  }
  return out
}

/** 顶层命令 → 它的子命令集合 */
function subCommands(top: string): Set<string> {
  const lines = help([top]).split('\n')
  const si = lines.findIndex(l => l.startsWith('Commands:'))
  const out = new Set<string>()
  if (si >= 0) {
    for (let i = si + 1; i < lines.length; i++) {
      const l = lines[i]
      if (!l.trim()) break
      const m = /^  ([a-z][a-z0-9-]*)/.exec(l)
      if (m && m[1]) out.add(m[1])
    }
  }
  return out
}

/**
 * 按 Markdown 规则数一行的表格列数。
 * **不能直接 `split('|')`**：单元格里转义的 `\|` 与代码跨度里的 `|`
 * 都不是分隔符——早期版本就是在这里数错，把正确行报成了不一致。
 */
function cellCount(line: string): number {
  const s = line.trim()
  if (!s.startsWith('|') || !s.endsWith('|')) return -1
  const inner = s.slice(1, -1)
  let cols = 1
  let inTick = false
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === '\\' && inner[i + 1] === '|') { i++; continue }
    if (ch === '`') { inTick = !inTick; continue }
    if (ch === '|' && !inTick) cols++
  }
  return cols - 1
}

function isSeparator(line: string): boolean {
  const s = line.strip ? line.strip() : line.trim()
  if (!s.startsWith('|')) return false
  const body = s.replace(/[|:\s]/g, '')
  return body.length > 0 && !/[^-]/.test(body)
}

test('skill 文档里的命令名都真实存在', () => {
  const top = topCommands()
  const allSubs = new Set<string>()
  for (const c of top) for (const s of subCommands(c)) allSubs.add(s)

  const problems: string[] = []
  for (const f of FILES) {
    const lines = readFileSync(f, 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      const s = lines[i].trim()
      if (!s.startsWith('|') || !s.endsWith('|')) continue
      const first = s.slice(1).split('|')[0].trim()
      // 第一列若是文件路径（带扩展名）就跳过——那是"相关文件"表，不是命令表。
      // 用扩展名判定而不是 '/'：`skill list/show/check` 是合并写法，不能误伤。
      if (first.includes('.')) continue
      for (const raw of first.split('/')) {
        const m = /^`?([a-zA-Z][a-zA-Z0-9_-]*)`?/.exec(raw.trim())
        if (!m) continue
        const name = m[1]
        if (IGNORE.has(name)) continue
        if (top.has(name) || allSubs.has(name) || TOOL_NAMES.has(name)) continue
        if (WORKFLOW_NAMES.has(name) || CONFIG_KEYS.has(name)) continue
        if (READ_CAP_NAMES.has(name) || CAP_SECTION_NAMES.has(name)) continue
        if (SAFETY_FIELD_NAMES.has(name)) continue
        problems.push(`${f}:${i + 1} "${name}" 不是真实存在的命令或工具`)
      }
    }
  }
  assert.deepEqual(problems, [], `skill 文档里有对不上的名字：\n${problems.join('\n')}`)
})

test('源头有的能力，文档里也得有（防漏写）', () => {
  // 「文档里写的名字都存在」只查**写多的**，**抓不到漏写的**——
  // 一整套能力全都没写，在那条检查下完全合法。必须反向查一遍。
  const cases: [string, string[], string][] = [
    [join(SKILL, 'references', 'capabilities.md'), [...WORKFLOW_NAMES], 'capabilities 的工作流'],
    [join(SKILL, 'references', 'config.md'), [...CONFIG_KEYS], '配置键'],
    [join(SKILL, 'references', 'assistant-tools.md'), [...TOOL_NAMES], '助手工具'],
  ]

  const problems: string[] = []
  for (const [doc, names, label] of cases) {
    let text = ''
    try { text = readFileSync(doc, 'utf8') } catch { problems.push(`缺少文档: ${doc}`); continue }
    for (const n of names) {
      if (!text.includes(n)) problems.push(`${doc}: 漏了${label} "${n}"`)
    }
  }
  assert.deepEqual(problems, [], `文档漏写：\n${problems.join('\n')}`)
})

test('skill 的 Markdown 表格列数与表头一致', () => {
  const problems: string[] = []
  for (const f of FILES) {
    const lines = readFileSync(f, 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const s = line.trim()
      if (!s.startsWith('|') || !s.endsWith('|')) continue
      if (isSeparator(line)) continue
      const nxt = lines[i + 1]?.trim() ?? ''
      if (nxt.startsWith('|') && isSeparator(nxt)) continue   // 这是表头行
      // 向上找**真正的表头**（下一行是分隔行的那行）
      let hdr = -1
      for (let j = i - 1; j >= 0 && j > i - 12; j--) {
        const t = lines[j].trim()
        if (!t.startsWith('|') || !t.endsWith('|')) continue
        const nx = lines[j + 1]?.trim() ?? ''
        if (nx.startsWith('|') && isSeparator(nx)) { hdr = j; break }
      }
      if (hdr < 0) continue
      const h = cellCount(lines[hdr])
      const c = cellCount(line)
      if (h !== c) problems.push(`${f}:${i + 1} 表头 ${h} 列 vs 本行 ${c} 列`)
    }
  }
  assert.deepEqual(problems, [], `表格列数不一致（Markdown 会渲染错乱）：\n${problems.join('\n')}`)
})

test('skill 里提到的关键选项真实存在', () => {
  // 抽查几条最容易写错、且写错代价最大的选项
  const checks: [string, string][] = [
    ['export', '--contract'],
    ['export', '--transcribe'],
    ['draft', '--pick'],
    ['draft', '--send'],
    ['search', '--line'],
    ['search-index', '--full'],
    ['daily', '--yesterday'],
    ['messages', '--limit'],
    ['sessions', '--limit'],
    ['pdf-notes', '--ocr-only'],
    ['plugin', 'doctor'],
    ['plugin', 'run'],
  ]
  const problems: string[] = []
  for (const [cmd, opt] of checks) {
    const h = help([cmd])
    if (!h.includes(opt)) problems.push(`${cmd} 没有 ${opt} 这个选项`)
  }
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('skill 的「何时使用」表覆盖了全部顶层命令', () => {
  // 表里没有的命令，agent 根本不会想到去用——这是「入口索引」的完整性
  const skill = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  // 切到**下一个同级标题**为止，不写死标题名——标题一改名，早先的
  // `split('## 两条路')` 就失效，整篇文档都算进「何时使用」，检查形同虚设。
  const section = skill.split('## 何时使用')[1]?.split(/\n## /)[0] ?? ''
  const mentioned = new Set<string>()
  for (const m of section.matchAll(/`([a-z][a-z0-9-]*)/g)) mentioned.add(m[1])

  const top = topCommands()
  // 有意排除的：help（内置）、fav-server（daily-server 的兼容入口）
  const EXCLUDE = new Set(['help', 'fav-server'])
  const missing = [...top].filter(c => !mentioned.has(c) && !EXCLUDE.has(c))
  assert.deepEqual(missing, [],
    `这些命令没进「何时使用」表，agent 不会想到去用：${missing.join(', ')}`)
})

test('skill 正文在微信助手的 8192 字上限内', () => {
  // 超过上限时 `read_skill` 会截断——助手读到的是半截文档。
  const text = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  assert.ok(text.length <= 8192, `SKILL.md ${text.length} 字，超出 8192 上限 ${text.length - 8192} 字`)
})
