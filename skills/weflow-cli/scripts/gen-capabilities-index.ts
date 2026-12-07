/**
 * 生成 `references/capabilities.md`——`capabilities --json` 全七段的导读与快照。
 *
 * **为什么它必须是生成的**：`weflow-cli capabilities --json` 是项目自己定义的
 * 能力清单（唯一事实源）。手抄进 skill 必然漂——上游加一条工作流，
 * 手抄的文档不会知道，agent 也就看不到。
 *
 * 上一轮的教训：skill 只用了 `read` 段，`workflows` 段 31 条端到端工作流
 * **一条都没写进去**——而那 31 条恰恰是 agent 最该遵守的行为契约
 * （哪些要用户确认、哪些能自动跑、哪些会调云端模型）。
 *
 * ```bash
 * npx tsx skills/weflow-cli/scripts/gen-capabilities-index.ts
 * ```
 *
 * 输出路径基于**脚本自身位置**，从任何 cwd 执行都对。
 */
import { execFileSync } from 'child_process'
import { readFileSync, writeFileSync } from 'fs'
import { resolve, dirname, join } from 'path'
import { fileURLToPath } from 'url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..', '..')

/**
 * 助手工具数——**从源码数，不写死**。
 * 写死的"40 个"在加过工具后就成了假话，而读者没理由怀疑一个具体数字。
 */
const { TOOL_DEFS } = await import(
  new URL('../../../src/services/assistantTools.js', import.meta.url).href
)
const TOOL_COUNT = (TOOL_DEFS as any[]).length

const caps = JSON.parse(
  execFileSync('node', [join(ROOT, 'cli.cjs'), 'capabilities', '--json'], {
    encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, cwd: ROOT,
  }),
)

/** 工作流名的中文注解。新增工作流时不必改这里——脚本会照样列出它（只是没注解）。 */
const WORKFLOW_NOTES: Record<string, string> = {
  initialization: '发现数据目录、提取解密密钥',
  evidencePackage: '固化证据包（原始消息 + SHA-256 + 保全说明）',
  sync: '增量同步某个会话',
  aiAnalysis: 'AI 整理法律争议线索（**不给法律结论**）',
  messaging: '往微信发消息（走官方 bot 的既有会话）',
  todoMutations: '勾掉 / 撤销 / 删除待办',
  skills: '技能包管理',
  scenes: '会话场景（按会话生效的提示词预设）',
  accessControlMutations: '黑白名单增删',
  secretConfiguration: '把密钥从环境变量写进配置',
  databaseKeyReset: '清空已记住的数据库密钥',
  assistantDaemon: '启停助手守护进程',
  localPanel: '问助手（本地面板）',
  messageChannelAuthentication: '消息通道登录',
  interactiveKeyCapture: '捕获共享口令（**必须用户本人交互**）',
  foregroundMessageProcesses: '前台收发消息进程（**必须用户本人交互**）',
  vaultSync: '把 Vault 推到远端仓库（会 git push）',
  vaultInitialization: '初始化 Vault',
  semanticIndex: '构建语义索引（换 embedding 供应商后必须重建）',
  knowledgePipeline: '端到端知识流水线',
  vaultContentMutations: '改 Vault 内容',
  dailyFavoriteMutations: '改公众号日报的收藏项',
  dailyReader: '起本地阅读器',
  reportGeneration: '生成报告',
  todoExtraction: '从聊天里提取待办',
  vaultRag: '基于 Vault 的问答',
  semanticQuery: '语义检索',
  ragChat: '带引用的问答',
  diagnostics: '诊断',
  mcpConfiguration: '生成 MCP 客户端配置',
  destructiveClear: '**破坏性**清空',
}

