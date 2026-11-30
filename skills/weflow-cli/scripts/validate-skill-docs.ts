/**
 * 校验 skill 文档：**里面写的命令与工具名必须真实存在**。
 *
 * 为什么值得一个脚本：写错一个名字 = agent 一直去调一个不存在的命令，
 * 而**文档不会报错**——这类失败是纯静默的。命令面还随版本变，
 * 手写的清单必然漂。
 *
 * ```bash
 * npx tsx skills/weflow-cli/scripts/validate-skill-docs.ts
 * ```
 *
 * 退出码 0 = 全部对得上；非 0 = 有对不上的名字，会打印具体位置。
 */
import { execFileSync } from 'child_process'
import { readFileSync, existsSync } from 'fs'
import { resolve, dirname, join } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'

/**
 * 校验 skill 文档里提到的**命令与工具名是否真实存在**。
 * 写错一个名字 = agent 一直去调一个不存在的命令，而文档不会报错。
 */

// 仓库根 = 脚本上溯三级（skills/weflow-cli/scripts → 仓库根）
const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..', '..')

function run(args: string[]): string {
  try {
    return execFileSync('node', [join(ROOT, 'cli.cjs'), ...args, '--help'], {
      encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
      cwd: ROOT,
    })
  } catch (e: any) { return e.stdout || '' }
}

const TOP = new Set<string>()
{
  const lines = run([]).split('\n')
  const si = lines.findIndex(l => l.startsWith('Commands:'))
  for (let i = si + 1; i < lines.length; i++) {
    const l = lines[i]
    if (!l.trim()) break
    const m = /^  ([a-z][a-z0-9-]*)/.exec(l)
    if (m && m[1]) TOP.add(m[1])
  }
}

/** 各顶层命令的子命令集合 */
const SUBS = new Map<string, Set<string>>()
for (const c of TOP) {
  const lines = run([c]).split('\n')
  const si = lines.findIndex(l => l.startsWith('Commands:'))
  const subs = new Set<string>()
  if (si >= 0) {
    for (let i = si + 1; i < lines.length; i++) {
      const l = lines[i]
      if (!l.trim()) break
      const m = /^  ([a-z][a-z0-9-]*)/.exec(l)
      if (m && m[1]) subs.add(m[1])
    }
  }
  SUBS.set(c, subs)
}

/** 助手工具名（从 TOOL_DEFS 直接取，最准） */
// 动态 import 在 Windows 上需要 file:// URL（绝对路径的 'e:' 协议不支持）
const { TOOL_DEFS } = await import(pathToFileURL(join(ROOT, 'src', 'services', 'assistantTools.js')).href)
const TOOLS = new Set((TOOL_DEFS as any[]).map(t => t.function?.name || t.name))

/**
 * LearnHarness 中文版（`lh`）的命令与 MCP 工具。
 *
 * **为什么必须单独抓**：`lh` 不是 `weflow-cli` 的子命令，它在
 * `learnharness-zh/bin/lh.mjs` 里，是个**独立的 CLI**。
 * 早先的校验只扫 `cli.cjs` 的 `--help`，于是整个 `lh` 命令面
 * （14 个命令 + 7 个 MCP 工具）在文档里**一个字都没写**也没人发现——
 * 校验脚本自己就是漏检的根源。
 *
 * 命令列表**从源码解析**（`commands` 对象里的方法），不用 `--help`：
 * `--help` 把 `show`/`graph` 合并成一行，也不列 `help` 自己，数不准。
 */
