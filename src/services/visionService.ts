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

/**
 * 视频理解的默认提问。**问什么决定答什么**，这个模板是被实测推翻重写过的。
 *
 * 旧版是「请描述这段视频：1）画面里在发生什么；2）把画面中出现的文字原样抄出来」。
 * 同一段菜摊视频实测，两件事都坏：
 *
 * 1. **「请描述」是开放式指令，模型理解成"尽可能全面覆盖"**，于是逐项清点：
 *    白菜、西兰花、玉米、蘑菇、白色塑料筐、透明塑料袋、黑色面包车、树木、
 *    灰色瓷砖、落叶、潮湿……187 字，而用户要的「这条在讲什么事」被淹掉了。
 *    三版对照下，旧版 187 字仍未在第一句说清事，新版第一句就是
 *    「一名男子在路边摊位整理蔬菜，旁边停着一辆货车」。
 *
 * 2. **「把文字原样抄出来」预设了画面里有字，且没给"没有字"这个出口**。
 *    模型为了交差就从模糊像素里硬解字符——同一段视频反复调用给出**不同**答案：
 *    `FJ.BW8975`、`粗壮的蔬菜`、`10.158975`、`粤UJ5897S`（最后一次是定向问车牌），
 *    而真实车牌是「闽D·F53875」一类。**四次四个答案**就是"它在猜而不是在读"的
 *    铁证，不是偶发幻觉。
 *
 * 所以第三版把"事件"放第一位，并**明确允许说没有**。宁可答"没看清"，
 * 不要一段看起来很全、实际一半是编的描述。
 *
 * 第三版还有一个**视角错位**，用户读完输出才指出来：模板问的是「**谁**在哪干什么」，
 * 模型就答画面里的主体——「一名男子在路边摊位整理蔬菜」。可这是微信里某人**自己拍**
 * 发给别人看的，看的人想知道的是「**拍的人当时在做什么、他看到了什么**」，
 * 而拍摄者本人往往不在画面里。同一段菜摊视频三版对照：
 *
 * - 问「谁在干什么」→「一名男子在路边摊位整理蔬菜，旁边停着一辆小货车」（画面说明书）
 * - 问「拍的人在做什么」→「我当时在路边一个菜摊前，看到一个穿深色衣服的人正弯着腰
 *   整理地上的蔬菜」（视角对了，但第一人称会被助手误当成自己）
 * - 第三人称 + 指代区分（本版）→「拍视频的人应该是路过街边摊位，在附近逛街时拍下了
 *   一处蔬菜摊。他看到了一个摊主正在整理蔬菜」——拍摄者作主语，被拍者作宾语
 *
 * 三条硬约束不能少：**指代要分清**（都说「他」会指混两个人）、
 * **要有画面依据**（第一人称视角/走动/镜头对着什么）、**判断不出就不提拍摄者**
 * （固定机位、录屏、别人拍的转发）。第三条是防编造：不能为了凑一个"拍摄者在干嘛"
 * 给监控画面安一个路人。
 */
const DEFAULT_VIDEO_PROMPT =
  '这段视频是微信里收到的——是**某个人自己拍的**。\n'
  + '看的人想知道：**拍视频的人当时在做什么，他看到了什么**。\n'
  + '先用一两句话按这个顺序说清：拍视频的人当时在干什么（去了哪、在做什么事），'
  + '他在那儿看到了什么（谁、在干什么）。'
  + '这类随手拍多数是走路、逛街时拍的，「他在做什么」常见是路过、逛街、买东西、办事'
  + '——有画面依据就这么说，没依据就别硬安。\n'
  + '指代要分清：说拍摄者用「拍视频的人」，说画面里的人用「一个男的」「摊主」这类，不要都用「他」。\n'
  + '拍摄者在干什么要**有依据**（第一人称视角、走动、镜头对着什么、周围是什么场所）：'
  + '能判断就直说；只能猜个大概就用「像是」「应该是」；'
  + '完全判断不出（固定机位、录屏、别人拍的转发）就**不提拍摄者**，直接说画面里的事。\n'
  + '然后最多补三句关键细节，只写支撑那句话的东西：'
  + '不要逐个清点画面里的物品，不要按「左侧/右侧」逐区域扫，不要罗列清单。\n'
  + '只有**实在看不出**在干什么时，才回答「看不出这段视频在讲什么」，不要硬凑细节。\n'
  + '关于文字：画面里没有文字，就**完全不要提文字这件事**。'
  + '确实有清晰可读的文字（招牌、车牌、字幕、屏幕上的字）才抄出来；'
  + '有字但看不清，就说「有字但看不清」——绝对不要猜、不要凑、不要从模糊形状里猜字。'

/**
 * 定向提问：调用方只关心画面里的某一样东西时用（车牌号、招牌上的字、桌上有几道菜）。
 *
 * **为什么单独一条**：默认模板收紧文字之后（见上），"读车牌"这类需求会失去出口。
 * 收紧不等于砍掉能力——用户明确要那一个细节时，就该有一条只干这件事的路。
 * 这条路的规矩相反：**只答被问的那一样，其余一律不描述**，且看不清必须说看不清。
 */
function focusPrompt(focus: string): string {
  return '这段视频只看一件事：' + focus + '\n'
    + '看到了就逐字说清楚，不要漏、不要改写；'
    + '看不清、或者画面里根本没有，就直接说「看不清」或「这段视频里没有」——'
    + '绝对不要猜、不要编。除了这件事，不要再描述别的内容。'
}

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
 *
 * `focus` 给了就走**定向**那条：只看被问的那一样，其余不描述（见 `focusPrompt`）。
 * 不给就是整体概述（默认模板，**拍摄者视角** + 事件优先）。用户问"这视频在干嘛"和问"车牌多少"
 * 是两个需求，一条模板同时满足就会两头都不准——这是 2026-12-02 实测的结论。
 */
export async function describeVideo(
  path: string,
  opts: { maxTokens?: number; focus?: string } = {},
): Promise<VideoVisionResult> {
  const model = videoModel()
  let bytes = 0
  try {
    bytes = readFileSync(path).length
  } catch (e: any) {
    return errorResult(`读不到视频文件：${e?.message || e}`, model, 0)
  }

  // 定向问题按 200 字截断：它是**调用方拼进来的自由文本**，不该让它把整个模板挤掉
  const focus = String(opts.focus ?? '').trim().slice(0, 200)
  const prompt = focus ? focusPrompt(focus) : videoPrompt()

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
