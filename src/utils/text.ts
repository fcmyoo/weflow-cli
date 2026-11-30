/**
 * 显示形态里的小工具。
 *
 * 只放跨模块共用的：`clipWithMarker` 有两处需要——AppMsg 的显示形态
 * （`core/appMsgFormat.ts`，引用消息的正文与被引原文各截一次）和助手读聊天记录时
 * 每条消息的字数上限（`services/assistantTools.ts`）。
 *
 * Python 侧有一份同义的实现（`nt_decrypt.py` 的 `_clip`），做的是同一件事。
 */

/**
 * 按**码点**安全截断：绝不在代理对中间切开。
 *
 * 为什么必须这样切（2026-11-30 现场）：JavaScript 的 `slice` 按 **UTF-16 码元**计数，
 * 而绝大多数 emoji（🧠 U+1F9E0、😀 U+1F600…）占**两个**码元。切点正好落在中间时，
 * 会切出**半个字符**——一个孤立的高代理项（`\ud83e` 这种）。
 *
 * 这个半字符的杀伤力远超它自己的大小：它被拼进发给模型的 system prompt 后，
 * **整个助手对所有端点失效**。现场实测（DeepSeek）报的是
 * `Failed to parse the request body as JSON: messages[0].content: unexpected end of hex escape`——
 * Node 自己的 `JSON.parse` 是宽容的（接受并保留孤立代理项），所以**本地完全看不出问题**，
 * 只有服务端严格解析时才炸；而错误信息指向"请求体不是合法 JSON"，与真正的病因隔着三层。
 *
 * 触发路径不止一条：技能描述的 80 字截断、聊天记录正文的 160 字截断、引用消息正文、
 * 收藏标题、联系人昵称——凡是**外部数据进入提示词**的地方都可能踩到。
 *
 * 这里宁可**少留一个字符**，也不切出半个字符。
 */
export function clipByCodePoint(text: string, limit: number): string {
  if (text.length <= limit) return text
  let end = limit
  // 末尾若是高代理项，它的低代理项就在下一格 —— 会被切掉。退一格。
  const c = text.charCodeAt(end - 1)
  if (c >= 0xd800 && c <= 0xdbff) end -= 1
  return text.slice(0, end)
}

/**
 * 超长截断并**留下省略号**。
 *
 * 不标记的截断读起来像一句说完的话：被引原文最长的 12733 字（引用了一整篇公众号文章），
 * 切完看着像"这就是全部"；助手把一条 300 字的聊天记录切到 160，模型会以为对方就说完了
 * 这半句。标记只花一个字符，换来的是"这里被切过"这个事实没有丢。
 */
export function clipWithMarker(text: string, limit: number): string {
  return text.length <= limit ? text : clipByCodePoint(text, limit) + '…'
}

/**
 * 清掉**孤立代理项**（半个 UTF-16 字符）。
 *
 * 这是防线，不是修复：`clipByCodePoint` 治的是"我们自己截断时切坏了"，
 * 而孤立代理项还可能从别处进来——文件里本来就存着坏字符、第三方 API 返回的数据、
 * 用户在聊天里粘贴的半个 emoji。**只要有一个进了 system prompt，助手就整体失效**，
 * 而错误信息（"请求体不是合法 JSON"）完全指不到真凶。
 *
 * 配对的代理项（正常 emoji）不受影响：正则用前后瞻判断，只删真正落单的。
 */
export function stripLoneSurrogates(text: string): string {
  return text.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
}

/**
 * 把一段描述切成句子（中英都认）。
 *
 * 切点：句号/问号/叹号/分号/冒号后面，或换行处；中英文句末标点都覆盖。
 * 句末标点保留在前一句里（`"Use when X."` 带着句号）——引号和括号留给调用方处理。
 *
 * 为什么需要切句：技能描述里**触发条件几乎总是写在某一句**
 * （"Use when the user asks…"），而描述开头讲的是"这是什么"。
 * 要保住触发条件，就得能指着那句话说话，而不是按字符位置盲切。
 */
