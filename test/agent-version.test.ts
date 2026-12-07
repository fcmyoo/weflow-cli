import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { AGENT_VERSION } from '../src/services/agentVersion.js'

test('Agent 版本号格式合法且单一真相源可查询', () => {
  assert.match(AGENT_VERSION.version, /^\d+\.\d+\.\d+$/,
    `Agent 版本必须是 X.Y.Z，收到 ${AGENT_VERSION.version}`)
  assert.match(AGENT_VERSION.released, /^\d{4}-\d{2}-\d{2}$/)
  assert.ok(AGENT_VERSION.note.length > 10, '版本要有简短说明')
})

test('Agent 版本接进了 capabilities --json（否则用户查不到当前安装的版本）', () => {
  // **这条断言跟的是"版本出现在清单里"，不是"版本出现在哪个文件里"。**
  // 2026-12-07：能力清单从 `bin/weflow-cli.ts` 抽到 `src/services/capabilities.ts`
  // （CLI 与 MCP 共用同一份），原来那条"bin 必须 import AGENT_VERSION 且写
  // `agentVersion: AGENT_VERSION`"的静态断言就**指着旧位置失效了**——
  // 接线还在，只是搬了家。
  //
  // 教训与本仓一贯做法一致：**断言要钉事实，不要钉实现位置**。
  // 下面改成两条：①清单模块确实读了 AGENT_VERSION；②**真跑一次** buildCapabilities，
  // 看输出里真有这个字段——比静态 grep 强，因为它验证的是结果而不是写法。
  const caps = readFileSync(new URL('../src/services/capabilities.ts', import.meta.url), 'utf8')
  assert.match(caps, /import \{ AGENT_VERSION \} from ['"]\.\/agentVersion\.js['"]/,
    '能力清单模块必须 import AGENT_VERSION')
  assert.match(caps, /agentVersion:\s*AGENT_VERSION/,
    '能力清单必须把 agentVersion 放进输出')
})

test('capabilities 的输出里真的有 agentVersion（真跑一次，不靠 grep）', async () => {
  const { buildCapabilities } = await import('../src/services/capabilities.js')
  const data = buildCapabilities({ version: '0.0.0-test', platform: process.platform }) as any
  assert.equal(data.agentVersion?.version, AGENT_VERSION.version,
    '清单里的 agentVersion 必须就是单一真相源里的那个')
})
