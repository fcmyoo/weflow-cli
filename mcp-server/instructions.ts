/**
 * MCP 会话开场自述——`initialize` 的 `instructions` 字段。
 *
 * **为什么需要它**：工具表只能表达"能做什么"。`weflow-cli` 的真正契约在
 * `capabilities` 的 `workflows` 段和 skill 包里：哪条工作流要先预览、哪条
 * **不能由机器代做**、哪些工具会把用户数据送到云端。这些在 CLI + skill 那条路上
 * 由 `SKILL.md` 交代；MCP 客户端（Cursor、别的 agent）**没有 skill 就只剩手**，
 * 于是会做出"自己去跑 init""直接发消息""把读取失败说成没有消息"这类事。
 *
 * **这个文件必须自足**。不能只写"去读 skill"——skill 可能没装在该客户端的
 * `skillDirs` 里（`read_skill` 只认配置过的目录），那时它读不到。所以最要紧的
 * 五条边界直接写在这里，skill 只作为"更详细的配方"的入口。
 *
 * **长短有讲究**：这段文本每个会话都进上下文。写完控制在一屏内，
 * 只留"不写就会做错"的内容，其余指向 `wechat.capabilities`。
 */
export const MCP_INSTRUCTIONS = [
  '本机微信数据的**只读**接口（weflow-cli）。工具只是手：这里只有原子操作，',
  '顺序、边界和"这步不能机器代做"在能力契约里。',
  '',
  '**动手前先拿契约**：调 `wechat.capabilities`（默认返回 agent 相关段）。',
  '它给 31 条端到端工作流，每条写着 preview / execute / 要不要用户确认 /',
  '`machineExecutionAllowed`。任何写盘、联网、调模型的调用之前都先看它。',
  '更细的配方在 skill 包里：`wechat.list_skills` 找 `weflow-cli`，再 `wechat.read_skill` 读正文。',
  '',
  '**三件机器不能代做的事**（契约里 `machineExecutionAllowed: false`）：',
  '`init` 初始化、数据库口令捕获、前台收发消息（`listen` / `assistant run`）。',
  '遇到这三类，把命令原样告诉用户、让他自己在终端跑。不要尝试绕过，',
  '也不要改用别的方式"代他完成"。',
  '',
  '**四个工具会把用户数据送到云端模型**：`who_owes_reply`、`search_chats`、',
  '`search_semantic`、`draft_reply`。不传 `confirm: true` 只返回**预览**',
  '（会送什么、送给谁），什么都不会出境。要让用户看过预览再决定。',
  '会写文件的只有 `export_chat`，只写 `output/exports/` 下的新目录。',
  '',
  '**不在这张表里的事**：发消息、改待办、改配置、写助手记忆。没有对应工具，',
  '也不要用别的工具凑——凑出来的"发送"是不可撤销的。',
  '',
  '**结果如实转述**：工具返回 `ok: false` 或"取不到"时就照实说，不要把读取失败',
  '说成"没有内容"。图片和视频被微信清理过是常态。',
].join('\n')