const LH_COMMANDS = new Set<string>()
{
  const src = readFileSync(join(ROOT, 'learnharness-zh', 'bin', 'lh.mjs'), 'utf8')
  // **只取 `commands` 对象块内**——直接全文扫 `^\tname(` 会把函数体里的
  // 调用也算进来（实测把 `out(` 和 `fail(` 当成了命令，16 个里 2 个是假的）。
  const start = src.indexOf('const commands = {')
  const end = src.indexOf('\n};', start)
  const block = start >= 0 && end > start ? src.slice(start, end) : ''
  for (const m of block.matchAll(/^\t(?:async )?([a-z][a-z0-9]*)\(/gm)) {
    LH_COMMANDS.add(m[1])
  }
}

const LH_TOOLS = new Set<string>()
{
  const src = readFileSync(join(ROOT, 'learnharness-zh', 'mcp', 'server.mjs'), 'utf8')
  for (const m of src.matchAll(/name:\s*"([a-z_][a-z0-9_]*)"/g)) {
    LH_TOOLS.add(m[1])
  }
}

const FILES = [
  'skills/weflow-cli/SKILL.md',
  'skills/weflow-cli/references/commands.md',
  'skills/weflow-cli/references/workflows.md',
  'skills/weflow-cli/references/troubleshooting.md',
  'skills/weflow-cli/references/assistant-tools.md',
  'skills/weflow-cli/references/learnharness.md',
  'learnharness-zh/dsh/SKILL.md',
  'learnharness-zh/README.md',
].map(f => join(ROOT, f))

/** 非命令词（英文普通词、中文、参数占位符）——出现它们不算错 */
const IGNORE = new Set([
  'read', 'write', 'list', 'get', 'set', 'image', 'contact', 'line', 'fetch', 'from', 'json',
  'md', 'txt', 'html', 'excel', 'zip', 'raw', 'file', 'files', 'text', 'word', 'pdf', 'ppt',
  'src', 'weflow', 'cli', 'mcp', 'tool', 'tools', 'name', 'id', 'key', 'keys', 'path', 'dir',
  'the', 'and', 'for', 'with', 'use', 'when', 'this', 'that', 'not', 'all', 'new', 'old',
  'ts', 'js', 'py', 'sh', 'yaml', 'yml', 'toml', 'csv', 'xml', 'sql', 'db', 'api', 'url',
  // LearnHarness 文档里出现的目录名 / 文件名 / 协议名 / 脚本名
  'lh', 'bin', 'lib', 'zh', 'test', 'scripts', 'learnharness-zh', 'zh-map', 'ui-strings',
  'smoke', 'client', 'message_update', 'turn-settled', 'error', 'ok', 'status', 'sample',
  'sent', 'settled', 'events', 'chatid', 'base', 'timeout', 'kind', 'weak', 'goal', 'level',
  'minutes', 'topic', 'title', 'body', 'content', 'type', 'text',
  'node', 'zh-scan', 'zh-apply', 'server', 'dsh', 'chats',
])

const problems: string[] = []

for (const f of FILES) {
  const text = readFileSync(f, 'utf8')
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const s = line.trim()
    if (!s.startsWith('|') || !s.endsWith('|')) continue
    // 只取**表格第一列**——那里才是命令名/工具名
    const first = s.slice(1).split('|')[0].trim()
    // 第一列可能是 "cmd1 / cmd2" 或 "cmd <arg>"，逐个取出
    for (const raw of first.split('/')) {
      const m = /^`?([a-z][a-z0-9_-]*)`?/.exec(raw.trim())
      if (!m) continue
      const name = m[1]
      if (IGNORE.has(name)) continue
      if (TOP.has(name) || TOOLS.has(name)) continue
      if (LH_COMMANDS.has(name) || LH_TOOLS.has(name)) continue
      let found = false
      for (const subs of SUBS.values()) {
        if (subs.has(name)) { found = true; break }
      }
      if (!found) {
        problems.push(`${f}:${i + 1} 第一列的未知名称 "${name}"`)
      }
    }
  }
}

/**
 * **完整性检查**：每个 `lh` 命令与 MCP 工具都必须在两份 lh 文档里出现。
 *
 * 这条是本次事故的直接补丁：README 的命令表**漏了 `lh new`**，
 * 而「文档里写的名字都存在」这种检查**抓不到漏写**——它只查写多的。
 * 所以必须反向查一遍：源码里有的，文档里也得有。
 */
const LH_DOCS = [
  join(ROOT, 'skills/weflow-cli/references/learnharness.md'),
  join(ROOT, 'learnharness-zh/dsh/SKILL.md'),
]
for (const doc of LH_DOCS) {
  if (!existsSync(doc)) {
    problems.push(`缺少 lh 文档: ${doc}`)
    continue
  }
  const text = readFileSync(doc, 'utf8')
  for (const c of LH_COMMANDS) {
    if (!text.includes(`lh ${c}`)) {
      problems.push(`${doc}: 漏了 lh 命令 "${c}"`)
    }
  }
  for (const t of LH_TOOLS) {
    if (!text.includes(t)) {
      problems.push(`${doc}: 漏了 MCP 工具 "${t}"`)
    }
  }
}

console.log(`顶层命令 ${TOP.size}，助手工具 ${TOOLS.size}，lh 命令 ${LH_COMMANDS.size}，lh MCP 工具 ${LH_TOOLS.size}`)
console.log(`问题数: ${problems.length}`)
for (const p of [...new Set(problems)]) console.log('  !', p)
if (problems.length) process.exit(1)
