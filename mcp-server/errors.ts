/**
 * MCP 工具失败时回给客户端的文本。
 *
 * **旧行为是一句「工具执行失败，请检查输入、本地配置或运行状态」**：把
 * `contact 匹配到多个会话，请使用会话 ID` 这种**调用方自己就能改**的信息也吞了。
 * 模型只能拿同一个参数反复试，用户则以为是自己弄坏了什么。
 * 这与 skill 里那条「读取失败不要说成没有消息」是同一条原则，只是发生在协议层。
 *
 * **但错误文本不能原样透出**：它可能带绝对路径（`D:\bak\wx\...`）或从解密链路
 * 里漏出来的 64 位十六进制。所以先清、再截断，最后才拼成一句话。
 */
export function describeToolError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '')
  const cleaned = raw
    // Windows 绝对路径（含盘符）
    .replace(/[A-Za-z]:\\[^\s'"`）),;；]*/g, '<path>')
    // POSIX 绝对路径。前置断言排除 `output/exports/` 这类相对路径与 URL 里的斜杠
    .replace(/(?<![\w./:-])\/(?:[\w.-]+\/)+[\w.-]*/g, '<path>')
    // 32 位以上十六进制：md5、AES key、token
    .replace(/\b[0-9a-fA-F]{32,}\b/g, '<redacted>')
    .trim()

  const head = cleaned || '未知错误（没有错误信息）'
  const short = head.length > 300 ? `${head.slice(0, 300)}…` : head
  return `工具执行失败：${short}\n（参数问题按提示改；反复失败先调 wechat.capabilities 确认本机已初始化）`
}
