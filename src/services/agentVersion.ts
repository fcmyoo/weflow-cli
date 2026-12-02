/**
 * Agent 版本号（与 npm 包版本解耦）。
 *
 * npm 的 `1.22.0` 是整个 CLI 的发布版本，跟 GitHub Release 解耦、发版节奏慢；
 * Agent（ReAct 循环、记忆、判断层、红线、知识库检索）迭代频率远高于发版，
 * 所以用这个独立版本追踪 Agent 自身的行为变化。
 *
 * 规则（见 AGENTS.md Documentation Protocol）：
 * - 每次改 Agent 行为（提示词/守卫/工具/记忆/检索/配置默认值）就 bump 这里；
 * - minor：新增能力或行为语义变化；patch：修复/措辞/小调整；
 * - 同时在 docs/AGENT_ITERATIONS.md 顶端加一条带版本号的迭代记录；
 * - 提交信息里带 agent-vX.Y.Z。
 *
 * 单一真相源：`capabilities --json` 从这里读，用户与脚本都能查询当前安装的版本。
 */
export const AGENT_VERSION = {
  version: '1.3.0',
  released: '2026-12-02',
  note: 'fork 本地：新增 look_at_video——助手第一次能"看懂"聊天里的视频。图片由主模型直接看，视频不行：DeepSeek 的 API 不接受 video_url（实测 422），所以视频走两级结构：scripts/read_video.py 定位本机文件（视频 md5 在 packed_info_data 列而非消息正文，文件靠扫 msg/video/<月份>/ 定位而非只信 hardlink.db——本机 5568 个 mp4 而该表只有 486 行），交给独立视觉模型 Qwen/Qwen3-VL-30B-A3B-Instruct（实测唯一真正多帧时序理解的：8B 只取中间帧、32B 不支持 video_url、Omni 漏字幻觉），描述以文本回灌给主模型。>20MB 自动抽最多 12 帧（ffmpeg）。一轮一段、strict 模式下禁用；取不到是常态（微信会清理老视频，43487 条视频消息只剩 3444 条有文件）。skill 与文档同步补上视频入口。',} as const
