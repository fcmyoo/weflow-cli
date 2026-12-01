/**
 * 视觉模型能力对比基准（可复跑）。
 *
 * 用途：换模型、升版本、换供应商之后，**用同一把尺子**量一遍，
 * 而不是凭印象或看榜单。本脚本是那把尺子。
 *
 * ```bash
 * # 1) 生成素材（需要 venv 里的 PIL；真实截图需另取，见脚本内说明）
 * ~/.weflow-cli/venv/Scripts/python.exe scripts/make_vision_fixtures.py
 * # 2) 跑对比
 * npx tsx scripts/bench_vision.ts --models ds:deepseek-chat,Qwen/Qwen3-VL-30B-A3B-Instruct --repeat 3
 * ```
 *
 * **判分用规则，不用模型打分**——让模型给自己打分是不可信的。
 * 每道题都有唯一正确答案（素材由代码生成，字字可核对）。
 *
 * **为什么要重复跑**：实测发现同一张图、同一 prompt，
 * 某些模型会在「20 位连续数字」上**偶发**失手——
 * 单次结果会误导决策。`--repeat N` 量的是**稳定性**，
 * 而对"读账号/合同号"这类场景，稳定性比峰值重要。
 */
import { execFileSync } from 'child_process'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { resolve } from 'path'
import { configService } from '../src/services/configService.js'

const ROOT = resolve(process.cwd())
const VIZ = resolve(ROOT, 'tmp_viz')

// ---------------------------------------------------------------- 参数

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def
}
const MODELS = arg('models', 'ds:deepseek-chat').split(',').map(s => s.trim()).filter(Boolean)
const REPEAT = Number(arg('repeat', '3'))
const SHOW_ANS = process.argv.includes('--show-ans')

// ---------------------------------------------------------------- 素材

/** 真实微信截图不由此脚本生成——从本机微信库取，见 generate_real_fixture() */
function generateRealFixture(): string | null {
  const raw = resolve(VIZ, 'real_chat_1.png')
  if (existsSync(raw)) return 'real_chat_1.png'
  const tmp = resolve(VIZ, '_raw.json')
  try {
    const out = execFileSync(
      'C:/Users/leewi/.weflow-cli/venv/Scripts/python.exe',
      ['scripts/read_image.py', '--talker', '45263018030@chatroom', '--local-id', '648', '--json'],
      { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, cwd: ROOT, timeout: 300_000 },
    )
    const line = out.split('\n').filter(l => l.trim().startsWith('{')).pop()!
    const d = JSON.parse(line)
    if (!d.b64) return null
    writeFileSync(raw, Buffer.from(d.b64, 'base64'))
    return 'real_chat_1.png'
  } catch (e) {
    console.warn('  （真实截图取不到，跳过该题：', (e as any)?.message?.slice(0, 80), '）')
    return null
  }
}

function imgPart(file: string) {
  const b64 = readFileSync(resolve(VIZ, file)).toString('base64')
  return { type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } }
}

/** 归一化：忽略空白、千分位逗号、全角半角、大小写 */
const norm = (s: string) => s
  .replace(/\s/g, '').replace(/,/g, '').replace(/，/g, '')
  .replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .replace(/[￥¥]/g, '¥').toUpperCase()

// ---------------------------------------------------------------- 题库

interface Task {
  id: string
  desc: string
  file: string
  ask: string
  want: string[]
  maxTokens?: number
}

