/**
 * `look_at_video` 工具的实现（从 assistantTools god-file 分出来）。
 *
 * 视频与图片走两条完全不同的路：图片直接交给助手主模型，视频不行——
 * DeepSeek 的 API 不接受 `video_url`（实测 422），所以走「本机取文件 →
 * 独立视觉模型描述 → 把描述回灌给主模型」两级结构。
 * 这里只放这条链的实现；声明在 assistantToolDefs，注册留在 executeTool。
 *
 * 三个私有 helper（fmtBytes / resolveTalker / fail）由 assistantTools 注入进来，
 * 避免把这个文件的依赖面扩大到数据库与联系人模块。
 */
import { describeVideo } from './visionService.js'
import { runPythonJson } from './pythonBridge.js'
import { privacyGate } from './assistantPrivacy.js'
import type { ToolContext } from './assistantTools.js'
import type { ReadVideoResult } from '../types/pythonOutputs.js'

const MAX_VIDEOS_PER_TURN = 1

function fmtBytes(bytes: number): string {
  const n = Number(bytes) || 0
  if (n <= 0) return '大小未知'
  if (n < 1024) return `${n} 字节`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export interface VisionToolDeps {
  resolveTalker: (name: string) => Promise<string>
  fail: (what: string, result: { error?: string; stderr?: string }) => string
}

export async function lookAtVideoTool(args: Record<string, any>, ctx: ToolContext, deps: VisionToolDeps): Promise<string> {
  const { resolveTalker, fail } = deps
  const contact = String(args.contact || '').trim()
  const video = String(args.video ?? '').replace(/^#/, '').trim()
  if (!video) return '(缺少 video 参数)'
  if (!contact) return '(缺少 contact 参数：看视频要说明在哪个会话)'
  if (!/^\d+$/.test(video)) {
    return `(video 要填 get_messages 里 [视频 #N] 的编号，收到的是「${video.slice(0, 20)}」)`
  }
  // 第一层门：strict 模式（第三方聊天正文不出境）下视频也不出去。
  if (privacyGate.mode() === 'strict' && !privacyGate.isLocalInference()) {
    return '(当前隐私模式是 strict：视频不发出本机，用不了这个工具。'
      + '要读视频请先把 assistantPrivacy 调成 balanced 或 open。)'
  }
  // 一轮最多一段视频。视频按体积算钱（一次可能几十 MB），也按体积算隐私。
  const seen = ctx.lookedVideos ?? 0
  if (seen >= MAX_VIDEOS_PER_TURN) {
    return `(这一轮已经看过 ${MAX_VIDEOS_PER_TURN} 段视频了，先把已经看到的说完，别再取)`
  }
  const talker = await resolveTalker(contact)
  // 取视频：定位本机文件。90 秒兜底——助手是**串行**处理消息的，
  // 一次卡住会挡住后面所有人的话，所以宁可说"取视频失败"。
  const r = await runPythonJson<ReadVideoResult>('read_video.py',
    ['--talker', talker, '--local-id', video, '--json'], { timeoutMs: 90_000 })
  if (!r.ok) return fail('取视频失败', r)
  if (!r.data?.path) {
    const reason = r.data?.reason || '本机没有这段视频'
    const hint = r.data?.hint ? `（${r.data.hint}）` : ''
    return `(没取到 #${video} 的视频：${reason}${hint})`
  }
  // 视频 → 文字描述。**DeepSeek 不接受 video_url**，所以这一步必须由
  // 独立的视觉模型做，助手主模型读的是它给的描述（见 visionService）。
  // `focus` 是"只问某一样东西"（车牌、招牌字）——不填就是整体概述。
  const focus = String(args.focus ?? '').trim()
  const v = await describeVideo(r.data.path, focus ? { focus } : {})
  if (!v.ok) {
    return `(视频 #${video} 找到了（${fmtBytes(r.data.bytes ?? 0)}），但看不了：${v.reason})`
  }
  ctx.lookedVideos = seen + 1
  const size = fmtBytes(r.data.bytes ?? 0)
  const dur = r.data.seconds ? `，${r.data.seconds} 秒` : ''
  const how = v.mode === 'frames' ? `（抽了 ${v.frames} 帧看）` : ''
  // 定向问的时候说清"它只看了这一样"，否则助手会把一句窄答案当成整体概述转述
  const what = focus ? `只看了「${focus}」，说` : '看后说'
  // **描述是模型的输出，不是事实**。说清这一点，助手才不会把模型的
  // 猜测当成本机视频里的确定内容转述给用户。
  return `(视频 #${video}：${size}${dur}。视觉模型（${v.model}）${what}：\n${v.description}\n`
    + `——以上是视觉模型的描述，可能有误；要确认细节请让人核对原视频。${how})`
}