/** 段 → 它回答什么问题 */
const SECTION_PURPOSE: [string, string][] = [
  ['schema', '输出格式的版本标识（`weflow-capabilities/v*`）'],
  ['version', 'CLI 版本'],
  ['agentVersion', '**Agent 自身**版本（与 CLI 版本解耦，迭代节奏不同）'],
  ['compatibility', '已验证可用的微信版本——不是它支持的，是**实测过**的'],
  ['read', '**只读数据能力**：`read.<能力>.cli` 是命令路径，`.mcp` 是对应 MCP 工具名'],
  ['primitives', '**原语**：有 CLI 但**故意不暴露给 MCP** 的能力，附 `whyNotMcp`'],
  ['workflows', '**端到端工作流**（本文件主体）：每条给出 preview / execute / 确认要求'],
  ['safety', '安全边界：本地优先、MCP 暴露面、消息条数上限'],
]

function esc(s: string): string {
  return String(s ?? '').replace(/\|/g, '\\|')
}

function flag(v: unknown): string {
  if (v === true) return '✅ 需要'
  if (v === false) return '— 不需要'
  return ''
}

let out = `# 能力清单全解（\`capabilities --json\` 七段）

> \`weflow-cli capabilities --json\` 是**唯一事实源**——它由代码生成，
> 不会与实现脱节。本文件是它的**导读 + 快照**。
>
> **本文件由 \`scripts/gen-capabilities-index.ts\` 生成**，命令面一变就重跑：
>
> \`\`\`bash
> npx tsx skills/weflow-cli/scripts/gen-capabilities-index.ts
> \`\`\`

---

## 一、七段分别回答什么问题

| 段 | 回答什么 | 条目数 |
|---|---|---|
`

for (const [k, purpose] of SECTION_PURPOSE) {
  const v = (caps as any)[k]
  let n = '—'
  if (v && typeof v === 'object') n = String(Object.keys(v).length)
  else if (typeof v === 'string') n = `\`${v}\``
  else if (v && typeof v === 'object') n = String(Object.keys(v).length)
  out += `| \`${k}\` | ${purpose} | ${n} |\n`
}

out += `
**用法**：

\`\`\`bash
weflow-cli capabilities --json                     # 全量
weflow-cli capabilities --json | jq .workflows     # 只看工作流
\`\`\`

**别只读 \`read\` 段**——它只是"能读哪些数据"。
**\`workflows\` 段才是 agent 的行为契约**：哪条流程要先预览、哪条要用户点头、
哪条会真的调云端模型、哪条不能由机器自动跑。

---

## 二、workflows 段：${Object.keys((caps as any).workflows || {}).length} 条端到端工作流

每条工作流给出：**预览命令**（preview）、**执行命令**（execute）、
以及要不要用户确认 / 要不要显式选择加入 / 会不会调云端模型。

| 工作流 | 做什么 | 预览 | 执行 | 需确认 | 需显式加入 | 云端 | 纯本地 | 机器可执行 |
|---|---|---|---|---|---|---|---|---|
`

const workflows = (caps as any).workflows || {}
for (const [name, w] of Object.entries<any>(workflows)) {
  // `machineExecutionAllowed=false` 表示**工具不能代做**，必须用户本人交互——
  // 这一列最要紧：它直接决定 agent 该不该自己动手，所以单独成列。
  const machine = w.machineExecutionAllowed === false
    ? '❌ **不能**（须用户交互）'
    : (w.machineExecutionAllowed === true ? '✅ 可' : '—')

  const note = WORKFLOW_NOTES[name] ? `${WORKFLOW_NOTES[name]}` : '（新工作流，未收录注解）'
  out += `| \`${name}\` | ${esc(note)} | \`${esc(w.preview ?? '—')}\` | \`${esc(w.cli ?? w.execute ?? '—')}\` | ${flag(w.confirmationRequired)} | ${flag(w.explicitOptIn)} | ${flag(w.cloudRequiresAllowCloud)} | ${flag(w.localOnly)} | ${machine} |\n`
}