const TASKS: Task[] = [
  {
    id: 'H1-密集OCR', desc: '12 行密集中文小字，抽 6 个关键字段',
    file: 'd1_dense.png', ask: '把这张图里的文字全部抄出来，不要省略。',
    want: ['GD-2026-1108-A3', '宜宾市蜀南电力设备有限公司', 'SG-380K/11-TX', 'SN8837261A',
      '186400.00', 'SEAL-2026-004417'],
    maxTokens: 700,
  },
  {
    id: 'H2-极小字', desc: '16px 极小字号三行',
    file: 'd2_tiny.png', ask: '把这张图里的三行文字原样抄出来。',
    want: ['XK-4471-B', '9987.50', '2026-12-01'], maxTokens: 200,
  },
  {
    id: 'H3-真实截图', desc: '真实微信图：标题 + 16 位设备编号',
    file: 'real_chat_1.png',
    ask: '这张图的标题栏写的是什么？二维码下方有两行字符，把它们原样抄出来。另外，这张图是干什么用的？',
    want: ['终端设备设置信息', 'QE60-F93P', '0000630693060008381'], maxTokens: 400,
  },
  {
    id: 'H4-超密集', desc: '10 行密排 + 19 位账号 + 18 位订单号 + 20 位编号',
    file: 'd3_ultra.png', ask: '把这张图里的文字全部抄出来，不要省略、不要改写。',
    want: ['SN-7788-XK-4471-B', '6222021234567890123', '1234567.89', '浙江省杭州市余杭区文一西路969号',
      'OD202612019876543210', 'A1B2C3D4E5F6G7H8', '00000000000000000001'],
    maxTokens: 800,
  },
]

// ---------------------------------------------------------------- 请求

interface Provider { url: string; key: string; name: string }

async function call(p: Provider, model: string, content: any[], maxTokens = 600) {
  const t0 = Date.now()
  try {
    const res = await fetch(`${p.url}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p.key}` },
      body: JSON.stringify({ model, messages: [{ role: 'user', content }], max_tokens: maxTokens }),
      signal: AbortSignal.timeout(300_000),
    })
    const text = await res.text()
    const ms = Date.now() - t0
    if (!res.ok) return { error: `HTTP ${res.status}: ${text.slice(0, 160)}`, ms }
    const j = JSON.parse(text)
    return {
      ans: String(j.choices?.[0]?.message?.content ?? '').trim(),
      usage: j.usage, ms, served: j.model,
    }
  } catch (e: any) {
    return { error: `请求失败: ${e?.message?.slice(0, 120)}`, ms: Date.now() - t0 }
  }
}

// ---------------------------------------------------------------- 跑

function providerFor(spec: string): { p: Provider; model: string } {
  if (spec.startsWith('ds:')) {
    return {
      p: { url: 'https://api.deepseek.com/v1', key: String(configService.get('deepseekApiKey') ?? ''), name: 'deepseek' },
      model: spec.slice(3),
    }
  }
  return {
    p: { url: 'https://api.siliconflow.cn/v1', key: String(configService.get('siliconflowApiKey') ?? ''), name: 'siliconflow' },
    model: spec,
  }
}

async function benchImages(p: Provider, model: string) {
  const out: any[] = []
  for (const t of TASKS) {
    if (!existsSync(resolve(VIZ, t.file))) { out.push({ id: t.id, skip: true }); continue }
    const scores: number[] = []
    const misses: string[] = []
    let ms = 0, tok = 0
    for (let i = 0; i < REPEAT; i++) {
      const r = await call(p, model, [{ type: 'text', text: t.ask }, imgPart(t.file)], t.maxTokens ?? 600)
      ms += r.ms || 0
      tok += (r as any).usage?.total_tokens || 0
      if (r.error) { scores.push(-1); misses.push(r.error); continue }
      const flat = norm(r.ans)
      const hit = t.want.filter(w => flat.includes(norm(w)))
      scores.push(hit.length)
      if (hit.length < t.want.length) misses.push(t.want.filter(w => !hit.includes(w)).join('|'))
      if (SHOW_ANS && i === 0 && hit.length < t.want.length) {
        console.log(`    ↳ 原文: ${r.ans.slice(0, 300)}`)
      }
    }
    out.push({
      id: t.id, desc: t.desc, scores, full: t.want.length,
      perfect: scores.filter(s => s === t.want.length).length, n: REPEAT,
      misses: [...new Set(misses)], avgMs: Math.round(ms / REPEAT), tokens: tok,
    })
  }
  return out
}