export function splitSentences(text: string): string[] {
  const t = String(text || '')
  const out: string[] = []
  let buf = ''
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]
    buf += ch
    if ('.!?;:\n。！？；：'.includes(ch)) {
      // 句号后必须跟空白或到头，才是句末——否则 "3.5" 会被切成两半
      if (ch === '.') {
        const next = t[i + 1]
        if (next !== undefined && !/\s/.test(next)) continue
      }
      const s = buf.trim()
      if (s) out.push(s)
      buf = ''
    }
  }
  const tail = buf.trim()
  if (tail) out.push(tail)
  return out
}

/**
 * 触发条件的标志词（中英各一套）。
 *
 * - 英文：use when / use for / invoke when / use this skill / triggers /
 *   should be used / must be used / always activate / read this before /
 *   when the user
 * - 中文：适用于 / 当需要 / 当用户 / 使用时 / 触发
 *
 * 命中的是**关键词本身**，所以下面两个函数可以共用它：
 * `isTriggerSentence` 判断整句，`findTriggerAt` 给出它在文本里的位置。
 */
const TRIGGER_RE =
  /(use\s+when|use\s+for|invoke\s+when|use\s+this\s+skill|triggers?\b|should\s+be\s+used|must\s+be\s+used|always\s+activate|read\s+this\s+before|when\s+the\s+user|适用于|当需要|当用户|使用时|触发)/i

/**
 * 判断一句话里**有没有触发条件**。
 *
 * 触发条件是「模型在什么情况下该用这个技能」的那句话。技能描述是模型判断
 * 何时调用某技能的唯一依据（正文要按需 `read_skill` 才读得到），
 * 所以触发条件一旦被截掉，这个技能在目录里就等于**不存在**。
 */
export function isTriggerSentence(sentence: string): boolean {
  return TRIGGER_RE.test(String(sentence || ''))
}

/**
 * 找出触发条件关键词在文本里的位置（第一个命中）。
 *
 * **为什么不能只按"句子"处理**：触发句本身可能很长——
 * hindsight 那句 "Use when the user says … or something memory-related looks broken."
 * 有 200 字，而触发句往往又不在描述开头（前面还有一段"这是什么"）。
 * 只按句首截会把关键词一起截掉，所以这里返回**关键词的位置**，
 * 让压缩策略从关键词开始留（见 condenseForCatalogue）。
 */
export function findTriggerAt(text: string): { index: number; length: number } | null {
  const m = TRIGGER_RE.exec(String(text || ''))
  if (!m) return null
  return { index: m.index, length: m[0].length }
}

/**
 * 把截断后的文本退到**词边界**——宁可少留一个词，也不留半个词。
 *
 * 为什么需要：触发条件常带具体的词组（`"store/remember this in hindsight"`）。
 * 按字符数硬切会切在词中间（`"…in hindsigh"`），模型读到的是一个**不存在的表述**——
 * 比"描述短一点"更糟，因为短描述只是信息少，半个词是信息**错**。
 *
 * 退到最后一个「词边界字符」之前：空格、连字符、斜杠、逗号等。
 * 只退一次（退到最后一个边界），不退到句首——否则长句会全丢。
 */
function trimToWordBoundary(text: string): string {
  const t = String(text || '').replace(/[\s,.;:，。；：、]+$/, '')
  if (!t) return ''
  // **按码点看**，不按 UTF-16 码元——正则的 `[^…]` 会把代理对拆成两个码元，
  // 拆散后再做 replace 就可能只留下低代理项（半个 emoji）。
  // 用码点序列判断"末尾是不是半个词"。
  const cps = Array.from(t)
  const isBoundary = (ch: string) => /[\s\-/、，,;:：]/.test(ch)
  // 从后往前找最后一个边界字符
  for (let i = cps.length - 1; i >= 0; i--) {
    if (isBoundary(cps[i])) {
      const cut = cps.slice(0, i).join('').replace(/[\s,.;:，。；：、]+$/, '')
      return stripLoneSurrogates(cut)
    }
  }
  return stripLoneSurrogates(t)
}

