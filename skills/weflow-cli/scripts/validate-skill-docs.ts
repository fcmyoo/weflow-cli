/**
 * 校验 skill 文档：**里面写的命令/工具/工作流/配置键都真实存在**，
 * **而且源头有的，文档里也得有**。
 *
 * 为什么值得一个脚本：写错一个名字 = agent 一直去调一个不存在的命令，
 * 而**文档不会报错**——这类失败是纯静默的。命令面还随版本变，
 * 手写的清单必然漂。
 *
 * 两个方向都要查（这是 2026-11-30 吃过的亏）：
 *
 * 1. **正向**：文档里写的每个名字都真实存在。
 *    —— 查「写多了」。只做这一条时，整套 `learnharness-zh` 的命令面
 *    （14 个命令 + 7 个 MCP 工具）在文档里**一个字都没写**，
 *    而检查**完全合法**——因为它只问"写多的对不对"，不问"该写的有没有"。
 *
 * 2. **反向**：源头（源码 / capabilities）里有的，文档里也得有。
 *    —— 查「漏写了」。删掉 `lh drill` 那一行时，这条会立刻报出来。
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

/* ---------------- weflow-cli 自身的命令面 ---------------- */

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

/* ---------------- capabilities 的七段 ---------------- */

/**
 * `capabilities --json` 是项目自己定义的能力清单——**唯一事实源**。
 * 它的 `workflows` 段是 31 条端到端工作流，每条给出 preview / execute /
 * 要不要用户确认 / 能不能自动跑——**那是 agent 的行为契约**。
 */
const CAPS = JSON.parse(
  execFileSync('node', [join(ROOT, 'cli.cjs'), 'capabilities', '--json'], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, cwd: ROOT,
  }),
) as any

const CAP_SECTIONS = new Set<string>(Object.keys(CAPS))
const WORKFLOWS = new Set<string>(Object.keys(CAPS.workflows || {}))
const READ_CAPS = new Set<string>(Object.keys(CAPS.read || {}))
/** safety 段的字段名（localByDefault / mcpDefaultReadOnly / mcpMessageLimit…） */
const SAFETY_FIELDS = new Set<string>(Object.keys(CAPS.safety || {}))

/* ---------------- 配置键 ---------------- */

