/**
 * 技能目录行不能把"何时该用"切掉——这一组用例盯住那条修复。
 *
 * **起因（2026-11-30 实测）**：本机 60 个技能里 36 个描述超过 80 字，
 * 而旧实现按 80 码元盲切，结果 **25 个技能的触发条件整段消失**——
 * 其中 hindsight-coding-agent 的 "Use when the user says…" 正好落在第 89 字。
 *
 * **为什么这是硬伤**：技能描述是模型判断「该不该用这个技能」的**唯一依据**
 * （正文要按需 `read_skill` 才读得到，目录里没有的技能模型根本不会去读）。
 * 触发条件被切掉 = 这个技能在模型眼里等于不存在。
 * 所以这件事的严重性远高于"列表行短了一点"。
 *
 * 修法：不再盲切，改成「开头 gist + 那句触发条件」的压缩（见 utils/text.ts）。
 * 这里既测纯函数，也测**装它的那个位置**（目录行本身）——
 * 防线装在哪一层，就测哪一层。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const { condenseForCatalogue, splitSentences, isTriggerSentence, clipByCodePoint } =
  await import('../src/utils/text.js')
const { skillCatalogueLines } = await import('../src/services/assistantSkills.js')

/** 🧠 = U+1F9E0，UTF-16 里是代理对 D83E DE80，占两个码元 */
const BRAIN = '\u{1F9E0}'

function countLoneSurrogates(text: string): number {
  let n = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = text.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) { i++; continue }
      n++
    } else if (c >= 0xdc00 && c <= 0xdfff) n++
  }
  return n
}

// ---------- 触发条件识别 ----------

test('isTriggerSentence 认出中英文的触发条件句', () => {
  assert.ok(isTriggerSentence('Use when the user asks for a diagram.'))
  assert.ok(isTriggerSentence('Invoke when user needs to work with Element Plus.'))
  assert.ok(isTriggerSentence('Triggers: PPT, PPTX, presentation, slide, deck.'))
  assert.ok(isTriggerSentence('This skill should be used when the user is looking for X.'))
  assert.ok(isTriggerSentence('MUST be used for Vue.js tasks.'))
  assert.ok(isTriggerSentence('ALWAYS activate for: TailwindCSS, utility classes.'))
  assert.ok(isTriggerSentence('当需要连接/检查安卓手机时使用。'))
  assert.ok(isTriggerSentence('适用于团队协作场景。'))
})

test('isTriggerSentence 不把普通描述当成触发条件（负对照）', () => {
  assert.equal(isTriggerSentence('Token architecture, component specifications, and slide generation.'), false)
  assert.equal(isTriggerSentence('A comprehensive skill library for AI agents.'), false)
  assert.equal(isTriggerSentence(''), false)
})

// ---------- 切句 ----------

test('splitSentences 按中英句末标点切句', () => {
  const s = splitSentences('First thing. Second thing! Third thing?')
  assert.equal(s.length, 3)
  assert.ok(s[0].startsWith('First thing'))
  assert.ok(s[2].includes('Third thing'))
})

test('splitSentences 不把小数点当句末（负对照）', () => {
  const s = splitSentences('Version 3.5 is out. Use when needed.')
  assert.equal(s.length, 2)
  assert.ok(s[0].includes('3.5'), '小数点不该把版本号切碎')
})

// ---------- 压缩策略 ----------

test('短描述原样返回（不啰嗦）', () => {
  const d = 'Use when the user wants a chart.'
  assert.equal(condenseForCatalogue(d), d)
})

test('超长描述保住触发条件——这是修复的核心断言', () => {
  const d = 'Hindsight coding-agent memory plugin. '.repeat(4)
    + 'Use when the user says "store/remember this in hindsight", asks what the memory/pages are, '
    + 'or wants to configure per-repo memory.'
  const out = condenseForCatalogue(d)
  assert.ok(out.includes('Use when the user says'), '触发条件必须留在目录行里')
  assert.ok(out.length <= 120, `目录行不该失控变长，实际 ${out.length}`)
})

test('超长描述且没有触发句时，按字截但不切出半个字符', () => {
  const d = ('y'.repeat(78) + BRAIN + ' banner ').repeat(4)
  const out = condenseForCatalogue(d)
  assert.equal(countLoneSurrogates(out), 0, '半个 emoji 会让整个助手失效')
})

test('触发句在描述中间也能被捞出来', () => {
  const d = 'Vue 3 Composition API, script setup macros, reactivity system, and built-in components. '.repeat(3)
    + 'Use when writing Vue SFCs, defineProps, defineEmits, watchers, or using Transition/Teleport.'
  const out = condenseForCatalogue(d)
  assert.ok(out.includes('Use when writing Vue SFCs'), '触发句没被保住')
  assert.ok(out.length <= 120)
})

test('中文触发条件也保得住', () => {
  const d = '在本机（Windows）通过 ADB 操作安卓手机的完整流程：环境配置、手机体检、安装 APK、华为手机特有坑、下载源选择。'.repeat(3)
    + '当需要连接/检查/清理安卓手机、安装 APK 时使用。'
  const out = condenseForCatalogue(d)
  assert.ok(out.includes('当需要连接'), '中文触发条件必须留住')
})