/**
 * 把技能描述压成**目录行**用的短文本，尽量保住触发条件。
 *
 * **背景（2026-11-30 实测）**：本机 60 个技能里 36 个描述超过 80 字，
 * 而旧实现直接按 80 码元盲切——结果 **25 个技能的触发条件整段消失**
 * （hindsight-coding-agent 的 "Use when the user says…" 正好在第 89 字）。
 * 目录行是模型判断「何时该用哪个技能」的唯一依据，触发条件没了，
 * 这个技能就等于没装。
 *
 * 现在的策略：
 * 1. 描述本来就短 → 原样返回。
 * 2. 描述超长但**句子里带触发条件** → 保留「开头 gist」+「那句触发条件」，
 *    总长受 `budget` 控制。gist 让模型知道这技能**是什么**，
 *    触发句让它知道**什么时候用**——两样都在，目录行才有用。
 * 3. 描述超长且**找不到触发句** → 只能按字截（此时丢的是正文细节，
 *    不是"何时该用"，损失可接受）。
 *
 * 截断一律走 `clipByCodePoint`，绝不切出半个 emoji（见上方注释）。
 */
export function condenseForCatalogue(
  description: string,
  budget = 110,
): string {
  const desc = String(description || '').trim()
  if (!desc) return ''
  if (desc.length <= budget) return desc

  // 触发条件关键词在哪：从**关键词**开始留，而不是从句首。
  // 触发句本身可能很长（hindsight 那句有 200 字），从句首截会把关键词截掉。
  const hit = findTriggerAt(desc)
  if (!hit) {
    // 没有触发条件可保：只能按字截，但别切出半个字符
    return `${clipByCodePoint(desc, budget)}…`
  }

  // 触发部分：从关键词起，最多占 6 成预算
  const triggerRoom = Math.max(24, Math.floor(budget * 0.6))
  const triggerStart = hit.index
  // **先 slice 起点，再由 clip 控制长度**——顺序反了就会切出半个 emoji：
  // 先 `slice(start, start+room)` 的话，切点已经落在代理对中间，
  // 之后的 clip 看到的是一个"长度正常"的字符串，无从察觉（实测 pad=80 时发生）。
  // 关键词位置是 ASCII，不会切开代理对，所以起点安全。
  const triggerPart = trimToWordBoundary(
    clipByCodePoint(desc.slice(triggerStart), triggerRoom),
  )

  // 剩下给 gist：描述开头那部分（"这是什么"）
  const gistRoom = budget - triggerPart.length - 1
  if (gistRoom <= 8) {
    // 没有空间放 gist 了：只给触发条件（它才是关键）
    return triggerPart
  }
  // **先 clip 整个描述，再切片**——`slice(0, room)` 会把切点落在代理对中间
  // （emoji 在索引 80、gistRoom 跨过它时实测发生），之后的 clip 无从察觉：
  // 它拿到的已经是一个"被切坏"的字符串。
  const gist = trimToWordBoundary(clipByCodePoint(desc, gistRoom))

  // **gist 与 trigger 重叠时不要拼两份**（2026-11-30 实测）：
  // 触发条件写在描述开头时（这是**推荐写法**，hindsight 改成这样后），
  // gist 截到的正是 trigger 的前半段——拼起来同一句话出现两遍，
  // 白占预算还显得像故障。判据：trigger 起点落在 gist 之内就是重叠。
  if (triggerStart < gistRoom) {
    // 重叠：说明描述开头就是触发条件。此时「这是什么」在触发条件**之后**，
    // 取 trigger 之后的描述开头作为 gist（若还有内容）。
    // **起点按码点推进**：`triggerPart.length` 是 UTF-16 码元数，
    // 直接加到 desc 的索引上可能落在代理对中间。
    const afterCp = Array.from(desc)
    const offsetCp = Array.from(desc.slice(0, triggerStart)).length
      + Array.from(triggerPart).length
    const after = afterCp.slice(offsetCp).join('').trim()
    if (!after) return triggerPart
    const tailRoom = budget - triggerPart.length - 1
    if (tailRoom <= 8) return triggerPart
    const tail = clipByCodePoint(after, tailRoom).replace(/[\s,.;:，。；：、]+$/, '')
    return `${triggerPart}… ${tail}`
  }

  return `${gist}… ${triggerPart}`
}
