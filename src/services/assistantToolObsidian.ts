/**
 * Obsidian 三工具的实现（obsidian_search / obsidian_read / obsidian_graph）。
 *
 * 从 assistantTools 这个 god-file 分出来，理由与 text/wiki/skills 三簇相同：
 * 声明在 assistantToolDefs，注册（HANDLED_TOOL_NAMES.add）留在 executeTool，
 * 这里只放"拿到参数后怎么查库、怎么把结果说成人话"。
 *
 * 失败一律带可行动的下一步：最常见的是「Obsidian 没在运行」，模型若只看"调用失败"
 * 会如实说"查不到"，而真实原因是用户没开应用。
 */
import {
  getBacklinks,
  getOutgoingLinks,
  getUnresolvedLinks,
  readNote,
  searchVault,
} from './obsidianService.js'
import { boundedToolInteger } from './assistantTools.js'

function obsidianFailText(result: { error?: string; needsRunning?: boolean }): string {
  if (result.needsRunning) {
    return '(Obsidian 没有在运行，无法查询它的知识库 —— 需要用户先打开 Obsidian 应用)'
  }
  return `(Obsidian 查询失败: ${result.error || '未知原因'})`
}

export function obsidianSearchTool(args: Record<string, any>): string {
  const query = String(args.query || '').trim()
  if (!query) return '(缺少 query 参数)'
  const limit = boundedToolInteger(args.limit, 10, 30, 'limit')
  const vault = args.vault ? String(args.vault) : undefined
  const result = searchVault(query, { vault, limit })
  if (!result.success) return obsidianFailText(result)
  const hits = result.data ?? []
  if (!hits.length) {
    // 说清是**这个库**里没搜到，别让它读成"什么都没找到"
    return `(Obsidian 库里没有匹配「${query}」的笔记)`
  }
  return `在 Obsidian 库里找到 ${hits.length} 条匹配「${query}」:`
    + '\n' + hits.map(hit => `· ${hit.path}`).join('\n')
    + '\n\n（用 obsidian_read 读其中任意一篇的正文）'
}

export function obsidianReadTool(args: Record<string, any>): string {
  const path = String(args.path || '').trim()
  if (!path) return '(缺少 path 参数)'
  const vault = args.vault ? String(args.vault) : undefined
  const result = readNote(path, { vault })
  if (!result.success || !result.data) return obsidianFailText(result)
  return `${path}:\n${result.data.content}`
}

export function obsidianGraphTool(args: Record<string, any>): string {
  const path = String(args.path || '').trim()
  const vault = args.vault ? String(args.vault) : undefined
  if (path) {
    const outgoing = getOutgoingLinks(path, { vault })
    const backlinks = getBacklinks(path, { vault })
    if (!outgoing.success) return obsidianFailText(outgoing)
    if (!backlinks.success) return obsidianFailText(backlinks)
    const out = outgoing.data ?? []
    const back = backlinks.data ?? []
    const lines = [`${path} 的关系:`, `出链 ${out.length} 个:`]
    for (const link of out) lines.push(`· → ${link.path}`)
    lines.push(`反链 ${back.length} 个:`)
    for (const link of back) lines.push(`· ← ${link.path}`)
    return lines.join('\n')
  }
  const result = getUnresolvedLinks({ vault })
  if (!result.success) return obsidianFailText(result)
  const links = result.data ?? []
  if (!links.length) return '(Obsidian 库里没有未解析链接，所有 [[链接]] 都有对应页面)'
  // 断链最多给 40 条：再多是噪音，而这个回答是要进模型上下文的
  const shown = links.slice(0, 40)
  const lines = [`Obsidian 库里有 ${links.length} 个未解析链接（[[目标]] 存在但没有对应页面）:`]
  for (const link of shown) lines.push(`· ${link.link}（${link.count ?? 1} 处）`)
  if (links.length > shown.length) lines.push(`…还有 ${links.length - shown.length} 条`)
  return lines.join('\n')
}
