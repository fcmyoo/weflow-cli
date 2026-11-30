/**
 * skill 文档里的命令名必须**真实存在**——这条守卫盯住「文档与代码脱节」。
 *
 * **为什么值得一条测试**：写错一个命令名，agent 就会一直去调一个不存在的命令。
 * 而**文档本身不会报错**——Markdown 表格照样渲染得很好，
 * 只有真正执行时才发现。这类失败是纯静默的，也是最伤 agent 的一类。
 *
 * 命令面还随版本变（上游 1.23.0 就加了一批），手写的清单必然漂。
 * 所以校验是**对着真实 CLI 跑**的：读 `--help` 的输出，不靠人肉核对。
 *
 * 覆盖三件事：
 * 1. 文档里提到的每个命令 / 子命令 / 助手工具都真实存在；
 * 2. 每个 Markdown 表格的列数与表头一致（列数错位会让渲染错乱）；
 * 3. 关键选项真实存在（写错的选项 agent 传了会报错）。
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

const FILES = [
  join(SKILL, 'SKILL.md'),
  join(SKILL, 'references', 'commands.md'),
  join(SKILL, 'references', 'workflows.md'),
  join(SKILL, 'references', 'troubleshooting.md'),
  join(SKILL, 'references', 'assistant-tools.md'),
  join(SKILL, 'references', 'learnharness.md'),
  join(ROOT, 'learnharness-zh', 'dsh', 'SKILL.md'),
  join(ROOT, 'learnharness-zh', 'README.md'),
].filter(p => {
  try { readFileSync(p, 'utf8'); return true } catch { return false }
})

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
 * **不能直接 `split('|')`**：单元格里转义的 `\\|` 与代码跨度里的 `|`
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

/**
 * LearnHarness 中文版（`lh`）的命令与 MCP 工具。
 *
 * **它不是 `weflow-cli` 的子命令**——在 `learnharness-zh/bin/lh.mjs` 里，
 * 是个独立 CLI。早先的守卫只扫 `cli.cjs`，于是整个 `lh` 命令面在文档里
 * 一个字没写也没人发现——**守卫自己就是漏检的根源**。
 */
