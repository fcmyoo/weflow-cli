/**
 * MCP × skill 闭环的**端到端**守卫。
 *
 * **为什么单独一个文件**：前面那份 `mcp-skill-bridge.test.ts` 测的是
 * "契约在不在"（instructions 有没有、能力段对不对）。这一份测的是**闭环**——
 * 从 host 的视角出发：配置 → 协议 → 工具表 → 真实数据 → 文档对齐，
 * 每一环都真的走一遍。
 *
 * **最重要的一条是双向对齐**（第 4 组）：
 * - 正向：文档里写的工具名，工具表里必须真存在；
 * - 反向：工具表里有的工具，文档里必须提到过。
 *
 * 反向这条是 2026-12-07 实机验证时**真的抓出了缺口**：
 * `wechat.search_articles` / `get_daily` / `get_concept` 是 MCP 的**手写**工具，
 * 不在 `TOOL_DEFS` 里，而 `references/assistant-tools.md` 是**从 `TOOL_DEFS` 生成的**
 * —— 于是它们从来不会出现在那份文档里。只装 skill 的 agent 因此永远不知道
 * 这三个工具存在。**只做正向检查的话，这个缺口永远查不出来**：
 * 正向只查"写多了"，天然查不到"漏写了"。
 *
 * 另一条纪律：断言要钉**事实**，不要钉**实现位置**。比如"发消息工具不在表里"
 * 要按**具体动作**列名单，不能用 `/send|todo|memory/` 扫关键词——
 * `get_todos`（读待办）和 `search_memory`（读记忆）是**读**工具，
 * 拿关键词一概而论会把它们误伤成"写工具"。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync, readdirSync, existsSync } from 'node:fs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')

/** host 配置里的服务器名——`weflow-cli mcp-config` 生成的键名，前缀跟着它变。 */
const SERVER_NAME = 'weflow'

const SKILL_DIR = join(ROOT, 'skills', 'weflow-cli')
const SKILL_FILES = [
  join(SKILL_DIR, 'SKILL.md'),
  ...(existsSync(join(SKILL_DIR, 'references'))
    ? readdirSync(join(SKILL_DIR, 'references'))
      .filter((f) => f.endsWith('.md'))
      .map((f) => join(SKILL_DIR, 'references', f))
    : []),
]

// ---------------------------------------------------------------- 协议客户端

type Rpc = { id: number; method: string; params?: any }

/**
 * 起一个真的 stdio MCP server，跑真实 JSON-RPC。
 *
 * **故意从仓库外的 cwd 启动**（用 `mcp-entry.mjs` + 编译产物），
 * 因为那才是 npm 全局安装用户的真实形态——`mcp-entry.mjs` 若依赖 cwd
 * 指向源码目录，全局装的人就起不来（这正是它单独存在的原因）。
 */