out += `
**怎么用这一段**：
- \`confirmationRequired\` = true 的工作流，**必须先跑 preview、把结果告诉用户、拿到确认再执行**。
- \`explicitOptIn\` = true 的（目前只有 \`aiAnalysis\`）还需要用户**明确同意**才能调云端模型。
- \`cloudRequiresAllowCloud\` = true 的还需要 \`--allow-cloud\` 这类开关。
- \`machineExecutionAllowed\` = false 的（\`initialization\`、\`interactiveKeyCapture\`、
  \`foregroundMessageProcesses\`）**只能由用户本人交互完成，工具不能代做**——
  这条直接决定 agent 该不该自己动手。
- \`previewExposesPaths\` = false 的预览**不会把本机路径泄进输出**，可以放心先预览。

---

## 三、safety 段：安全边界

`

const safety = (caps as any).safety || {}
const surface = safety.mcpSurface || {}
out += `| 项 | 值 | 含义 |
|---|---|---|
| \`localByDefault\` | ${safety.localByDefault} | 默认只在本机跑 |
| \`aiDisabledByDefaultForExport\` | ${safety.aiDisabledByDefaultForExport} | 导出默认**不**调 AI |
| \`unknownMessageTypesPreserved\` | ${safety.unknownMessageTypesPreserved} | 未知消息类型原样保留 |
| \`nonInteractiveTalkerResolution\` | ${safety.nonInteractiveTalkerResolution} | 会话标识可非交互解析 |
| \`mcpDefaultReadOnly\` | **${safety.mcpDefaultReadOnly}** | **MCP 默认不是只读**——接 MCP 前先读这段 |
| \`mcpMessageLimit\` | 默认 ${safety.mcpMessageLimit?.default}，上限 ${safety.mcpMessageLimit?.max} | MCP 一次最多取多少条消息 |

**MCP 暴露面**（\`mcpSurface\`）：

- 派生规则：${esc(surface.derivedFrom)}
- 会写文件：${(surface.writesFiles || []).map((x: string) => `\`${x}\``).join('、') || '—'}
- 会调云端模型：${(surface.callsCloudModels || []).map((x: string) => `\`${x}\``).join('、') || '—'}
- 调用前需确认：${(surface.requiresConfirm || []).map((x: string) => `\`${x}\``).join('、') || '—'}

---

## 四、primitives 段：有 CLI、但不暴露给 MCP

`

const prims = (caps as any).primitives || {}
for (const [name, p] of Object.entries<any>(prims)) {
  out += `### \`${name}\`

- 命令：\`${esc(p.cli)}\`
- 预览：${p.preview ? `\`${esc(p.preview)}\`` : '—'}
- 确认：${flag(p.confirmationRequired)}
- **不暴露给 MCP 的原因**：${esc(p.whyNotMcp ?? '—')}

`
}

out += `---

## 五、compatibility 段

已实测可用的微信版本：`

const comp = (caps as any).compatibility || {}
for (const [k, v] of Object.entries<any>(comp)) {
  if (v && typeof v === 'object') {
    out += `\n- **${k}**：${v.verifiedVersion ?? '—'}（验证于 ${v.verifiedAt ?? '—'}）`
  } else {
    out += `\n- **${k}**：${v}`
  }
}

out += `\n\n> 换微信版本后**先跑 \`weflow-cli check\`**——这一段只说明"验证过哪个版本"，
> 不是"支持哪些版本"。

---

## 相关文件

| 文件 | 内容 |
|---|---|
| \`scripts/gen-capabilities-index.ts\` | 生成本文件的脚本 |
| \`references/commands.md\` | 命令与选项全表 |
| \`references/assistant-tools.md\` | 助手侧 ${TOOL_COUNT} 个工具（同样由脚本生成） |
| \`references/config.md\` | 配置键全表 |
`

const target = resolve(HERE, '..', 'references', 'capabilities.md')
writeFileSync(target, out, 'utf8')
console.log('已写入', target)
console.log('段落:', Object.keys(caps).join(', '))
console.log('工作流:', Object.keys(workflows).length, '条')
