/**
 * 生成 `references/config.md`——配置键全表。
 *
 * **为什么它必须是生成的**：`CliConfig` 有 **60+ 个键**，而 skill 里只提过 3 个
 * （`deepseekApiKey` / `siliconflowApiKey` / `dashscopeApiKey`）。
 * agent 要改配置就得知道**键名**——不知道就只会瞎猜一个不存在的键。
 *
 * 键名、默认值、注释、加密标记**全部从源码解析**：
 * - 键名与默认值：`ConfigService` 里 `private config: CliConfig = { ... }` 那行
 * - 注释：`export interface CliConfig` 里每个键上方的注释
 * - 加密标记：`ENCRYPTED_KEYS` 集合
 *
 * 所以上游加一个键，这张表自动跟上——**手抄必然漂**。
 *
 * ```bash
 * npx tsx skills/weflow-cli/scripts/gen-config-keys.ts
 * ```
 */
import { readFileSync, writeFileSync } from 'fs'
import { resolve, dirname, join } from 'path'
import { fileURLToPath } from 'url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..', '..', '..')
const SRC = join(ROOT, 'src', 'services', 'configService.ts')
const src = readFileSync(SRC, 'utf8')

/** ---- 1. 键名 + 默认值（从那行默认值字面量里取）---- */
const defaults = new Map<string, string>()
{
  const m = /private config: CliConfig = \{([^\n]*)\}/.exec(src)
  if (!m) throw new Error('找不到 CliConfig 默认值那行')
  for (const kv of m[1].matchAll(/([a-zA-Z][a-zA-Z0-9]*):\s*(?:'([^']*)'|\[\])/g)) {
    defaults.set(kv[1], kv[2] !== undefined ? `'${kv[2]}'` : '[]')
  }
}

/** ---- 2. 注释（从接口定义里每个键上方的注释取）---- */
const notes = new Map<string, string>()
{
  // 注意：接口声明是 `interface CliConfig {`——**没有 export**。
  // 早先写成 'export interface CliConfig' 时 indexOf 返回 -1，
  // slice(-1, end) 切出的是错位内容，注释一个都没解析出来（静默失败）。
  const start = src.indexOf('interface CliConfig')
  const end = src.indexOf('export interface ListEntry')
  if (start < 0 || end <= start) throw new Error(`找不到 CliConfig 接口（start=${start} end=${end}）`)
  const iface = src.slice(start, end)
  let pending = ''
  let inBlock = false
  for (const raw of iface.split('\n')) {
    const t = raw.trim()
    if (inBlock) {
      if (t.includes('*/')) {
        pending += ' ' + t.replace(/\*\/\s*$/, '').replace(/^\*\s?/, '').trim()
        inBlock = false
      } else {
        pending += ' ' + t.replace(/^\*\s?/, '').trim()
      }
      continue
    }
    if (t.startsWith('/**')) {
      const body = t.replace(/^\/\*\*/, '').replace(/\*\/$/, '').trim()
      if (t.includes('*/')) {
        pending = body
      } else {
        pending = body
        inBlock = true
      }
      continue
    }
    if (t.startsWith('//')) {
      pending = t.replace(/^\/\/\s?/, '').trim()
      continue
    }
    const kv = /^([a-zA-Z][a-zA-Z0-9]*)\??\s*:/.exec(t)
    if (kv) {
      notes.set(kv[1], pending)
      pending = ''
      continue
    }
    if (t === '') continue
    pending = ''
  }
}

/** ---- 3. 加密键 ---- */
const encrypted = new Set<string>()
{
  const m = /const ENCRYPTED_KEYS[^=]*= new Set\(\[([\s\S]*?)\]\)/.exec(src)
  if (m) {
    for (const k of m[1].matchAll(/'([a-zA-Z][a-zA-Z0-9]*)'/g)) encrypted.add(k[1])
  }
}