async function withMcp(
  fn: (rpc: {
    call: (name: string, args?: any) => Promise<string>
    list: () => Promise<any[]>
    init: () => Promise<any>
  }) => Promise<void>,
): Promise<void> {
  const child = spawn(process.execPath, [join(ROOT, 'mcp-entry.mjs')], {
    cwd: process.env.TEMP || process.env.TMP || ROOT,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let buf = ''
  const pending = new Map<number, (m: any) => void>()
  let seq = 0
  child.stdout.on('data', (d) => {
    buf += d.toString()
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim()
      buf = buf.slice(i + 1)
      if (!line) continue
      let msg: any
      try { msg = JSON.parse(line) } catch { continue }
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)!(msg); pending.delete(msg.id) }
    }
  })
  child.stderr.on('data', () => {})

  const send = (method: string, params?: any): Promise<any> => {
    const id = ++seq
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${method} 超时`)), 60000)
      pending.set(id, (m) => { clearTimeout(timer); resolve(m) })
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  }

  try {
    const init = await send('initialize', {
      protocolVersion: '2024-11-05', capabilities: {},
      clientInfo: { name: 'closed-loop-test', version: '1.0.0' },
    })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
    await fn({
      init: () => init,
      list: async () => (await send('tools/list', {})).result?.tools ?? [],
      call: async (name, args = {}) => {
        const r = await send('tools/call', { name, arguments: args })
        return r.result?.content?.[0]?.text ?? ''
      },
    })
  } finally {
    child.kill()
    await once(child, 'exit').catch(() => {})
  }
}

// ---------------------------------------------------------------- 1. 协议层

test('闭环①：host 握上手之后拿到的是**有边界的**工具面', async () => {
  await withMcp(async ({ init, list }) => {
    const instructions = init().result?.instructions ?? ''
    assert.ok(instructions.length > 200, 'initialize 必须带自足的说明书')
    for (const must of ['init', 'confirm: true', 'capabilities']) {
      assert.ok(instructions.includes(must), `说明书里必须有「${must}」`)
    }
    const tools = await list()
    assert.ok(tools.length >= 40, '工具表不能是空的')
    assert.ok(tools.some((t: any) => t.name === 'wechat.capabilities'))
    assert.ok(tools.every((t: any) => (t.description ?? '').length > 10),
      '每个工具都要有说明，否则模型只能靠名字猜')
  })
})

// ---------------------------------------------------------------- 2. 契约段

test('闭环②：MCP 这条路能拿到与 CLI 同源的行为契约', async () => {
  await withMcp(async ({ call }) => {
    const payload = JSON.parse(await call('wechat.capabilities'))
    assert.ok(payload.workflows && payload.primitives && payload.safety)
    assert.equal(Object.keys(payload.workflows).length, 31, '工作流条数不能变')

    const blocked = Object.entries(payload.workflows)
      .filter(([, w]: any) => w.machineExecutionAllowed === false).map(([k]) => k)
    for (const k of ['initialization', 'interactiveKeyCapture', 'foregroundMessageProcesses']) {
      assert.ok(blocked.includes(k), `机器不可代做的工作流少了 ${k}`)
    }
    assert.ok(payload.safety?.mcpSurface?.requiresConfirm?.length >= 4, '出境工具清单要带上')

    // 未知段不能崩，要回可用列表
    const bad = JSON.parse(await call('wechat.capabilities', { section: 'nope' }))
    assert.ok(bad.error && Array.isArray(bad.available), '未知段要回可用列表')
  })
})

// ---------------------------------------------------------------- 3. 工具面不许越界

test('闭环③：不可撤销的动作**故意不在**工具表里（按具体动作查，不按关键词扫）', async () => {
  await withMcp(async ({ list }) => {
    const names = (await list()).map((t: any) => t.name)
    // 注意：`get_todos`（读待办）与 `search_memory`（读记忆）是**读**工具，
    // 拿 `/send|todo|memory/` 扫关键词会把它们误判成"写工具"。
    const WRITE_LIKE = [
      'wechat.send_message', 'wechat.send_file', 'wechat.set_todo_status',
      'wechat.save_memory', 'wechat.config_set', 'wechat.set_config',
    ]
    for (const n of WRITE_LIKE) {
      assert.ok(!names.includes(n), `${n} 是不可撤销的动作，不该在 MCP 工具表里`)
    }
  })
})

// ---------------------------------------------------------------- 4. 双向对齐（核心）

test('闭环④：工具表与 skill 文档**双向**对齐——漏写的也要查出来', async () => {
  await withMcp(async ({ list }) => {
    const names = (await list()).map((t: any) => t.name)

    // 文档里出现的两种写法都要收集：
    //   `wechat.list_sessions`（MCP 侧全名）与 `list_sessions`（裸名，助手侧表格用）
    const full = new Set<string>()
    const bare = new Set<string>()
    for (const f of SKILL_FILES) {
      const text = readFileSync(f, 'utf8')
      for (const m of text.matchAll(/\bwechat\.([a-z_]+)/g)) full.add('wechat.' + m[1])
      for (const m of text.matchAll(/`([a-z][a-z_]{2,})`/g)) bare.add(m[1])
    }

    // 正向：文档写了，工具表必须有
    const missingInTools = [...full].filter((n) => !names.includes(n))
    assert.equal(missingInTools.length, 0,
      `文档提到的工具不在真实工具表里：${missingInTools.join(', ')}`)

    // 反向：工具表有，文档必须提到——**否则 agent 永远不知道它存在**
    const missingInDocs = names.filter(
      (n) => !full.has(n) && !bare.has(n.slice('wechat.'.length)),
    )
    assert.equal(missingInDocs.length, 0,
      `工具表里有但 skill 文档没写，agent 不会知道它存在：${missingInDocs.join(', ')}`)
  })
})

test('闭环⑤：host 挂载后的工具名，文档里写对了', async () => {
  const skillText = readFileSync(join(SKILL_DIR, 'SKILL.md'), 'utf8')
  assert.ok(skillText.includes(`mcp__${SERVER_NAME}__wechat.`),
    `SKILL.md 必须写出真实的 host 工具名 mcp__${SERVER_NAME}__wechat.*`)
  // 错误前缀只允许出现在"⚠️ 不是 …"这类反例里
  for (const f of SKILL_FILES) {
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (!line.includes('mcp__weflow-cli__')) continue
      assert.ok(/不是|错|误|→|✗/.test(line),
        `${f} 把错误前缀写成了正例：${line.trim()}`)
    }
  }
})

// ---------------------------------------------------------------- 5. 错误可操作性

test('闭环⑥：工具失败要给**能改行为**的信息，不是"你错了"就完事', async () => {
  await withMcp(async ({ call }) => {
    // 参数错误：必须说清怎么改
    const bad = await call('wechat.export_messages', { contact: 'x', limit: 99999 })
    assert.ok(/limit|整数|1-1000/.test(bad), `参数错误要说清怎么改：${bad.slice(0, 120)}`)
    assert.ok(!/^工具执行失败，请检查输入/.test(bad.trim()), '不能压成一句套话')

    // 未知工具：不能只说"未知"
    const unknown = await call('wechat.nope')
    assert.ok(unknown.includes('未知工具'), '要指出是哪个工具不认识')
    assert.ok(/最接近/.test(unknown), '要给最接近的候选，模型一次就能改对')
    assert.ok(/tools\/list/.test(unknown), '要告诉调用方去哪看全表')
    assert.ok(/故意不在/.test(unknown), '要说明哪些动作是被故意排除的')
    assert.ok(!unknown.includes('(未知工具:'), '不能走 assistantTools 那条只说名字的老路')
  })
})

// ---------------------------------------------------------------- 6. 真实数据

test('闭环⑦：真的连到本机数据（不是空壳）', async () => {
  await withMcp(async ({ call }) => {
    const sessions = await call('wechat.list_sessions', {})
    assert.ok(sessions.length > 50, `会话列表太短，可能没连上本机数据：${sessions.slice(0, 80)}`)
    assert.ok(!/未初始化|请先初始化|not initialized/i.test(sessions), '看起来本机还没初始化')
  })
})

test('闭环⑧：出境工具不给 confirm 就只出预览，不实际发送', async () => {
  await withMcp(async ({ call }) => {
    const preview = await call('wechat.who_owes_reply', {})
    assert.ok(/预览|还没执行|不会发送|confirm/i.test(preview),
      `不带 confirm 必须只给预览：${preview.slice(0, 120)}`)
  })
})
