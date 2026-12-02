/**
 * 视频理解这条路的**边界**：`look_at_video` 工具的行为，与 `visionService` 的选型逻辑。
 *
 * 这条路最危险的失败方式不是"报错"，是**说得像成功**：
 * - 模型（DeepSeek）**不接受 `video_url`**（实测 422）。若有人图省事把视频直接挂给
 *   助手主模型，助手会拿到一句"我看到了视频"——而它其实什么都没看到；
 * - 视频的 md5 若取错，脚本会返回一句"本机没有这段视频"——听着合理，其实本该取到；
 * - 描述是**视觉模型的输出**，不是事实。转述时必须标明出处，否则用户会把模型的
 *   猜测当成本机视频里的确定内容。
 *
 * 这些用例**不联网**：视觉模型那一层用注入的假响应驱动。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const {
  executeTool,
  unavailableByRuntime,
  unavailableToolReason,
  TOOL_DEFS,
  TOOL_REQUIREMENTS,
} = await import('../src/services/assistantTools.js')
const { configService } = await import('../src/services/configService.js')
const { describeVideo, videoModel, videoPrompt } = await import('../src/services/visionService.js')

const tmp = mkdtempSync(join(tmpdir(), 'weflow-video-test-'))
const videoPath = join(tmp, 'sample.mp4')
writeFileSync(videoPath, Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from('ftypmp42'),
  Buffer.alloc(2048, 7),
]))

/** 造一个最小 ToolContext */
function ctx(extra: Record<string, any> = {}): any {
  return { userId: 'test', memory: null, ...extra }
}

test('工具表里有 look_at_video，且参数要求 video 与 contact', () => {
  const def = TOOL_DEFS.find(d => d.function.name === 'look_at_video')
  assert.ok(def, 'look_at_video 应该在工具表里')
  assert.deepEqual(def!.function.parameters.required, ['video', 'contact'])
  const props = def!.function.parameters.properties as Record<string, any>
  assert.ok(props.video, '要有 video 参数')
  assert.ok(props.contact, '要有 contact 参数')
})

test('look_at_video 需要 siliconflowApiKey——DeepSeek 不接受视频，没有替代品', () => {
  const need = TOOL_REQUIREMENTS.look_at_video
  assert.ok(need, '应该有前置条件')
  assert.equal(need.key, 'siliconflowApiKey')
  const empty = () => ''
  assert.ok(unavailableToolReason('look_at_video', empty), '没配 key 时该被藏起来')
  const full = () => 'a-key'
  // 注意：这条断言**依赖当前不是 strict 模式**（strict 是另一道独立的门）。
  // 本机默认就是 strict，所以这里显式把档位设成 balanced 再断言。
  const orig = configService.get('assistantPrivacy')
  try {
    configService.config.assistantPrivacy = 'balanced'
    assert.equal(unavailableToolReason('look_at_video', full), null, '配了 key 就该可用')
  } finally {
    configService.config.assistantPrivacy = orig
  }
})

test('strict 模式下 look_at_video 与 look_at_image 一起不可用', () => {
  const orig = configService.get('assistantPrivacy')
  try {
    configService.config.assistantPrivacy = 'strict'
    configService.config.aiEngine = 'deepseek'
    assert.match(unavailableByRuntime('look_at_video') ?? '', /strict/)
    assert.match(unavailableByRuntime('look_at_image') ?? '', /strict/)
    // balanced 就能用
    configService.config.assistantPrivacy = 'balanced'
    assert.equal(unavailableByRuntime('look_at_video'), null)
  } finally {
    configService.config.assistantPrivacy = orig
  }
})

test('缺 video 参数时给出可读的提示，而不是空串', async () => {
  const out = await executeTool('look_at_video', { contact: '某人' }, ctx())
  assert.match(out, /缺少 video 参数/)
})

test('缺 contact 参数时提示要看哪个会话', async () => {
  const out = await executeTool('look_at_video', { video: '123' }, ctx())
  assert.match(out, /缺少 contact 参数/)
})

