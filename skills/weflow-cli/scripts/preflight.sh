#!/usr/bin/env bash
# 能力探测：不硬编码任何能力清单，全部现场问 weflow-cli 自己。
#
# 用途：任何操作前先跑一次，确认 (1) 装没装 (2) 初始化了没 (3) 当前版本实际支持什么。
# 输出：一段 JSON 到 stdout。
# 退出码：0 = 可用；2 = 未初始化（可执行只读命令，但读不到数据）；1 = 环境有问题。
#
# 依赖：bash + weflow-cli 本身。不写死任何路径、不引入第三方依赖、不读写用户数据。
set -uo pipefail

json_escape() {
  printf '%s' "${1:-}" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/\r//g' | tr '\n' ' '
}

fail() {
  # fail <installed:bool> <message>
  printf '{"ok":false,"installed":%s,"initialized":false,"error":"%s"}\n' "$1" "$(json_escape "$2")"
  exit 1
}

# ---- 1. 装没装 ----
if ! command -v weflow-cli >/dev/null 2>&1; then
  fail false "未找到 weflow-cli。请运行: npm install -g weflow-cli"
fi

CLI_VERSION="$(weflow-cli --version 2>/dev/null | tr -d '\r\n')"
if [ -z "$CLI_VERSION" ]; then
  fail true "weflow-cli 已安装但无法执行（--version 无输出）。检查 PATH 与 Node 版本（需 22.13+）"
fi

# ---- 2. 初始化了没 ----
# check --json 是自述事实：initialized / 哪些库能读 / 微信版本 vs 已验证版本。
CHECK_JSON="$(weflow-cli check --json 2>/dev/null)"
if [ -z "$CHECK_JSON" ]; then
  fail true "weflow-cli check 无输出。Python 依赖可能没装：运行 weflow-cli setup"
fi

INITIALIZED=false
if printf '%s' "$CHECK_JSON" | grep -q '"initialized":[[:space:]]*true'; then
  INITIALIZED=true
fi

# ---- 3. 当前版本实际支持什么（唯一事实源）----
# capabilities --json 的 schema 是 weflow-capabilities/v1。它自述：
#   read.<能力>.cli  → 该能力对应的 CLI 命令
#   read.<能力>.mcp  → 对应的 MCP 工具名
#   safety           → 哪些需 confirm / 哪些写文件 / 哪些调云端模型
CAPS_JSON="$(weflow-cli capabilities --json 2>/dev/null)"
if [ -z "$CAPS_JSON" ]; then
  CAPS_JSON='{}'
fi

# 合成输出：能力清单来自工具自述，脚本里不写死任何一条命令。
printf '{"ok":true,"installed":true,"initialized":%s,"version":"%s","capabilities":%s,"check":%s}\n' \
  "$INITIALIZED" "$(json_escape "$CLI_VERSION")" "$CAPS_JSON" "$CHECK_JSON"

# 未初始化：给 2 让调用方知道「可执行只读命令但读不到数据」，区别于环境故障（1）。
if [ "$INITIALIZED" != "true" ]; then
  exit 2
fi
exit 0