async function benchVideo(p: Provider, model: string) {
  const mp4 = resolve(VIZ, 'test_seq.mp4')
  if (!existsSync(mp4)) return []
  const b64 = readFileSync(mp4).toString('base64')
  const vurl = `data:video/mp4;base64,${b64}`
  const out: any[] = []

  // V1：帧序列的数字（1→2→3）
  const r1 = await call(p, model, [
    { type: 'video_url', video_url: { url: vurl, detail: 'high', max_frames: 8, fps: 2 } },
    { type: 'text', text: '这个视频里依次出现了哪几个数字？按出现顺序回答。' },
  ], 200)
  if (r1.error) out.push({ id: 'V1-视频帧序列', scores: [-1], perfect: 0, n: 1, misses: [r1.error], avgMs: r1.ms })
  else {
    const a = norm(r1.ans)
    const i1 = a.indexOf('1'), i2 = a.indexOf('2'), i3 = a.indexOf('3')
    const ok = i1 >= 0 && i2 >= 0 && i3 >= 0 && i1 < i2 && i2 < i3
    out.push({
      id: 'V1-视频帧序列', scores: [ok ? 3 : 1], perfect: ok ? 1 : 0, n: 1,
      misses: ok ? [] : [`答「${r1.ans.slice(0, 60)}」`], avgMs: r1.ms,
    })
  }

  // V2：物体位移方向（「从左往右」也算对——取最后出现的方向词）
  const r2 = await call(p, model, [
    { type: 'video_url', video_url: { url: vurl, detail: 'high', max_frames: 8, fps: 2 } },
    { type: 'text', text: '视频里有一个红色圆形球，它在画面里是往左移动还是往右移动？只回答方向。' },
  ], 100)
  if (r2.error) out.push({ id: 'V2-视频位移方向', scores: [-1], perfect: 0, n: 1, misses: [r2.error], avgMs: r2.ms })
  else {
    const dirs = [...r2.ans.matchAll(/左|右/g)].map(m => m[0])
    const ok = dirs[dirs.length - 1] === '右'
    out.push({
      id: 'V2-视频位移方向', scores: [ok ? 1 : 0], perfect: ok ? 1 : 0, n: 1,
      misses: ok ? [] : [`答「${r2.ans.slice(0, 60)}」`], avgMs: r2.ms,
    })
  }
  return out
}

// ---------------------------------------------------------------- 主流程

async function main() {
  const realFile = generateRealFixture()
  if (!realFile) console.warn('⚠️  真实截图取不到，H3 会被跳过')

  console.log('='.repeat(76))
  console.log(`视觉模型对比基准  每题重复 ${REPEAT} 次`)
  console.log('='.repeat(76))

  const summary: any[] = []
  for (const spec of MODELS) {
    const { p, model } = providerFor(spec)
    if (!p.key) { console.log(`\n### ${model}  —— 没配 key，跳过`); continue }
    console.log(`\n### ${model}  [${p.name}]`)

    const rows = await benchImages(p, model)
    // 视频只在硅基流动那条路上测（deepseek 无 video_url）
    if (p.name === 'siliconflow') rows.push(...await benchVideo(p, model))

    for (const r of rows) {
      if (r.skip) { console.log(`  ⏭  ${r.id}（素材缺失）`); continue }
      const mark = r.perfect === r.n ? '✅' : r.perfect === 0 ? '❌' : '⚠️ '
      console.log(`  ${mark} ${r.id.padEnd(16)} ${r.perfect}/${r.n} 满分  [${r.scores.join(', ')}]`
        + `  ${r.avgMs}ms  ${r.tokens || 0}tok`
        + (r.misses.length ? `  漏: ${String(r.misses[0]).slice(0, 50)}` : ''))
    }
    const ok = rows.filter(r => !r.skip).reduce((s, r) => s + r.perfect, 0)
    const n = rows.filter(r => !r.skip).reduce((s, r) => s + r.n, 0)
    summary.push({ model, ok, n })
    console.log(`  ── 满分 ${ok}/${n}`)
  }

  console.log('\n' + '='.repeat(76))
  console.log('汇总（满分次数 / 总次数）')
  console.log('='.repeat(76))
  for (const s of summary.sort((a, b) => b.ok / b.n - a.ok / a.n)) {
    console.log(`  ${String(s.ok).padStart(2)}/${s.n}  ${s.model}`)
  }
}

main()