function lhCommands(): Set<string> {
  const src = readFileSync(join(ROOT, 'learnharness-zh', 'bin', 'lh.mjs'), 'utf8')
  // **只取 commands 对象块内**：全文扫 `^\tname(` 会把函数体里的
  // `out(` / `fail(` 也算进来（实测 16 个里 2 个是假的）。
  const start = src.indexOf('const commands = {')
  const end = src.indexOf('\n};', start)
  const block = start >= 0 && end > start ? src.slice(start, end) : ''
  const out = new Set<string>()
  for (const m of block.matchAll(/^\t(?:async )?([a-z][a-z0-9]*)\(/gm)) out.add(m[1])
  return out
}

function lhTools(): Set<string> {
  const src = readFileSync(join(ROOT, 'learnharness-zh', 'mcp', 'server.mjs'), 'utf8')
  const out = new Set<string>()
  for (const m of src.matchAll(/name:\s*"([a-z_][a-z0-9_]*)"/g)) out.add(m[1])
  return out
}

/** 文档里出现但不是命令名的词（目录名、文件名、协议名、字段名） */
const IGNORE = new Set([
  'read', 'write', 'list', 'get', 'set', 'image', 'contact', 'line', 'fetch', 'from', 'json',
  'md', 'txt', 'html', 'excel', 'zip', 'raw', 'file', 'files', 'text', 'word', 'pdf', 'ppt',
  'src', 'weflow', 'cli', 'mcp', 'tool', 'tools', 'name', 'id', 'key', 'keys', 'path', 'dir',
  'the', 'and', 'for', 'with', 'use', 'when', 'this', 'that', 'not', 'all', 'new', 'old',
  'ts', 'js', 'py', 'sh', 'yaml', 'yml', 'toml', 'csv', 'xml', 'sql', 'db', 'api', 'url',
  'lh', 'bin', 'lib', 'zh', 'test', 'scripts', 'learnharness-zh', 'zh-map', 'ui-strings',
  'smoke', 'client', 'message_update', 'turn-settled', 'error', 'ok', 'status', 'sample',
  'sent', 'settled', 'events', 'chatid', 'base', 'timeout', 'kind', 'weak', 'goal', 'level',
  'minutes', 'topic', 'title', 'body', 'content', 'type', 'text',
  'node', 'zh-scan', 'zh-apply', 'server', 'dsh', 'chats',
])

function isSeparator(line: string): boolean {
  const s = line.strip ? line.strip() : line.trim()
  if (!s.startsWith('|')) return false
  const body = s.replace(/[|:\s]/g, '')
  return body.length > 0 && !/[^-]/.test(body)
}

const lhCmds = lhCommands()
const lhToolNames = lhTools()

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
      // 只看**表格第一列**——那里才是命令名
      const first = s.slice(1).split('|')[0].trim()
      for (const raw of first.split('/')) {
        const m = /^`?([a-z][a-z0-9_-]*)`?/.exec(raw.trim())
        if (!m) continue
        const name = m[1]
        if (IGNORE.has(name)) continue
        if (top.has(name) || allSubs.has(name) || TOOL_NAMES.has(name)) continue
        if (lhCmds.has(name) || lhToolNames.has(name)) continue
        problems.push(`${f}:${i + 1} "${name}" 不是真实存在的命令或工具`)
      }
    }
  }
  assert.deepEqual(problems, [], `skill 文档里有对不上的名字：\n${problems.join('\n')}`)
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
  ]
  const problems: string[] = []
  for (const [cmd, opt] of checks) {
    const h = help([cmd])
    if (!h.includes(opt)) problems.push(`${cmd} 没有 ${opt} 这个选项`)
  }
  assert.deepEqual(problems, [], problems.join('\n'))
})

test('lh 的每个命令与 MCP 工具都在文档里（防漏写）', () => {
  // 「文档里写的名字都存在」只查**写多的**，**抓不到漏写的**——
  // README 曾漏掉整个 `lh new`，而旧守卫一声不响。
  // 所以必须反向查：源码里有的，文档里也得有。
  const docs = [
    join(SKILL, 'references', 'learnharness.md'),
    join(ROOT, 'learnharness-zh', 'dsh', 'SKILL.md'),
  ].filter(p => { try { readFileSync(p, 'utf8'); return true } catch { return false } })

  assert.ok(docs.length >= 2, 'lh 文档不存在')

  const problems: string[] = []
  for (const doc of docs) {
    const text = readFileSync(doc, 'utf8')
    for (const c of lhCmds) {
      if (!text.includes(`lh ${c}`)) problems.push(`${doc}: 漏了 lh 命令 "${c}"`)
    }
    for (const tool of lhToolNames) {
      if (!text.includes(tool)) problems.push(`${doc}: 漏了 MCP 工具 "${tool}"`)
    }
  }
  assert.deepEqual(problems, [], `lh 文档漏写：\n${problems.join('\n')}`)
})

test('skill 的「何时使用」表覆盖了全部顶层命令', () => {
  // 表里没有的命令，agent 根本不会想到去用——这是「入口索引」的完整性
  const skill = readFileSync(join(SKILL, 'SKILL.md'), 'utf8')
  const section = skill.split('## 何时使用')[1]?.split('## 两条路')[0] ?? ''
  const mentioned = new Set<string>()
  for (const m of section.matchAll(/`([a-z][a-z0-9-]*)/g)) mentioned.add(m[1])

  const top = topCommands()
  // 有意排除的：help（内置）、fav-server（daily-server 的兼容入口）
  const EXCLUDE = new Set(['help', 'fav-server'])
  const missing = [...top].filter(c => !mentioned.has(c) && !EXCLUDE.has(c))
  assert.deepEqual(missing, [],
    `这些命令没进「何时使用」表，agent 不会想到去用：${missing.join(', ')}`)
})
