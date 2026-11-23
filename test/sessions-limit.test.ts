/**
 * `sessions` 命令的 `-n/--limit` 必须真的截断。
 *
 * **这个 bug 的现场**：`listSessionsDetailed` 收了 `limit` 参数却从不使用它，
 * NT 后端的 `getSessions()` 也没有 limit 参数（它要跨所有分片聚合才能排序）。
 * 结果是 `weflow-cli sessions -n 8` 返回**全部**会话——本机实测 1728 条。
 *
 * 为什么这个测试不能只测"长度对不对"：截断成 8 条不难，难的是**截的是哪 8 条**。
 * 如果实现改成从尾部切（`slice(-8)`），长度照样是 8，但拿到的是**最久没联系**的 8 个——
 * 而 `sessions` 的用途是看最近在跟谁聊天，方向反了这个功能就没意义了。
 * 所以这里断言**内容**：取出来的必须是列表最前面的那些，且必须保留原有顺序。
 *
 * 这里测的是纯函数 `limitSessionList`（截断逻辑本身），
 * 而它被 `listSessionsDetailed` 在**聚合之后**调用——这一点由 chatService 的注释与
 * 调用点保证。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { limitSessionList } from '../src/services/chatService.js'
import type { ChatSession } from '../src/types.js'

/** 造一个只有两个字段的会话；真实字段更多，但截断只关心顺序与身份 */
function sess(n: number): ChatSession {
  return { username: `u${n}`, type: 1 } as unknown as ChatSession
}

const LIST: ChatSession[] = Array.from({ length: 10 }, (_, i) => sess(i))

test('limitSessionList 截断到恰好 limit 条', () => {
  assert.equal(limitSessionList(LIST, 3).length, 3)
  assert.equal(limitSessionList(LIST, 1).length, 1)
})

test('limitSessionList 取的是列表最前面的那些（最近优先），不是末尾的', () => {
  // 反例防护：若实现误用 slice(-n)，这里会拿到 u7/u8/u9 而不是 u0/u1/u2
  const got = limitSessionList(LIST, 3).map(s => s.username)
  assert.deepEqual(got, ['u0', 'u1', 'u2'])
})

test('limitSessionList 保持原有顺序', () => {
  const got = limitSessionList(LIST, 4).map(s => s.username)
  assert.deepEqual(got, ['u0', 'u1', 'u2', 'u3'], '截断不该重排')
})

test('limitSessionList 的 limit 大于长度时原样返回', () => {
  assert.equal(limitSessionList(LIST, 100).length, 10)
})

test('limitSessionList 的 limit <= 0 表示不限制（"全量"）', () => {
  // 正对照：0 与负数都必须放行，否则 "-n 0 = 全量"这个约定会被这里悄悄截断
  assert.equal(limitSessionList(LIST, 0).length, 10)
  assert.equal(limitSessionList(LIST, -1).length, 10)
  assert.equal(limitSessionList(LIST, NaN).length, 10, 'NaN 也不能变成 slice(0,NaN)=[]')
})

test('limitSessionList 不修改传入的数组', () => {
  const before = LIST.length
  limitSessionList(LIST, 3)
  assert.equal(LIST.length, before)
})

test('limitSessionList 对空数组安全', () => {
  assert.deepEqual(limitSessionList([], 5), [])
})
