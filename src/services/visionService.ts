/**
 * 视频理解：把本机的一段视频交给视觉模型，换成一段**文字描述**。
 *
 * ## 为什么视频不能像图片那样直接挂给助手
 *
 * 助手主模型默认是 DeepSeek（`aiEngine=deepseek`），而 **DeepSeek 的 API 不接受
 * `video_url`**——实测返回 422：`unknown variant 'video_url', expected one of
 * 'text', 'image_url', 'file'`。图片能直挂（`image_url` 是合法的），视频不能。
 *
 * 所以视频走的是**两级**结构：
 *
 *   视频文件 → 视觉模型（硅基流动 Qwen3-VL） → 描述文本 → 回灌给助手主模型
 *
 * 助手最终读到的仍然是**文字**。这不是妥协，是那条路上唯一能走通的形式：
 * 助手主模型能理解的是描述，模型选型不该被"主模型能不能吃这个格式"绑架。
 *
 * ## 为什么视觉模型是 Qwen3-VL-30B-A3B-Instruct
 *
 * 实测（2026-12-02，本机真实微信视频 + 硅基流动）：
 *
 * | 模型 | 图片 | 视频 | 说明 |
 * |---|---|---|---|
 * | `Qwen3-VL-30B-A3B-Instruct` | 满分且稳定 | **真正多帧** | 唯一两头都硬的 |
 * | `Qwen3-VL-8B-Instruct` | 满分 | 只取中间帧 | 视频实际是单帧 |
 * | `Qwen3-VL-32B-Instruct` | 满分 | 不支持 `video_url` | — |
 * | `Qwen3-Omni-30B-A3B-Instruct` | 漏字、漏位、幻觉 | 支持 | 质量不够 |
 *
 * 视频能力用**抽帧**兜底：Qwen3-VL 接多张图片是合法的，所以大视频超限时
 * 抽成若干帧再送（见 `VISION_VIDEO_MAX_BYTES`）。实测 61 MB 的视频直接送
 * 硅基流动也能过（47 秒），但那是一次 82 MB 的请求——不是好主意。
 *
 * **注意**：这个模块只做"视频 → 文字"。图片**不走这里**——图片由助手主模型
 * 直接看（`look_at_image` 把图挂进侧信道），DeepSeek 能看图，不需要二级结构。
 */
import { readFileSync } from 'fs'
import { configService } from './configService.js'

/** 视觉模型服务地址。硅基流动的 OpenAI 兼容端点 */
const SILICONFLOW_BASE = 'https://api.siliconflow.cn/v1'

/**
 * 直接送原视频的体积上限（字节）。
 *
 * 超过就抽帧。这不是"模型不支持"——61 MB 的实测能过——而是**请求体不该那么大**：
 * 82 MB 的 base64 请求体，一次传输 80 MB 以上，且每 MB 都在按视觉 token 计费。
 */
export const VISION_VIDEO_MAX_BYTES = 20 * 1024 * 1024

/** 抽帧后的帧数上限。多于这个数对"看懂在拍什么"没有增量，只是更慢更贵 */
const MAX_FRAMES = 12

/** 视频理解的默认提问。**问什么决定答什么**——默认要"画面内容 + 文字"两样 */
const DEFAULT_VIDEO_PROMPT =
  '请描述这段视频：1）画面里在发生什么（人物、场景、动作）；'
  + '2）把画面中出现的文字**原样抄出来**，不要省略、不要改写。'

/** 视觉模型请求的超时。视频比图片慢得多（实测 61 MB 要 47 秒） */
const VISION_TIMEOUT_MS = 300_000

export interface VideoVisionResult {
  ok: boolean
  /** 模型给的描述。失败时是空串 */
  description: string
  /** 失败原因（中文，可直接给模型看） */
  reason: string
  /** 实际用的模型名 */
  model: string
  /** 走了哪条路：原视频 / 抽帧 */
  mode: 'video' | 'frames' | ''
  /** 抽帧时的帧数 */
  frames?: number
  /** 耗时（毫秒） */
  ms: number
}

function errorResult(reason: string, model: string, ms: number): VideoVisionResult {
  return { ok: false, description: '', reason, model, mode: '', ms }
}

/** 视觉模型的提问模板：配置优先，空则用内置默认 */
export function videoPrompt(): string {
  const custom = String(configService.get('visionVideoPrompt') ?? '').trim()
  return custom || DEFAULT_VIDEO_PROMPT
}

/** 视觉模型名：配置优先，空则用实测唯一两头都硬的那个 */
export function videoModel(): string {
  const custom = String(configService.get('visionVideoModel') ?? '').trim()
  return custom || 'Qwen/Qwen3-VL-30B-A3B-Instruct'
}

/** 硅基流动的 key。没配就说"没配"，绝不"随便拿一个 key 试试" */
function siliconflowKey(): string {
  return String(configService.get('siliconflowApiKey') ?? '').trim()
}

/**
 * 抽帧（超限时走这条）。
 *
 * **用 ffmpeg 而不是纯 Python 解码**：本机实测 ffmpeg 8.1 可用，抽 12 帧只要
 * 0.16 秒；纯 Python 要 cv2/decord，本机没有，装一个几十 MB 的依赖不值得。
 * **ffmpeg 不在就明说"抽不了帧"**，不静默退回送原视频——那样请求体会爆。
 */
