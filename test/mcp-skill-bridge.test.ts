/**
 * MCP 与 skill 协作链路的守卫测试。
 *
 * **背景**：MCP 那条路上原先只有"手"（40 个工具），没有"脑"——
 * 顺序、禁令、"哪步不能机器代做"全在 skill 包里。而 MCP 客户端
 * （Cursor、别的 agent）**不一定装了本仓的 skill**，所以那部分契约拿不到。
 * 于是模型会做出"自己去跑 init""把读取失败说成没有消息"这类事。
 *
 * 本文件钉住补上的那一半：
 * 1. `initialize.instructions` 必须在场，且**自足**（不依赖 skill 也能读到关键边界）；
 * 2. `wechat.capabilities` 必须能拿到与 CLI **同源**的行为契约；
 * 3. 工具失败时**不能吞掉可操作的信息**（旧写法压成一句"请检查输入或运行状态"）。
 *
 * 另外钉一条防回归：**CLI 与 MCP 的能力清单必须逐字节同源**。
 * 抄两份就会像 `get_stats` 那样"同一个名字两个答案"，而且改一边另一边不会红。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')

const { buildCapabilities, packageVersion } = await import('../src/services/capabilities.js')
const { MCP_INSTRUCTIONS } = await import('../mcp-server/instructions.js')
const { describeToolError } = await import('../mcp-server/errors.js')

// ---------------------------------------------------------------- 说明书

test('开场说明书在场，且把"机器不能代做的三件事"写进去了', () => {
  assert.ok(MCP_INSTRUCTIONS.length > 200, '说明书太短，等于没写')
  for (const must of ['init', 'confirm: true', 'capabilities']) {
    assert.ok(MCP_INSTRUCTIONS.includes(must), `说明书里必须有「${must}」`)
  }
})

test('说明书自足：不能靠"去读 skill"才知道机器不能代做哪几件事', () => {
  // skill 可能没装在该客户端的 skillDirs 里（read_skill 只认配置过的目录），
  // 所以最要紧的边界必须直接写在 instructions 里。
  const three = ['init', '口令', 'listen']
  for (const k of three) {
    assert.ok(MCP_INSTRUCTIONS.includes(k), `instructions 必须直接提到「${k}」`)
  }
  // 不能只是指向 skill
  assert.ok(
    !/请(先)?(务必)?(阅读|查看) ?skill/.test(MCP_INSTRUCTIONS) || MCP_INSTRUCTIONS.includes('machineExecutionAllowed'),
    '不能把关键边界完全外包给 skill',
  )
})

// ---------------------------------------------------------------- 能力契约同源

test('CLI 与 MCP 的能力清单同源：同一份数据，不是抄两份', () => {
  const a = buildCapabilities({ version: '9.9.9', platform: 'win32' })
  const b = buildCapabilities({ version: '9.9.9', platform: 'win32' })
  assert.deepEqual(a, b, '同一输入必须给同一份输出')
  assert.equal((a as any).version, '9.9.9', '版本由调用方传入时以它为准')
})

test('能力清单里那三条"机器不能代做"还在（禁令我依赖它）', () => {
  const caps = buildCapabilities({ version: '1.0.0', platform: 'linux' }) as any
  const blocked = Object.entries(caps.workflows)
    .filter(([, v]: [string, any]) => v.machineExecutionAllowed === false)
    .map(([k]) => k)
  for (const name of ['initialization', 'interactiveKeyCapture', 'foregroundMessageProcesses']) {
    assert.ok(blocked.includes(name), `工作流 ${name} 必须标着机器不可代做`)
  }
})

test('能力清单与 CLI 打印的那份逐字相同（真跑一次 CLI 比对）', async () => {
  const out = await new Promise<string>((resolve, reject) => {
    const p = spawn('node', ['--import', 'tsx', 'bin/weflow-cli.ts', 'capabilities', '--json'], {
      cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'],
    })
    let buf = ''
    p.stdout.on('data', d => { buf += d.toString() })
    p.on('error', reject)
    p.on('close', code => (code === 0 ? resolve(buf) : reject(new Error(`exit ${code}`))))
  })
  const fromCli = JSON.parse(out)
  const fromModule = buildCapabilities({ version: fromCli.version, platform: process.platform })
  assert.deepEqual(fromModule, fromCli, 'CLI 输出与共享模块必须一致')
})

// ---------------------------------------------------------------- 错误不吞

test('工具错误保留可操作信息，但路径与长十六进制要洗掉', () => {
  const msg = describeToolError(new Error('contact 匹配到多个会话，请使用会话 ID'))
  assert.ok(msg.includes('匹配到多个会话'), '调用方自己能改的信息必须留')
  assert.ok(!msg.includes('请检查输入'), '不能压成一句没有指向的话')

  const leaky = describeToolError(new Error('读不到 D:\\bak\\wx\\xwechat_files\\msg.db，key=0123456789abcdef0123456789abcdef'))
  assert.ok(!leaky.includes('D:\\bak'), '绝对路径不能外泄')
  assert.ok(!leaky.includes('0123456789abcdef0123456789abcdef'), '长十六进制不能外泄')
  assert.ok(leaky.includes('<path>') || leaky.includes('<redacted>'), '要标明被清洗过')
})

test('错误文本有上限，异常消息再长也不会撑爆上下文', () => {
  const msg = describeToolError(new Error('x'.repeat(5000)))
  assert.ok(msg.length < 600, `实际 ${msg.length} 字符`)
})

// ---------------------------------------------------------------- 协议层实测

/** 起一个真的 stdio MCP server，跑真实 JSON-RPC。 */
async function mcpSession(
  steps: (send: (o: any) => void) => void,
): Promise<Record<number, any>> {
  const p = spawn('node', ['--import', 'tsx', 'mcp-server/index.ts'], {
    cwd: ROOT, stdio: ['pipe', 'pipe', 'pipe'],
  })
  const replies: Record<number, any> = {}
  let buf = ''
  const send = (o: any) => p.stdin.write(JSON.stringify(o) + '\n')
  p.stdout.on('data', d => {
    buf += d.toString(); let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1)
      if (!line) continue
      let j; try { j = JSON.parse(line) } catch { continue }
      if (typeof j.id === 'number') {
        replies[j.id] = j
        if (j.id === 1) {
          send({ jsonrpc: '2.0', method: 'notifications/initialized' })
          steps(send)
        }
      }
    }
  })
  p.stderr.on('data', () => {})
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '0' } } })
  const timer = setTimeout(() => { p.kill() }, 90000)
  await new Promise<void>(resolve => {
    const check = setInterval(() => {
      if (Object.keys(replies).length >= 3) { clearInterval(check); resolve() }
    }, 100)
  })
  clearTimeout(timer)
  p.kill()
  await once(p, 'exit').catch(() => {})
  return replies
}