/** ---- 4. 分组（手工归类；没归到的进「其他」，不会漏）---- */
const GROUPS: [string, string][] = [
  ['数据目录与密钥', '本机微信数据在哪、怎么解密'],
  ['AI 引擎与密钥', '摘要 / 起草 / 决策 / 语音 各用哪家模型'],
  ['语义检索', 'embedding 供应商与索引'],
  ['助手', '第二大脑的隐私、白名单、路由开关'],
  ['技能包', '技能目录与停用清单'],
  ['公众号日报', '日报的来源、主题与邮件'],
  ['知识库', 'Vault 与流水线'],
  ['访问控制', '黑白名单'],
  ['消息通道', '官方通道收发消息'],
  ['收藏与朋友圈', 'favorite.db / SNS 库'],
  ['其他', '未归类的键'],
]
const GROUP_OF: Record<string, string> = {
  dbPath: '数据目录与密钥', dbPath3x: '数据目录与密钥', decryptKey: '数据目录与密钥',
  decryptKey3x: '数据目录与密钥', dataVersion: '数据目录与密钥', ntDbPath: '数据目录与密钥',
  ntKey: '数据目录与密钥', ntSalt: '数据目录与密钥', dbKeyMap: '数据目录与密钥',
  contactDbPath: '数据目录与密钥', contactKey: '数据目录与密钥', contactSalt: '数据目录与密钥',
  wxid: '数据目录与密钥',
  aiEngine: 'AI 引擎与密钥', deepseekApiKey: 'AI 引擎与密钥', typesafeApiKey: 'AI 引擎与密钥',
  dashscopeApiKey: 'AI 引擎与密钥', siliconflowApiKey: 'AI 引擎与密钥',
  minimaxApiKey: 'AI 引擎与密钥', openrouterApiKey: 'AI 引擎与密钥',
  openrouterJudgeModel: 'AI 引擎与密钥', judgeProvider: 'AI 引擎与密钥',
  judgeLocalUrl: 'AI 引擎与密钥', judgeEndpoint: 'AI 引擎与密钥',
  localModel: 'AI 引擎与密钥', aiBaseUrl: 'AI 引擎与密钥', aiModel: 'AI 引擎与密钥',
  aiApiKey: 'AI 引擎与密钥', wereadApiKey: 'AI 引擎与密钥',
  visionVideoModel: 'AI 引擎与密钥', visionVideoPrompt: 'AI 引擎与密钥',
  embeddingProvider: '语义检索',
  assistantPrivacy: '助手', assistantWhitelist: '助手', assistantGroupWhitelist: '助手',
  assistantGroupRequireMention: '助手', assistantFastRoute: '助手', assistantLexiconRoute: '助手',
  assistantJevDoubleCheck: '助手', assistantPanelUser: '助手', quickReplyContacts: '助手',
  skillDirs: '技能包', skillDisabled: '技能包',
  dailySources: '公众号日报', dailySourceCategories: '公众号日报', dailyExcludeTopics: '公众号日报',
  dailyAiEnabled: '公众号日报', dailyKeepImages: '公众号日报',
  dailyMaxFailureRate: '公众号日报', dailyMailTo: '公众号日报',
  vaultRepo: '知识库',
  whitelist: '访问控制', blacklist: '访问控制',
  whitelistEntries: '访问控制', blacklistEntries: '访问控制',
  wechatOcToken: '消息通道', wechatOcAccountId: '消息通道', wechatOcBaseUrl: '消息通道',
  wechatOcSyncBuf: '消息通道', wechatOcContextTokens: '消息通道', wechatMediaDownload: '消息通道',
  snsDbPath: '收藏与朋友圈', snsKey: '收藏与朋友圈', snsSalt: '收藏与朋友圈',
  favDbPath: '收藏与朋友圈', favKey: '收藏与朋友圈', favPassphrase: '收藏与朋友圈',
  emoticonSeed: '收藏与朋友圈',
}

function esc(s: string): string {
  return String(s ?? '').replace(/\|/g, '\\|')
}

let out = `# 配置键全表（${defaults.size} 个）

> 键名、默认值、注释、加密标记**全部从 \`src/services/configService.ts\` 解析**——
> 上游加一个键，这张表自动跟上。手抄必然漂。
>
> **本文件由 \`scripts/gen-config-keys.ts\` 生成**，配置项变了就重跑：
>
> \`\`\`bash
> npx tsx skills/weflow-cli/scripts/gen-config-keys.ts
> \`\`\`

## 怎么改配置

\`\`\`bash
weflow-cli config show                     # 看当前状态（脱敏）
weflow-cli config set <键> <值> --dry-run  # 先预览
weflow-cli config set <键> <值> --yes      # 真改
weflow-cli config set-env <键> <环境变量> --yes   # **从环境变量取密钥**（推荐）
weflow-cli config clear --yes              # 清空全部（破坏性）
\`\`\`

> **密钥不要写在命令行**——会进 shell 历史。一律用 \`config set-env\`。

`

for (const [group, desc] of GROUPS) {
  const keys = [...defaults.keys()].filter(k => (GROUP_OF[k] ?? '其他') === group)
  if (!keys.length) continue
  out += `## ${group}（${keys.length}）\n\n${desc}\n\n`
  out += `| 键 | 默认值 | 加密 | 说明 |\n|---|---|---|---|\n`
  for (const k of keys) {
    // 多行注释拼起来会有多余空白，压一下；源码里本来就没注释的键显示 '—'
    const raw = (notes.get(k) || '').replace(/\s+/g, ' ').trim()
    const note = raw || '—'
    out += `| \`${k}\` | \`${defaults.get(k) ?? ''}\` | ${encrypted.has(k) ? '🔒 是' : '—'} | ${esc(note)} |\n`
  }
  out += '\n'
}

out += `---

## 三条最容易踩的

1. **换 embedding 供应商必须重建索引**。\`embeddingProvider\` 从 \`siliconflow\`
   换成 \`dashscope\` 后，旧的索引**不能用了**——要重跑 \`search-index --full\`。
2. **\`assistantPrivacy\` 改严了助手就不回话了**。\`strict\` 模式下只对白名单里的
   \`@im.wechat\` ID 应答。**注意源码自身不一致**：字段默认值是 \`'open'\`，
   而字段注释写的是"默认 strict"——以 \`config show\` 显示的**当前值**为准。
   改这个键之前先确认 \`assistantWhitelist\` 里有谁。
3. **\`skillDirs\` 决定助手能扫到哪些技能包**。默认
   \`~/.claude/skills,~/.weflow-cli/skills\`；加了新目录要**重启助手**才生效。

## 相关文件

| 文件 | 内容 |
|---|---|
| \`scripts/gen-config-keys.ts\` | 生成本文件的脚本 |
| \`src/services/configService.ts\` | 配置的权威定义（键、默认值、加密集合） |
| \`references/capabilities.md\` | 能力清单全解（七段） |
`

const target = resolve(HERE, '..', 'references', 'config.md')
writeFileSync(target, out, 'utf8')
console.log('已写入', target)
console.log('键数:', defaults.size, '注释命中:', [...defaults.keys()].filter(k => notes.get(k)).length,
  '加密键:', encrypted.size)