async function extractFrames(path: string): Promise<{ frames: string[]; reason: string }> {
  const { spawn } = await import('child_process')
  const os = await import('os')
  const path2 = await import('path')
  const fs = await import('fs/promises')

  const tmpDir = path2.join(os.tmpdir(), `weflow-vision-${process.pid}-${Date.now()}`)
  const outPattern = path2.join(tmpDir, 'f%03d.jpg')
  try {
    await fs.mkdir(tmpDir, { recursive: true })
  } catch (e: any) {
    return { frames: [], reason: `建临时目录失败：${e?.message || e}` }
  }

  const args = [
    '-y', '-i', path,
    '-vf', `fps=1,scale=720:-1`,
    '-frames:v', String(MAX_FRAMES),
    outPattern,
  ]
  const code = await new Promise<number>((resolve) => {
    let p: any
    try {
      // `windowsHide: true` —— 从无控制台的守护进程里跑起来时，Windows 会弹一个黑框。
      // 这个仓库的规矩：每一个子进程调用都要写它（`test/no-console-windows.test.ts` 盯着）。
      p = spawn('ffmpeg', args, { stdio: 'ignore', windowsHide: true })
    } catch {
      resolve(-1); return
    }
    p.on('error', () => resolve(-1))
    p.on('close', (c: number) => resolve(c))
  })
  if (code !== 0) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
    return { frames: [], reason: '本机没有 ffmpeg（或它执行失败），视频太大没法抽帧' }
  }

  const frames: string[] = []
  try {
    const files = (await fs.readdir(tmpDir)).filter(f => f.endsWith('.jpg')).sort()
    for (const f of files) {
      const buf = await fs.readFile(path2.join(tmpDir, f))
      frames.push(buf.toString('base64'))
    }
  } catch (e: any) {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
    return { frames: [], reason: `读抽出来的帧失败：${e?.message || e}` }
  }
  await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {})
  if (!frames.length) return { frames: [], reason: '这段视频抽不出帧（可能是空文件或不是视频）' }
  return { frames, reason: '' }
}

/** 调一次视觉模型。content 已经是 OpenAI 兼容的多模态数组 */
async function callVision(model: string, content: any[], maxTokens: number): Promise<{ ans?: string; error?: string; ms: number }> {
  const key = siliconflowKey()
  if (!key) return { error: '没配 siliconflowApiKey', ms: 0 }
  const t0 = Date.now()
  try {
    const res = await fetch(`${SILICONFLOW_BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content }],
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    })
    const text = await res.text()
    const ms = Date.now() - t0
    if (!res.ok) return { error: `视觉模型返回 HTTP ${res.status}：${text.slice(0, 200)}`, ms }
    const j = JSON.parse(text)
    const ans = String(j?.choices?.[0]?.message?.content ?? '').trim()
    if (!ans) return { error: '视觉模型没有给出描述', ms }
    return { ans, ms }
  } catch (e: any) {
    return { error: `调用视觉模型失败：${e?.message || String(e).slice(0, 120)}`, ms: Date.now() - t0 }
  }
}

/**
 * 看一段视频，返回文字描述。
 *
 * **只做一件事**：把视频变成文字。取不到视频、取不到描述，都说清是哪一种——
 * 助手要把这句转述给用户，笼统的"失败了"会让用户以为是自己操作错了。
 */
export async function describeVideo(path: string, opts: { maxTokens?: number } = {}): Promise<VideoVisionResult> {
  const model = videoModel()
  let bytes = 0
  try {
    bytes = readFileSync(path).length
  } catch (e: any) {
    return errorResult(`读不到视频文件：${e?.message || e}`, model, 0)
  }

  const prompt = videoPrompt()

  // 小视频：直接把原文件送上去（多帧时序理解是 Qwen3-VL 的强项，别自己抽帧削弱它）
  if (bytes <= VISION_VIDEO_MAX_BYTES) {
    let b64 = ''
    try {
      b64 = readFileSync(path).toString('base64')
    } catch (e: any) {
      return errorResult(`读不到视频文件：${e?.message || e}`, model, 0)
    }
    const r = await callVision(model, [
      { type: 'video_url', video_url: { url: `data:video/mp4;base64,${b64}` } },
      { type: 'text', text: prompt },
    ], opts.maxTokens ?? 800)
    if (r.error) return errorResult(r.error, model, r.ms)
    return { ok: true, description: r.ans!, reason: '', model, mode: 'video', ms: r.ms }
  }

  // 大视频：抽帧后当多图送（Qwen3-VL 接多张图片是合法的）
  const { frames, reason } = await extractFrames(path)
  if (!frames.length) return errorResult(reason, model, 0)
  const content: any[] = frames.map(f => ({
    type: 'image_url',
    image_url: { url: `data:image/jpeg;base64,${f}` },
  }))
  content.push({
    type: 'text',
    text: `下面是同一段视频按时间顺序抽出的 ${frames.length} 帧。${prompt}`,
  })
  const r = await callVision(model, content, opts.maxTokens ?? 800)
  if (r.error) return errorResult(r.error, model, r.ms)
  return { ok: true, description: r.ans!, reason: '', model, mode: 'frames', frames: frames.length, ms: r.ms }
}