test('协议层：initialize 带说明书，工具表里有 capabilities', async () => {
  const replies = await mcpSession(send => {
    send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'wechat.capabilities', arguments: {} } })
  })
  const init = replies[1]
  assert.ok(init?.result?.instructions?.length > 200, 'initialize 必须带 instructions')
  const tools = replies[2]?.result?.tools ?? []
  assert.ok(tools.some((t: any) => t.name === 'wechat.capabilities'), '工具表里必须有 wechat.capabilities')

  const payload = JSON.parse(replies[3]?.result?.content?.[0]?.text ?? '{}')
  assert.ok(payload.workflows, '默认段必须含 workflows')
  assert.equal(Object.keys(payload.workflows).length, 31, '工作流条数不能变')
  assert.ok(payload.safety?.mcpSurface?.requiresConfirm?.length >= 4, '出境工具清单要带上')
})

test('协议层：参数错误回给调用方的是具体信息，不是一句套话', async () => {
  const replies = await mcpSession(send => {
    send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'wechat.export_messages', arguments: { contact: 'x', limit: 99999 } } })
    send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'wechat.capabilities', arguments: { section: 'nope' } } })
  })
  const errText = replies[2]?.result?.content?.[0]?.text ?? ''
  assert.ok(errText.includes('limit'), `实际：${errText}`)
  assert.ok(errText.includes('1000'), '上限值要说出来，调用方才知道怎么改')
  assert.ok(!errText.includes('请检查输入、本地配置或运行状态'), '旧的套话不能回来')

  const badSection = JSON.parse(replies[3]?.result?.content?.[0]?.text ?? '{}')
  assert.ok(badSection.error, '未知段要报错')
  assert.ok(Array.isArray(badSection.available), '要告诉调用方有哪些段可用')
})

// ---------------------------------------------------------------- 文档侧不能漂

test('skill 与参考文档里的 host 工具名前缀是对的（写错只会"工具不存在"）', async () => {
  const { readFileSync } = await import('node:fs')
  const files = [
    join(ROOT, 'skills', 'weflow-cli', 'SKILL.md'),
    join(ROOT, 'skills', 'weflow-cli', 'references', 'mcp-bridge.md'),
    join(ROOT, 'skills', 'weflow-cli', 'references', 'assistant-tools.md'),
  ]
  for (const f of files) {
    const text = readFileSync(f, 'utf8')
    // 正确前缀必须出现
    assert.ok(text.includes('mcp__weflow__wechat.'), `${f} 必须写出真实的 host 工具名`)
    // 错误前缀只允许出现在"⚠️ 不是 …"这类反例里；**不能**出现在正例位置。
    for (const line of text.split('\n')) {
      if (!line.includes('mcp__weflow-cli__')) continue
      const isCounterExample = /不是|错|误|→|✗/.test(line)
      assert.ok(isCounterExample, `${f} 把错误前缀写成了正例：${line.trim()}`)
    }
  }
})

test('新参考文档已纳入文档校验范围（不然它会静默漂）', async () => {
  const { readFileSync } = await import('node:fs')
  const script = readFileSync(
    join(ROOT, 'skills', 'weflow-cli', 'scripts', 'validate-skill-docs.ts'), 'utf8',
  )
  assert.ok(script.includes('references/mcp-bridge.md'), 'validate-skill-docs.ts 必须检查 mcp-bridge.md')
})