/** `CliConfig` 的键名——从 `ConfigService` 的默认值字面量里取 */
const CONFIG_KEYS = new Set<string>()
{
  const src = readFileSync(join(ROOT, 'src', 'services', 'configService.ts'), 'utf8')
  const m = /private config: CliConfig = \{([^\n]*)\}/.exec(src)
  if (!m) throw new Error('找不到 CliConfig 默认值那行')
  for (const kv of m[1].matchAll(/([a-zA-Z][a-zA-Z0-9]*):\s*(?:'[^']*'|\[\])/g)) {
    CONFIG_KEYS.add(kv[1])
  }
}

/* ---------------- 文档清单 ---------------- */

const FILES = [
  'skills/weflow-cli/SKILL.md',
  'skills/weflow-cli/references/commands.md',
  'skills/weflow-cli/references/workflows.md',
  'skills/weflow-cli/references/troubleshooting.md',
  'skills/weflow-cli/references/assistant-tools.md',
  'skills/weflow-cli/references/capabilities.md',
  'skills/weflow-cli/references/config.md',
  'skills/weflow-cli/references/mcp-bridge.md',
].map(f => join(ROOT, f))

/** 非命令词（英文普通词、中文、参数占位符）——出现它们不算错 */
const IGNORE = new Set([
  'read', 'write', 'list', 'get', 'set', 'image', 'contact', 'line', 'fetch', 'from', 'json',
  'md', 'txt', 'html', 'excel', 'zip', 'raw', 'file', 'files', 'text', 'word', 'pdf', 'ppt',
  'src', 'weflow', 'cli', 'mcp', 'tool', 'tools', 'name', 'id', 'key', 'keys', 'path', 'dir',
  'the', 'and', 'for', 'with', 'use', 'when', 'this', 'that', 'not', 'all', 'new', 'old',
  'ts', 'js', 'py', 'sh', 'yaml', 'yml', 'toml', 'csv', 'xml', 'sql', 'db', 'api', 'url',
  'version', 'schema', 'compat', 'capability', 'capabilities', 'workflow', 'workflows',
  'safety', 'primitive', 'primitives', 'agentversion', 'compatibility', 'read',
  // `mcp-bridge.md` 的表格首列是**工作流字段名**与**capabilities 的 section 值**，
  // 不是命令名：字段表讲 preview/execute 各是什么意思，section 表讲能取哪一段。
  'preview', 'execute', 'confirmationRequired', 'machineExecutionAllowed',
  'interactiveRequired', 'agent', 'section',
])

const problems: string[] = []

/* ---------------- 正向：文档里写的名字都存在吗 ---------------- */

for (const f of FILES) {
  const text = readFileSync(f, 'utf8')
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const s = line.trim()
    if (!s.startsWith('|') || !s.endsWith('|')) continue
    // 只取**表格第一列**——那里才是命令名/工具名/工作流名/配置键名
    const first = s.slice(1).split('|')[0].trim()
    // 第一列若是**文件路径**（带扩展名）就跳过——那是"相关文件"表，不是命令表。
    // 用扩展名判定而不是 '/': `skill list/show/check` 是合并写法，不能误伤。
    if (first.includes('.')) continue
    // 第一列若是**文件路径**（带扩展名）就跳过——那是"相关文件"表，不是命令表。
    // 用扩展名判定而不是 '/': `skill list/show/check` 是合并写法，不能误伤。
    if (first.includes('.')) continue
    // 第一列可能是 "cmd1 / cmd2" 或 "cmd <arg>"，逐个取出
    for (const raw of first.split('/')) {
      const m = /^`?([a-zA-Z][a-zA-Z0-9_-]*)`?/.exec(raw.trim())
      if (!m) continue
      const name = m[1]
      if (IGNORE.has(name)) continue
      if (TOP.has(name) || TOOLS.has(name)) continue
      if (WORKFLOWS.has(name) || CONFIG_KEYS.has(name) || READ_CAPS.has(name)) continue
      if (CAP_SECTIONS.has(name) || SAFETY_FIELDS.has(name)) continue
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

/* ---------------- 反向：源头有的，文档里也得有 ---------------- */

/**
 * 每份生成文档都必须**穷尽**它对应的那批名字。
 *
 * 这条是「只查写多的」那个缺口的直接补丁：
 * 漏写一整套能力在正向检查下**完全合法**，只有反向查才抓得到。
 */
const COMPLETENESS: [string, string[], string][] = [
  [
    join(ROOT, 'skills/weflow-cli/references/capabilities.md'),
    [...WORKFLOWS],
    'capabilities 的工作流',
  ],
  [
    join(ROOT, 'skills/weflow-cli/references/config.md'),
    [...CONFIG_KEYS],
    '配置键',
  ],
  [
    join(ROOT, 'skills/weflow-cli/references/assistant-tools.md'),
    [...TOOLS],
    '助手工具',
  ],
]

for (const [doc, names, label] of COMPLETENESS) {
  if (!existsSync(doc)) {
    problems.push(`缺少文档: ${doc}`)
    continue
  }
  const text = readFileSync(doc, 'utf8')
  for (const n of names) {
    if (!text.includes(n)) {
      problems.push(`${doc}: 漏了${label} "${n}"`)
    }
  }
}

/* ---------------- 汇总 ---------------- */

console.log(
  `顶层命令 ${TOP.size}，子命令 ${[...SUBS.values()].reduce((n, s) => n + s.size, 0)}，` +
  `助手工具 ${TOOLS.size}，工作流 ${WORKFLOWS.size}，只读能力 ${READ_CAPS.size}，配置键 ${CONFIG_KEYS.size}`,
)
console.log(`问题数: ${problems.length}`)
for (const p of [...new Set(problems)]) console.log('  !', p)
if (problems.length) process.exit(1)