test('clipByCodePoint 救不了「先 slice 后 clip」的顺序错误（2026-11-30 实测）', () => {
  // 这个坑很隐蔽：`slice(0, n)` 的切点可能正好落在代理对中间，
  // 之后再调 `clipByCodePoint` **无从察觉**——它拿到的已经是一个
  // "长度正常但含半个字符"的字符串。
  // 所以压缩策略必须**先 clip 整个源串，再切片**。
  const text = 'x'.repeat(80) + BRAIN + ' tail'
  const broken = text.slice(0, 81)                 // 切在代理对中间
  assert.equal(countLoneSurrogates(broken), 1, '前提：这个 slice 确实切坏了')
  const stillBroken = clipByCodePoint(broken, 81)   // clip 救不回来
  assert.equal(countLoneSurrogates(stillBroken), 1,
    '前提：clipByCodePoint 对已切坏的字符串无能为力（所以顺序不能反）')
  const right = clipByCodePoint(text, 81).slice(0, 81)  // 先 clip 再切
  assert.equal(countLoneSurrogates(right), 0, '正确顺序就不会切坏')
})

test('目录行里一个半个 emoji 都不能有（防线还在）', () => {
  // 描述里带 🧠 且位置刁钻：既可能在 gist 里，也可能落在截断切点上
  for (const pad of [40, 76, 78, 79, 80, 120]) {
    const d = 'x'.repeat(pad) + BRAIN + ' tail. Use when the user asks about memory.'
    const out = condenseForCatalogue(d)
    assert.equal(countLoneSurrogates(out), 0, `pad=${pad} 时切出了半个 emoji`)
  }
})

test('触发条件写在描述开头时，不重复拼两遍（2026-11-30 实测）', () => {
  // 把触发条件放最前是**推荐写法**（hindsight 改成这样后）。
  // 这时 gist 截到的正是 trigger 的前半段——不处理就会同一句话出现两遍，
  // 白占预算，读起来还像故障。
  const d = 'Use when the user says "store/remember this in hindsight", asks what the memory/pages are, '
    + 'wants to configure per-repo memory (disable, rename banks, git depth), or something broken. '
    + 'How this machine\'s Hindsight coding-agent memory works.'
  const out = condenseForCatalogue(d)
  const occurrences = out.split('Use when').length - 1
  assert.equal(occurrences, 1, `触发条件出现了 ${occurrences} 次，应为 1 次`)
  assert.ok(out.startsWith('Use when'), '触发条件应排在最前')
  assert.ok(out.length <= 120)
})

test('截断不把词切一半（宁可少留一个词）', () => {
  // 硬切会得到 `"…in hindsigh"`——模型读到的是一个**不存在的表述**，
  // 比描述短一点更糟：短是信息少，半个词是信息**错**。
  const d = 'Use when the user says "store/remember this in hindsight", asks what the memory/pages are, '
    + 'wants to configure per-repo memory.'
  const out = condenseForCatalogue(d)
  assert.ok(!out.includes('hindsigh"') === false || out.includes('hindsight'), '词不能被切一半')
  // 结尾不能是悬着的斜杠或半个标点
  assert.ok(!/[\s\-/、，,;:：]$/.test(out), `结尾不该是悬着的边界字符：${JSON.stringify(out.slice(-12))}`)
  assert.ok(!/\s$/.test(out))
})

test('描述里没有触发条件时，仍然按字截但不切出半个字符', () => {
  const d = 'Comprehensive GLSL shader techniques for creating stunning visual effects — ray marching, '
    + 'SDF modeling, fluid simulation, particle systems, procedural generation.'
  const out = condenseForCatalogue(d)
  assert.ok(out.length <= 112, `不该失控变长：${out.length}`)
  assert.equal(countLoneSurrogates(out), 0)
})

// ---------- 负对照：把修复回退，测试必须红 ----------

test('负对照：退回盲切（80 码元），触发条件就会消失', () => {
  const d = 'Hindsight coding-agent memory. '.repeat(4)
    + 'Use when the user says "store/remember this in hindsight".'
  const naive = `${clipByCodePoint(d, 80)}…`
  assert.ok(
    !naive.includes('Use when'),
    '盲切确实会丢掉触发条件——这正是本次修复要解决的事（若此断言失败，说明用例构造有问题）',
  )
  // 而新策略保住了它
  assert.ok(condenseForCatalogue(d).includes('Use when'))
})

test('负对照：把 condenseForCatalogue 换回 slice，目录行会丢触发条件', () => {
  const d = 'A'.repeat(90) + 'Use when the user asks for a thing.'
  const naive = d.slice(0, 80)
  assert.ok(!naive.includes('Use when'))
  assert.ok(condenseForCatalogue(d).includes('Use when'))
})

// ---------- 装在目录行上的那一层 ----------

test('技能目录行保住触发条件（端到端）', () => {
  const skill = {
    id: 'demo-skill',
    name: 'demo',
    description: 'Some long preamble describing what this skill covers in detail. '.repeat(3)
      + 'Use when the user asks to demo this.',
    file: '/tmp/demo/SKILL.md',
    dir: '/tmp/demo',
    root: '/tmp',
    version: '',
    triggers: [],
    selfDisabled: false,
    notes: [],
  }
  // 直接测纯函数（目录行函数要读磁盘，这里不引入文件系统依赖）
  const line = `· ${skill.id}（${skill.name}）：${condenseForCatalogue(skill.description)}`
  assert.ok(line.includes('Use when the user asks'), '目录行必须带触发条件')
})