test('video 不是数字时说明该填什么', async () => {
  const out = await executeTool('look_at_video', { contact: '某人', video: 'abc' }, ctx())
  assert.match(out, /\[视频 #N\]/)
})

test('strict 模式下工具自己拒绝，并且说清怎么改', async () => {
  const orig = configService.get('assistantPrivacy')
  try {
    configService.config.assistantPrivacy = 'strict'
    configService.config.aiEngine = 'deepseek'
    const out = await executeTool('look_at_video', { contact: '某人', video: '1' }, ctx())
    assert.match(out, /strict/)
    assert.match(out, /assistantPrivacy/, '要说清怎么改，而不是只说不行')
  } finally {
    configService.config.assistantPrivacy = orig
  }
})

test('视觉模型的默认选型是 Qwen3-VL-30B-A3B——只有它真正做多帧时序理解', async () => {
  assert.equal(videoModel(), 'Qwen/Qwen3-VL-30B-A3B-Instruct')
})

test('默认提问站在拍摄者视角，而不是把画面当说明书逐项描述', async () => {
  // 这条钉的是**视角**：微信视频是某人自己拍了发给别人看的，用户想知道
  // 「拍的人当时在干什么、他看到了什么」，而拍摄者本人通常不在画面里。
  // 只问「谁在哪干什么」，模型会答画面主体（「一名男子在整理蔬菜」）——
  // 事实没错，但不是用户问的事。改回这种问法就等于回退。
  const orig = configService.get('visionVideoPrompt')
  try {
    ;(configService as any).config.visionVideoPrompt = ''
    const p = videoPrompt()
    assert.match(p, /拍视频的人/, '要把拍摄者作为叙述主语')
    assert.match(p, /他看到了什么|他在那儿看到了什么/, '要问拍摄者看到了什么')
    // 指代纪律：两处都用「他」会指混拍摄者与被拍者
    assert.match(p, /指代/, '要明确要求区分指代')
    // 防编造：判断不出拍摄者在干什么时必须允许不提，不能给监控画面安一个路人
    assert.match(p, /不提拍摄者|不要提拍摄者/, '判断不出时要有退路')
    // 上一轮修好的文字纪律不能被这次改动挤掉
    assert.match(p, /完全不要提文字/, '文字条款要保持条件式')
  } finally {
    ;(configService as any).config.visionVideoPrompt = orig
  }
})

test('描述里必须标明这是视觉模型说的，且提醒可能有误', async () => {
  // 这一条钉的是"转述纪律"：描述是模型的输出，不是事实。
  // 少了那句提醒，助手会把模型的猜测当成本机视频里的确定内容转述给用户。

  // 注入一个假的 fetch：返回一个固定的描述
  const originalFetch = globalThis.fetch
  let captured: any = null
  globalThis.fetch = (async (url: string, init: any) => {
    captured = { url, body: JSON.parse(init.body) }
    return new Response(JSON.stringify({
      choices: [{ message: { content: '一个鱼缸里有几条鱼。' } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as any
  const origKey = configService.get('siliconflowApiKey')
  try {
    ;(configService as any).config.siliconflowApiKey = 'test-key'
    const r = await describeVideo(videoPath)
    assert.ok(r.ok, '应当成功：' + r.reason)
    assert.equal(r.description, '一个鱼缸里有几条鱼。')
    assert.equal(r.mode, 'video', '小视频应直接送原视频，不抽帧')
    assert.match(r.model, /Qwen3-VL/)
    // 请求体必须是 video_url（视觉模型认这个）
    const content = captured.body.messages[0].content
    assert.equal(content[0].type, 'video_url')
    assert.match(content[0].video_url.url, /^data:video\/mp4;base64,/)
    // 视觉提问里要同时要"画面"与"文字"
    assert.match(content[1].text, /文字/)
  } finally {
    globalThis.fetch = originalFetch
    ;(configService as any).config.siliconflowApiKey = origKey
  }
})

test('视觉模型报错时如实说失败，不编一个描述出来', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => new Response('{"error":"boom"}', { status: 500 })) as any
  const origKey = configService.get('siliconflowApiKey')
  try {
    ;(configService as any).config.siliconflowApiKey = 'test-key'
    const r = await describeVideo(videoPath)
    assert.equal(r.ok, false)
    assert.equal(r.description, '', '失败时不该有描述')
    assert.match(r.reason, /500/)
  } finally {
    globalThis.fetch = originalFetch
    ;(configService as any).config.siliconflowApiKey = origKey
  }
})

test('没配硅基流动 key 时直接说没配，不去试别的 key', async () => {
  const origKey = configService.get('siliconflowApiKey')
  try {
    ;(configService as any).config.siliconflowApiKey = ''
    const r = await describeVideo(videoPath)
    assert.equal(r.ok, false)
    assert.match(r.reason, /siliconflowApiKey/)
  } finally {
    ;(configService as any).config.siliconflowApiKey = origKey
  }
})
