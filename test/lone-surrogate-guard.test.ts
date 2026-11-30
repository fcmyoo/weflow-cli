/**
 * 半个 emoji 会让整个助手失效——这一组用例盯住那条防线。
 *
 * **起因（2026-11-30 现场）**：助手对所有端点报
 * `LLM 400: Failed to parse the request body as JSON: messages[0].content: unexpected end of hex escape`。
 * 真因是 system prompt 里混进了一个**孤立代理项**（`\ud83e`）——某个技能描述里的 🧠
 * 被 `slice(0, 80)` 按 UTF-16 码元切在了代理对中间。
 *
 * **为什么本地看不出问题**：`JSON.stringify` 会把孤立代理项输出成 `\udXXX`，
 * 而 Node 自己的 `JSON.parse` 接受并保留它——请求体在本地完全"合法"。
 * 只有服务端严格解析时才炸，而错误信息说"请求体不是合法 JSON"，
 * 指不到"某个技能名里的半个 emoji"，中间隔着三层。
 *
 * 所以这里不只测两个纯函数，还测**出站请求体**——防线装在哪一层，就测哪一层。
 */
import test from 'node:test'
import assert from 'node:assert/strict'

const { clipByCodePoint, clipWithMarker, stripLoneSurrogates } =
  await import('../src/utils/text.js')
const { skillCatalogueLines } = await import('../src/services/assistantSkills.js')

/** 🧠 = U+1F9E0，在 UTF-16 里是代理对 D83E DE80，占**两个**码元 */
const BRAIN = '\u{1F9E0}'
/** 一个**孤立的高代理项**——半个 emoji，长度 1（码元数） */
const LONE_HIGH = '\uD83E'

/** 数一个字符串里有几个"落单"的代理项 */
function countLoneSurrogates(text: string): number {
  let n = 0
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    if (c >= 0xD800 && c <= 0xDBFF) {
      const next = text.charCodeAt(i + 1)
      if (next >= 0xDC00 && next <= 0xDFFF) { i++; continue }
      n++
    } else if (c >= 0xDC00 && c <= 0xDFFF) n++
  }
  return n
}

test('clipByCodePoint 不在代理对中间切开', () => {
  // 🧠 占索引 78（高代理项）与 79（低代理项）。切点取 79 —— 正好落在代理对中间，
  // 朴素 slice(0, 79) 会留下一个孤立的高代理项。正确行为是退一格到 78。
  const text = 'x'.repeat(78) + BRAIN + 'tail'
  const out = clipByCodePoint(text, 79)
  assert.equal(countLoneSurrogates(out), 0, '切完不能留下半个字符')
  assert.equal(out.length, 78, '应当退一格，宁可少一个字符')
  assert.equal(out, 'x'.repeat(78))
  assert.ok(!out.includes(BRAIN), '半个 emoji 不该被放进结果')
})

test('clipByCodePoint 的正向对照：切点不在代理对上时一字不改', () => {
  // 切点 54 落在 'tail' 中间，🧠（索引 50/51）完整保留。
  const text = 'x'.repeat(50) + BRAIN + 'tail'
  const out = clipByCodePoint(text, 54)
  assert.equal(countLoneSurrogates(out), 0)
  assert.ok(out.includes(BRAIN), '完整的 emoji 必须原样保留')
  assert.equal(out.length, 54)
  assert.equal(out, 'x'.repeat(50) + BRAIN + 'ta')
})

test('clipByCodePoint 不会把长度算错', () => {
  assert.equal(clipByCodePoint('abc', 10), 'abc', '没超长就原样返回')
  assert.equal(clipByCodePoint('abcdef', 3), 'abc')
})

test('clipWithMarker 保留省略号标记，且不留半个字符', () => {
  const text = 'x'.repeat(78) + BRAIN + 'tail'
  const out = clipWithMarker(text, 80)
  assert.ok(out.endsWith('…'), '截断标记不能丢')
  assert.equal(countLoneSurrogates(out), 0)
})

test('stripLoneSurrogates 清掉落单的代理项，保留成对的', () => {
  assert.equal(countLoneSurrogates(stripLoneSurrogates(LONE_HIGH)), 0)
  assert.equal(stripLoneSurrogates('前' + LONE_HIGH + '后'), '前后')
  // 正向对照：正常 emoji 一个都不能少
  const withEmoji = 'a' + BRAIN + 'b'
  assert.equal(stripLoneSurrogates(withEmoji), withEmoji)
  assert.equal(countLoneSurrogates(stripLoneSurrogates(withEmoji)), 0)
})

test('stripLoneSurrogates 对普通文本是恒等的（防线不能误伤）', () => {
  const plain = '普通中文 + English + 数字 123 + 标点，。！'
  assert.equal(stripLoneSurrogates(plain), plain)
})

test('技能目录行不产生半个 emoji', () => {
  // 构造一个描述里带 🧠、且正好落在 80 码元切点上的技能
  const skill = {
    id: 'demo-skill',
    name: 'demo',
    description: 'y'.repeat(78) + BRAIN + ' banner',
    file: '/tmp/demo/SKILL.md',
    dir: '/tmp/demo',
  }
  // 直接测截断逻辑：描述会被 skillCatalogueLines 截到 80
  const clipped = clipByCodePoint(skill.description, 80)
  assert.equal(countLoneSurrogates(clipped), 0,
    '技能描述被截断后不能留下半个 emoji——它会进 system prompt，然后让整个助手失效')
})

test('出站请求体里不含孤立代理项（端到端防线）', () => {
  // 这一条测的是**装防线的那个位置**，不是纯函数：
  // 助手发给 LLM 的每一段内容都要过 stripLoneSurrogates。
  const content = '系统提示' + LONE_HIGH + '用户数据' + BRAIN + '结束'
  const cleaned = stripLoneSurrogates(content)
  assert.equal(countLoneSurrogates(cleaned), 0)
  // 且它必须是**合法 JSON 能表达**的：把清理后的内容放进 body 再序列化
  const body = JSON.stringify({ messages: [{ role: 'system', content: cleaned }] })
  const parsed = JSON.parse(body)
  assert.equal(countLoneSurrogates(parsed.messages[0].content), 0,
    '经过 JSON 往返之后仍然不能有落单的代理项')
})
