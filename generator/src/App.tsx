import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react'
import { Dropdown, type DropdownOption } from './components/Dropdown'
import {
  IconArrowRight,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconPlus,
  IconUndo,
} from './components/Icons'
import { Modal } from './components/Modal'
import { RuleEditorPanel } from './components/RuleEditorPanel'
import { RuleSetCard, formatInterval } from './components/RuleSetCard'
import {
  builtInCustomRules,
  builtInRuleSets,
  cloneGeneratorConfig,
  defaultGeneratorConfig,
  type CustomRule,
  type CustomRuleSets,
  type CustomRules,
  type GeneratorConfig,
  type RuleOptionKey,
  type RuleSetConfig,
} from './domain/config'
import { parseConfigFile, serializeConfigFile } from './domain/config-file'
import { minifyGeneratedScript } from './domain/minify'
import { parseGeneratedScript, renderScript } from './domain/script'
import { countSiteVisit } from './domain/visit-counter'
import {
  deletePreset,
  loadWorkspace,
  savePreset,
  saveWorkspace,
  type GeneratorWorkspace,
} from './domain/storage'
import {
  emptyWebDavForm,
  formFromConfig,
  hasWebDavErrors,
  hashScript,
  loadWebDavConfig,
  publishScriptToWebDav,
  saveWebDavConfig,
  validateWebDavForm,
  WebDavError,
  type WebDavField,
  type WebDavFieldErrors,
  type WebDavFormValues,
  type WebDavSavedConfig,
} from './domain/webdav'

type WorkbenchSection =
  | 'overview'
  | 'runtime'
  | 'sites'
  | 'regions'
  | 'rules'
  | 'ruleSets'
  | 'presets'
  | 'webdav'

interface SectionDefinition {
  id: WorkbenchSection
  label: string
  eyebrow: string
  crumb: string
  description: string
}

const sections: SectionDefinition[] = [
  {
    id: 'overview',
    label: '概览',
    eyebrow: 'OVERVIEW',
    crumb: 'OVERVIEW',
    description: '查看生成结果，继续调整配置，或把脚本发布给 Clash。',
  },
  {
    id: 'runtime',
    label: '运行方式',
    eyebrow: 'RUNTIME',
    crumb: 'RUNTIME',
    description: '控制脚本总开关、自动测速与 DNS 覆写。',
  },
  {
    id: 'sites',
    label: '站点分流',
    eyebrow: 'SITE ROUTING',
    crumb: 'SITES',
    description: '按服务开关生成对应的代理策略组，修改后即时更新脚本。',
  },
  {
    id: 'regions',
    label: '地区偏好',
    eyebrow: 'REGIONS',
    crumb: 'REGIONS',
    description: '决定哪些地区网站生成专用策略组，以及如何识别和筛选订阅节点。',
  },
  {
    id: 'rules',
    label: '规则',
    eyebrow: 'RULES',
    crumb: 'RULES',
    description: '按匹配条件、规则集与目标策略组合分流规则，修改后立即写入脚本。',
  },
  {
    id: 'ruleSets',
    label: '规则集',
    eyebrow: 'RULE SETS',
    crumb: 'RULE SETS',
    description: '维护可定时更新的外部匹配清单（rule-providers）。',
  },
  {
    id: 'presets',
    label: '本地预设',
    eyebrow: 'PRESETS',
    crumb: 'PRESETS',
    description: '保存当前配置为预设，之后可以一键加载或删除。',
  },
  {
    id: 'webdav',
    label: 'WebDAV 外链',
    eyebrow: 'PUBLISH',
    crumb: 'WEBDAV',
    description: '连接你自己的 WebDAV，把脚本发布成 Clash 可直接读取的固定地址。',
  },
]

const navGroups = [
  { title: '配置', ids: ['overview', 'runtime', 'sites', 'regions'] as WorkbenchSection[] },
  { title: '规则', ids: ['rules', 'ruleSets'] as WorkbenchSection[] },
  { title: '发布', ids: ['presets', 'webdav'] as WorkbenchSection[] },
]

interface SiteGroup {
  title: string
  items: { key: RuleOptionKey; label: string }[]
}

const siteGroups: SiteGroup[] = [
  {
    title: '基础服务',
    items: [
      { key: 'apple', label: 'Apple' },
      { key: 'microsoft', label: 'Microsoft' },
      { key: 'github', label: 'GitHub' },
      { key: 'google', label: 'Google' },
      { key: 'openai', label: 'OpenAI' },
      { key: 'spotify', label: 'Spotify' },
      { key: 'youtube', label: 'YouTube' },
    ],
  },
  {
    title: '流媒体',
    items: [
      { key: 'bahamut', label: '巴哈姆特' },
      { key: 'netflix', label: 'Netflix' },
      { key: 'tiktok', label: 'TikTok' },
      { key: 'disney', label: 'Disney+' },
      { key: 'pixiv', label: 'Pixiv' },
      { key: 'hbo', label: 'HBO' },
      { key: 'biliintl', label: '哔哩哔哩国际' },
      { key: 'tvb', label: 'TVB' },
      { key: 'hulu', label: 'Hulu' },
      { key: 'primevideo', label: 'Prime Video' },
    ],
  },
  {
    title: '通信与游戏',
    items: [
      { key: 'telegram', label: 'Telegram' },
      { key: 'line', label: 'LINE' },
      { key: 'whatsapp', label: 'WhatsApp' },
      { key: 'games', label: '游戏' },
    ],
  },
  {
    title: '网络维护',
    items: [
      { key: 'tracker', label: '分析与跟踪' },
      { key: 'ads', label: '广告拦截' },
    ],
  },
]

const regionWebsites: { key: RuleOptionKey; label: string; code: string }[] = [
  { key: 'japan', label: '日本网站', code: 'JP' },
  { key: 'hongkong', label: '香港网站', code: 'HK' },
  { key: 'unitedstates', label: '美国网站', code: 'US' },
  { key: 'russia', label: '俄罗斯网站', code: 'RU' },
]

const siteRuleOptionKeys = siteGroups.flatMap((group) => group.items.map((item) => item.key))
const regionRuleOptionKeys = regionWebsites.map((item) => item.key)

const optionLabels = Object.fromEntries(
  [
    ...siteGroups.flatMap((group) => group.items.map((item) => [item.key, item.label])),
    ...regionWebsites.map((item) => [item.key, item.label]),
  ] as [RuleOptionKey, string][],
) as Record<RuleOptionKey, string>

const siteOptionLabels = Object.fromEntries(
  siteGroups.flatMap((group) => group.items.map((item) => [item.key, item.label])) as [
    RuleOptionKey,
    string,
  ][],
) as Partial<Record<RuleOptionKey, string>>

const regionGroups = [
  {
    title: '亚太',
    items: ['HK香港', 'JP日本', 'KR韩国', 'SG新加坡', 'CN中国大陆', 'TW台湾省', 'MY马来西亚'],
  },
  {
    title: '欧洲',
    items: [
      'GB英国',
      'DE德国',
      'FR法国',
      'GR希腊',
      'LT立陶宛',
      'MK北马其顿',
      'NL荷兰',
      'PL波兰',
      'SE瑞典',
      'TK土耳其',
    ],
  },
  { title: '美洲与其他', items: ['US美国', 'CA加拿大', 'AR阿根廷'] },
]

const builtInRuleNames = new Set(Object.keys(builtInCustomRules))
const builtInRuleSetNames = new Set(Object.keys(builtInRuleSets))

const siteOptionDefaultStates = Object.fromEntries(
  siteRuleOptionKeys.map((key) => [key, defaultGeneratorConfig.ruleOptions[key]]),
) as Partial<Record<RuleOptionKey, boolean>>

const tagDotClass: Record<string, string> = {
  success: 'dot--success',
  accent: 'dot--accent',
  neutral: 'dot--muted',
  warning: 'dot--warning',
  gold: 'dot--focus',
  danger: 'dot--danger',
  info: 'dot--accent',
  dark: 'dot--focus',
}

type TagTone = 'success' | 'accent' | 'neutral' | 'warning' | 'gold' | 'danger' | 'info' | 'dark'

function Tag({ tone, children, dot = true }: { tone: TagTone; children: ReactNode; dot?: boolean }) {
  return (
    <span className={`tag tag--${tone}`}>
      {dot && <span className={`dot ${tagDotClass[tone]}`} aria-hidden="true" />}
      {children}
    </span>
  )
}

type ToastKind = 'success' | 'error' | 'warning' | 'info'

interface ToastMessage {
  id: number
  kind: ToastKind
  message: string
  actionLabel?: string
  onAction?: () => void
}

interface ConfirmState {
  title: string
  message: string
  detail?: string
  confirmLabel: string
  cancelLabel: string
  tone: 'danger' | 'primary'
  onConfirm: () => void
}

type WebDavStatusCode = 'unconfigured' | 'published' | 'pending' | 'error'

interface WebDavStatus {
  kind: WebDavStatusCode
  label: string
  title: string
  description: string
  tone: TagTone
  linkLabel: string
}

function cloneDefaultConfig(): GeneratorConfig {
  return cloneGeneratorConfig(defaultGeneratorConfig)
}

function createCustomRule(): CustomRule {
  return {
    target: 'DIRECT',
    domainSuffix: [],
    domainKeyword: [],
    domain: [],
    processName: [],
    ruleSets: [],
  }
}

function createRuleSet(): RuleSetConfig {
  return {
    behavior: 'classical',
    format: 'text',
    interval: 86400,
    url: 'https://example.com/rules.list',
    path: './ruleset/example.list',
  }
}

function activeRules(draft: GeneratorConfig): CustomRules {
  const removed = new Set(draft.removedBuiltInRules ?? [])
  return Object.fromEntries(
    Object.entries({ ...builtInCustomRules, ...(draft.customRules ?? {}) }).filter(
      ([name]) => !removed.has(name),
    ),
  )
}

function activeRuleSets(draft: GeneratorConfig): CustomRuleSets {
  const removed = new Set(draft.removedBuiltInRuleSets ?? [])
  return Object.fromEntries(
    Object.entries({ ...builtInRuleSets, ...(draft.customRuleSets ?? {}) }).filter(
      ([name]) => !removed.has(name),
    ),
  )
}

function removeRuleSetReferences(draft: GeneratorConfig, ruleSetName: string) {
  const customRules = { ...(draft.customRules ?? {}) }
  let affectedRuleCount = 0

  for (const [name, rule] of Object.entries({ ...builtInCustomRules, ...customRules })) {
    if (!rule.ruleSets.includes(ruleSetName)) continue
    customRules[name] = {
      ...rule,
      ruleSets: rule.ruleSets.filter((item) => item !== ruleSetName),
    }
    affectedRuleCount += 1
  }

  return { customRules, affectedRuleCount }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  return `${(bytes / 1024).toFixed(1)} KB`
}

function calculateReduction(originalBytes: number, compressedBytes: number): number {
  if (originalBytes <= 0) return 0
  return Math.max(0, ((originalBytes - compressedBytes) / originalBytes) * 100)
}

function downloadTextFile(source: string, filename: string, contentType: string) {
  const url = URL.createObjectURL(new Blob([source], { type: contentType }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function ruleNameError(name: string, existingNames: Set<string>): string {
  const normalized = name.trim()
  if (!normalized) return ''
  if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(normalized)) {
    return '规则名称必须以英文字母开头，只能包含英文字母、数字和连字符'
  }
  if (existingNames.has(normalized)) return '规则名称已存在，请更换名称'
  return ''
}

function ruleSetNameError(name: string, existingNames: Set<string>): string {
  const normalized = name.trim()
  if (!normalized) return ''
  if (!/^[A-Za-z][A-Za-z0-9-]*$/.test(normalized)) {
    return '规则集名称必须以英文字母开头，只能包含英文字母、数字和连字符'
  }
  if (existingNames.has(normalized)) return '规则集名称已存在，请更换名称'
  return ''
}

function formatPublishedAt(iso: string | null): string {
  if (!iso) return '刚刚'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '刚刚'
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getWebDavStatus(
  webdav: WebDavSavedConfig | null,
  currentHash: string,
  error: string | null,
): WebDavStatus {
  if (error) {
    return {
      kind: 'error',
      label: '连接失败',
      title: 'WebDAV 连接失败',
      description: '请检查设置并重试',
      tone: 'danger',
      linkLabel: '去修复 →',
    }
  }
  if (!webdav) {
    return {
      kind: 'unconfigured',
      label: '未配置',
      title: 'WebDAV 尚未连接',
      description: '连接后可生成固定的 Clash 读取地址',
      tone: 'neutral',
      linkLabel: '配置 →',
    }
  }
  if (webdav.lastPublishedHash === currentHash) {
    return {
      kind: 'published',
      label: '已发布',
      title: 'WebDAV 已发布',
      description: `同步于 ${formatPublishedAt(webdav.lastPublishedAt)}`,
      tone: 'success',
      linkLabel: '管理 →',
    }
  }
  return {
    kind: 'pending',
    label: '有未发布修改',
    title: '有未发布修改',
    description: '本地脚本已更新，WebDAV 仍是旧版本',
    tone: 'warning',
    linkLabel: '发布更新 →',
  }
}

function getInitials(value: string): string {
  const letters = value.replace(/[^A-Za-z0-9]/g, '')
  if (letters.length >= 2) return letters.slice(0, 2).toUpperCase()
  return value.slice(0, 1) || 'R'
}

function highlightCode(script: string): ReactNode[] {
  const lines = script.split('\n')
  const tokenPattern =
    /("(?:\\.|[^"\\])*")|(\/\/.*$|\/\*.*?\*\/)|(\b(?:true|false|null)\b)|(\b\d+(?:\.\d+)?\b)|(\b(?:const|let|var|function|return|if|else|for|of|new|import|export|class|async|await|try|catch)\b)/g

  return lines.map((line, lineIndex) => {
    const trimmed = line.trim()
    let nodes: ReactNode
    if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
      nodes = <span className="tok-comment">{line}</span>
    } else {
      const parts: ReactNode[] = []
      let lastIndex = 0
      let match: RegExpExecArray | null
      tokenPattern.lastIndex = 0
      while ((match = tokenPattern.exec(line)) !== null) {
        if (match.index > lastIndex) parts.push(line.slice(lastIndex, match.index))
        const tokenClass = match[1]
          ? 'tok-string'
          : match[2]
            ? 'tok-comment'
            : match[3]
              ? 'tok-boolean'
              : match[4]
                ? 'tok-number'
                : 'tok-keyword'
        parts.push(
          <span className={tokenClass} key={`${lineIndex}-${match.index}`}>
            {match[0]}
          </span>,
        )
        lastIndex = match.index + match[0].length
      }
      if (lastIndex < line.length) parts.push(line.slice(lastIndex))
      nodes = <>{parts}</>
    }
    return (
      <span className="code-line" key={lineIndex}>
        {nodes}
        {lineIndex < lines.length - 1 ? '\n' : ''}
      </span>
    )
  })
}

function BracketPreview() {
  return (
    <span className="monogram monogram--gold" aria-hidden="true">
      <span className="monogram-glyph">OL</span>
    </span>
  )
}

function App() {
  const [workspace, setWorkspace] = useState<GeneratorWorkspace>(() => loadWorkspace())
  const [activeSection, setActiveSection] = useState<WorkbenchSection>('overview')
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const [isFileMenuOpen, setIsFileMenuOpen] = useState(false)
  const [presetName, setPresetName] = useState('')
  const [selectedPresetId, setSelectedPresetId] = useState('')
  const [customRuleName, setCustomRuleName] = useState('')
  const [customRuleSetName, setCustomRuleSetName] = useState('')
  const [editingRule, setEditingRule] = useState<string | null>(null)
  const [regionsOpen, setRegionsOpen] = useState(true)
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const [confirmDialog, setConfirmDialog] = useState<ConfirmState | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [minifiedStats, setMinifiedStats] = useState<{ size: number; reduction: number } | null>(null)
  const [isMinifying, setIsMinifying] = useState(false)
  const [visitCount, setVisitCount] = useState<number | null>(null)

  const [webdav, setWebdav] = useState<WebDavSavedConfig | null>(() => loadWebDavConfig())
  const [webdavForm, setWebdavForm] = useState<WebDavFormValues>(() => {
    const config = loadWebDavConfig()
    return config ? formFromConfig(config) : { ...emptyWebDavForm }
  })
  const [webdavFieldErrors, setWebdavFieldErrors] = useState<WebDavFieldErrors>({})
  const [webdavError, setWebdavError] = useState<string | null>(null)
  const [webdavBusy, setWebdavBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [copiedReadUrl, setCopiedReadUrl] = useState(false)

  const workspaceRef = useRef(workspace)
  workspaceRef.current = workspace
  const toastSeqRef = useRef(0)
  const fileMenuRef = useRef<HTMLDivElement>(null)
  const webdavBusyRef = useRef(false)
  const copyTimerRef = useRef<number | null>(null)

  const script = useMemo(() => renderScript(workspace.draft), [workspace.draft])
  const scriptSize = useMemo(() => new Blob([script]).size, [script])
  const scriptHash = useMemo(() => hashScript(script), [script])

  const enabledRuleCount = useMemo(
    () => Object.values(workspace.draft.ruleOptions).filter(Boolean).length,
    [workspace.draft.ruleOptions],
  )
  const enabledSiteCount = useMemo(
    () => siteRuleOptionKeys.filter((key) => workspace.draft.ruleOptions[key]).length,
    [workspace.draft.ruleOptions],
  )
  const enabledRegionCount = useMemo(
    () => regionRuleOptionKeys.filter((key) => workspace.draft.ruleOptions[key]).length,
    [workspace.draft.ruleOptions],
  )
  const runtimeCount = [workspace.draft.enable, workspace.draft.enableUrltest, workspace.draft.enableDnsOverride].filter(Boolean).length
  const rules = useMemo(() => activeRules(workspace.draft), [workspace.draft])
  const ruleSets = useMemo(() => activeRuleSets(workspace.draft), [workspace.draft])
  const sourceRuleCount = Object.keys(rules).length
  const ruleSetCount = Object.keys(ruleSets).length
  const customRuleEntries = Object.entries(rules).filter(([name]) => !builtInRuleNames.has(name))
  const builtInRuleEntries = Object.entries(rules).filter(([name]) => builtInRuleNames.has(name))
  const disabledBuiltInRules = (workspace.draft.removedBuiltInRules ?? []).filter((name) =>
    builtInRuleNames.has(name),
  )
  const customRuleSetEntries = Object.entries(ruleSets).filter(([name]) => !builtInRuleSetNames.has(name))
  const builtInRuleSetEntries = Object.entries(ruleSets).filter(([name]) => builtInRuleSetNames.has(name))
  const disabledBuiltInRuleSets = (workspace.draft.removedBuiltInRuleSets ?? []).filter((name) =>
    builtInRuleSetNames.has(name),
  )

  const webdavStatus = getWebDavStatus(webdav, scriptHash, webdavError)
  const activeSectionDef = sections.find((section) => section.id === activeSection) ?? sections[0]

  const navBadges: Partial<Record<WorkbenchSection, string>> = {
    sites: String(enabledSiteCount),
    regions: String(enabledRegionCount),
    rules: String(sourceRuleCount),
    ruleSets: String(ruleSetCount),
  }

  function pushToast(kind: ToastKind, message: string, options: { actionLabel?: string; onAction?: () => void } = {}) {
    toastSeqRef.current += 1
    setToast({ id: toastSeqRef.current, kind, message, ...options })
  }

  function askConfirm(config: ConfirmState) {
    setConfirmDialog(config)
  }

  function applyDraft(draft: GeneratorConfig) {
    const current = workspaceRef.current
    const updatedWorkspace = { ...current, draft, recentScript: renderScript(draft) }
    try {
      saveWorkspace(updatedWorkspace)
    } catch (error) {
      pushToast(
        'error',
        `保存到本地浏览器失败：${error instanceof Error ? error.message : '存储空间可能不足'}`,
      )
    }
    workspaceRef.current = updatedWorkspace
    setWorkspace(updatedWorkspace)
    setMinifiedStats(null)
  }

  function handleSectionSelect(section: WorkbenchSection) {
    setActiveSection(section)
    setIsFileMenuOpen(false)
    if (
      typeof window !== 'undefined' &&
      (window.scrollY > 0 || document.documentElement.scrollTop > 0) &&
      typeof window.scrollTo === 'function'
    ) {
      window.scrollTo(0, 0)
    }
  }

  function updateRuleOption(key: RuleOptionKey, enabled: boolean) {
    const draft = workspaceRef.current.draft
    applyDraft({ ...draft, ruleOptions: { ...draft.ruleOptions, [key]: enabled } })
  }

  function toggleRuntime(key: 'enable' | 'enableUrltest' | 'enableDnsOverride', enabled: boolean) {
    const draft = workspaceRef.current.draft
    applyDraft({ ...draft, [key]: enabled })
  }

  function handleGroupBatch(group: SiteGroup, enabled: boolean) {
    const previousValues: Partial<Record<RuleOptionKey, boolean>> = {}
    group.items.forEach((item) => {
      previousValues[item.key] = workspaceRef.current.draft.ruleOptions[item.key]
    })
    const nextRuleOptions = { ...workspaceRef.current.draft.ruleOptions }
    group.items.forEach((item) => {
      nextRuleOptions[item.key] = enabled
    })
    applyDraft({ ...workspaceRef.current.draft, ruleOptions: nextRuleOptions })
    pushToast(
      'success',
      `已将「${group.title}」${group.items.length} 项全部${enabled ? '开启' : '关闭'}，脚本已重新生成`,
      {
        actionLabel: '撤销',
        onAction: () => {
          const currentDraft = workspaceRef.current.draft
          applyDraft({
            ...currentDraft,
            ruleOptions: { ...currentDraft.ruleOptions, ...previousValues },
          })
          pushToast('info', '已撤销刚才的分组操作')
        },
      },
    )
  }

  function restoreDefaultSiteOptions() {
    const draft = workspaceRef.current.draft
    applyDraft({
      ...draft,
      ruleOptions: { ...draft.ruleOptions, ...siteOptionDefaultStates } as GeneratorConfig['ruleOptions'],
    })
    pushToast('success', '已恢复默认站点开关')
  }

  function resetConfig() {
    applyDraft(cloneDefaultConfig())
    setEditingRule(null)
    pushToast('success', '已恢复默认配置')
  }

  function askReset() {
    askConfirm({
      title: '恢复默认配置？',
      message: '当前配置会被默认配置覆盖，本地预设和 WebDAV 凭据继续保留。',
      detail: '如果已连接 WebDAV，下次发布会把默认配置的脚本覆盖到同一个读取地址。',
      confirmLabel: '恢复默认',
      cancelLabel: '保留当前设置',
      tone: 'danger',
      onConfirm: resetConfig,
    })
  }

  async function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      applyDraft(parseGeneratedScript(await file.text()))
      pushToast('success', `已导入 ${file.name}`)
    } catch (importError) {
      pushToast('error', importError instanceof Error ? importError.message : '无法导入脚本')
    }
  }

  async function handleConfigImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      applyDraft(parseConfigFile(await file.text()))
      pushToast('success', `已导入配置 ${file.name}`)
    } catch (importError) {
      pushToast('error', importError instanceof Error ? importError.message : '无法导入配置')
    }
  }

  function handleConfigExport() {
    setIsFileMenuOpen(false)
    downloadTextFile(
      serializeConfigFile(workspaceRef.current.draft),
      'clash-override-config.json',
      'application/json',
    )
    pushToast('success', '配置已导出')
  }

  async function handleCopyScript() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('剪贴板不可用')
      await navigator.clipboard.writeText(script)
      pushToast('success', '脚本已复制')
    } catch {
      pushToast('error', '浏览器未授予剪贴板权限，请手动选择并复制')
    }
  }

  function handleDownloadScript() {
    downloadTextFile(script, 'global_script.js', 'text/javascript')
    pushToast('success', '脚本已下载')
  }

  async function handleDownloadMinified() {
    if (isMinifying) return
    setIsMinifying(true)
    try {
      const minified = await minifyGeneratedScript(script)
      const size = new Blob([minified]).size
      setMinifiedStats({ size, reduction: calculateReduction(scriptSize, size) })
      downloadTextFile(minified, 'global_script.min.js', 'text/javascript')
      pushToast('success', '压缩脚本已下载')
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : '无法压缩脚本')
    } finally {
      setIsMinifying(false)
    }
  }

  function updateCustomRule(name: string, changes: Partial<CustomRule>) {
    const currentRule = activeRules(workspaceRef.current.draft)[name]
    if (!currentRule) return
    const draft = workspaceRef.current.draft
    applyDraft({
      ...draft,
      customRules: {
        ...(draft.customRules ?? {}),
        [name]: { ...currentRule, ...changes },
      },
    })
  }

  function handleAddCustomRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalized = customRuleName.trim()
    const existing = new Set(Object.keys(activeRules(workspaceRef.current.draft)))
    builtInRuleNames.forEach((name) => existing.add(name))
    if (ruleNameError(normalized, existing) || !normalized) return
    const draft = workspaceRef.current.draft
    applyDraft({
      ...draft,
      customRules: {
        ...(draft.customRules ?? {}),
        [normalized]: createCustomRule(),
      },
    })
    setCustomRuleName('')
    setEditingRule(normalized)
    pushToast('success', `已添加规则 ${normalized}`)
  }

  function handleRuleDeleteRequest(name: string) {
    if (!builtInRuleNames.has(name)) {
      askConfirm({
        title: `删除规则 ${name}？`,
        message: `确定删除规则 ${name} 吗？此操作无法撤销。`,
        detail: `该规则包含的匹配条件与 ${rules[name]?.ruleSets.length ?? 0} 个规则集引用会一并移除。`,
        confirmLabel: '删除规则',
        cancelLabel: '保留规则',
        tone: 'danger',
        onConfirm: () => {
          const draft = workspaceRef.current.draft
          const customRules = { ...(draft.customRules ?? {}) }
          delete customRules[name]
          applyDraft({ ...draft, customRules })
          if (editingRule === name) setEditingRule(null)
          pushToast('success', `已删除规则 ${name}`)
        },
      })
      return
    }
    askConfirm({
      title: `禁用内置规则 ${name}？`,
      message: `禁用后，${name} 会从生成脚本的规则中移除，之后可以随时恢复。`,
      confirmLabel: '禁用内置规则',
      cancelLabel: '保持启用',
      tone: 'danger',
      onConfirm: () => {
        const draft = workspaceRef.current.draft
        const removedBuiltInRules = draft.removedBuiltInRules ?? []
        applyDraft({ ...draft, removedBuiltInRules: [...removedBuiltInRules, name] })
        if (editingRule === name) setEditingRule(null)
        pushToast('success', `已禁用内置规则 ${name}`)
      },
    })
  }

  function handleRestoreBuiltInRule(name: string) {
    const draft = workspaceRef.current.draft
    applyDraft({
      ...draft,
      removedBuiltInRules: (draft.removedBuiltInRules ?? []).filter((item) => item !== name),
    })
    pushToast('success', `已恢复内置规则 ${name}`)
  }

  function updateRuleSet(name: string, changes: Partial<RuleSetConfig>) {
    const currentRuleSet = activeRuleSets(workspaceRef.current.draft)[name]
    if (!currentRuleSet) return
    const draft = workspaceRef.current.draft
    applyDraft({
      ...draft,
      customRuleSets: {
        ...(draft.customRuleSets ?? {}),
        [name]: { ...currentRuleSet, ...changes },
      },
    })
  }

  function handleAddRuleSet(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalized = customRuleSetName.trim()
    const existing = new Set(Object.keys(activeRuleSets(workspaceRef.current.draft)))
    builtInRuleSetNames.forEach((name) => existing.add(name))
    if (ruleSetNameError(normalized, existing) || !normalized) return
    const draft = workspaceRef.current.draft
    applyDraft({
      ...draft,
      customRuleSets: {
        ...(draft.customRuleSets ?? {}),
        [normalized]: createRuleSet(),
      },
    })
    setCustomRuleSetName('')
    pushToast('success', `已添加规则集 ${normalized}`)
  }

  function handleRuleSetDeleteRequest(name: string) {
    const draft = workspaceRef.current.draft
    const { customRules, affectedRuleCount } = removeRuleSetReferences(draft, name)
    const builtIn = builtInRuleSetNames.has(name)
    const impactMessage = affectedRuleCount > 0 ? `，并从 ${affectedRuleCount} 条规则中移除引用` : ''
    const detail =
      affectedRuleCount > 0
        ? `受影响的规则：${Object.entries(activeRules(draft))
            .filter(([, rule]) => rule.ruleSets.includes(name))
            .map(([ruleName]) => ruleName)
            .join('、')}。将从 ${affectedRuleCount} 条规则中移除对 ${name} 的引用。`
        : `当前没有规则引用 ${name}。`
    askConfirm({
      title: builtIn ? `禁用内置规则集 ${name}？` : `删除规则集 ${name}？`,
      message: builtIn
        ? `禁用后，生成脚本不会包含 ${name} 的 rule-provider${impactMessage}。`
        : `确定删除规则集 ${name} 吗？此操作无法撤销。`,
      detail,
      confirmLabel: builtIn ? '禁用内置规则集' : '删除规则集',
      cancelLabel: '取消',
      tone: 'danger',
      onConfirm: () => {
        const currentDraft = workspaceRef.current.draft
        if (builtIn) {
          const removedBuiltInRuleSets = currentDraft.removedBuiltInRuleSets ?? []
          applyDraft({
            ...currentDraft,
            customRules,
            removedBuiltInRuleSets: [...removedBuiltInRuleSets, name],
          })
          pushToast('success', `已禁用内置规则集 ${name}${impactMessage}`)
          return
        }
        const customRuleSets = { ...(currentDraft.customRuleSets ?? {}) }
        delete customRuleSets[name]
        applyDraft({ ...currentDraft, customRules, customRuleSets })
        pushToast('success', `已删除规则集 ${name}${impactMessage}`)
      },
    })
  }

  function handleRestoreBuiltInRuleSet(name: string) {
    const draft = workspaceRef.current.draft
    applyDraft({
      ...draft,
      removedBuiltInRuleSets: (draft.removedBuiltInRuleSets ?? []).filter((item) => item !== name),
    })
    pushToast('success', `已恢复内置规则集 ${name}`)
  }

  function performSavePreset(overwriteExisting: boolean) {
    const name = presetName.trim()
    if (!name) return
    if (name.length > 24) {
      pushToast('error', '预设名称最多 24 个字符')
      return
    }
    try {
      const updatedWorkspace = savePreset(name, workspaceRef.current.draft)
      workspaceRef.current = updatedWorkspace
      setWorkspace(updatedWorkspace)
      const saved = updatedWorkspace.presets.find((preset) => preset.name === name)
      if (saved) setSelectedPresetId(saved.id)
      setPresetName('')
      pushToast('success', overwriteExisting ? `已覆盖预设「${name}」` : '预设已保存')
    } catch (presetError) {
      pushToast(
        'error',
        presetError instanceof Error ? presetError.message : '无法保存预设',
      )
    }
  }

  function handleSavePreset() {
    const name = presetName.trim()
    if (!name) {
      pushToast('error', '请填写预设名称')
      return
    }
    if (name.length > 24) {
      pushToast('error', '预设名称最多 24 个字符')
      return
    }
    const existing = workspaceRef.current.presets.find((preset) => preset.name === name)
    if (existing) {
      askConfirm({
        title: `已存在同名预设「${name}」`,
        message: `要用当前配置覆盖预设「${name}」吗？覆盖后旧快照无法恢复。`,
        detail: '当前配置快照会替换已有的同名预设，其他预设不受影响。',
        confirmLabel: '用当前配置覆盖',
        cancelLabel: '保留已有预设',
        tone: 'danger',
        onConfirm: () => performSavePreset(true),
      })
      return
    }
    performSavePreset(false)
  }

  function handleLoadPreset() {
    const preset = workspaceRef.current.presets.find((item) => item.id === selectedPresetId)
    if (!preset) return
    applyDraft(cloneGeneratorConfig(preset.config))
    setEditingRule(null)
    pushToast('success', `已加载 ${preset.name}，脚本已重新生成`)
  }

  function handleDeletePresetRequest() {
    const preset = workspaceRef.current.presets.find((item) => item.id === selectedPresetId)
    if (!preset) return
    askConfirm({
      title: `删除预设「${preset.name}」？`,
      message: `确定删除预设「${preset.name}」吗？此操作无法撤销。`,
      detail: '只移除这一份配置快照，当前配置、其他预设与 WebDAV 设置保持不变。',
      confirmLabel: '删除预设',
      cancelLabel: '取消，保留预设',
      tone: 'danger',
      onConfirm: () => {
        try {
          const updatedWorkspace = deletePreset(preset.id)
          workspaceRef.current = updatedWorkspace
          setWorkspace(updatedWorkspace)
          setSelectedPresetId('')
          pushToast('success', '预设已删除')
        } catch (presetError) {
          pushToast('error', presetError instanceof Error ? presetError.message : '无法删除预设')
        }
      },
    })
  }

  function updateWebdavForm(patch: Partial<WebDavFormValues>) {
    setWebdavForm((current) => ({ ...current, ...patch }))
    setWebdavError(null)
    setWebdavFieldErrors((current) => {
      const next = { ...current }
      Object.keys(patch).forEach((key) => {
        delete next[key as WebDavField]
      })
      return next
    })
  }

  function setAutoPublish(enabled: boolean) {
    if (!webdav) {
      updateWebdavForm({ autoPublish: enabled })
      return
    }
    const updated = { ...webdav, autoPublish: enabled }
    try {
      saveWebDavConfig(updated)
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : '无法保存 WebDAV 设置')
      return
    }
    setWebdav(updated)
    setWebdavForm((current) => ({ ...current, autoPublish: enabled }))
  }

  async function performPublish(values: WebDavFormValues, manual: boolean) {
    if (webdavBusyRef.current) return false
    const validation = validateWebDavForm(values)
    setWebdavFieldErrors(validation)
    if (hasWebDavErrors(validation)) {
      setWebdavError('请先修正 WebDAV 配置表单中的错误')
      if (manual) pushToast('error', '请先修正 WebDAV 配置表单中的错误')
      return false
    }

    webdavBusyRef.current = true
    setWebdavBusy(true)
    setWebdavError(null)
    try {
      const published = await publishScriptToWebDav(values, script)
      const saved: WebDavSavedConfig = {
        ...values,
        uploadUrl: values.uploadUrl.trim(),
        username: values.username.trim(),
        readUrl: values.readUrl.trim(),
        lastPublishedHash: published.lastPublishedHash,
        lastPublishedAt: published.lastPublishedAt,
      }
      try {
        saveWebDavConfig(saved)
      } catch (storageError) {
        pushToast('error', storageError instanceof Error ? storageError.message : '无法保存 WebDAV 设置')
      }
      setWebdav(saved)
      setWebdavForm({ ...formFromConfig(saved) })
      pushToast(
        'success',
        manual ? '连接成功，脚本已发布到你的 WebDAV' : '自动发布完成，WebDAV 上的脚本已更新',
      )
      return true
    } catch (error) {
      if (error instanceof WebDavError) {
        setWebdavError(error.message)
        if (error.field && error.code !== 'network' && error.code !== 'timeout') {
          setWebdavFieldErrors((current) => ({ ...current, [error.field as WebDavField]: error.message }))
        }
      } else {
        setWebdavError('发布失败，请稍后重试')
      }
      pushToast('error', error instanceof Error ? error.message : '发布失败，请稍后重试')
      return false
    } finally {
      webdavBusyRef.current = false
      setWebdavBusy(false)
    }
  }

  function handleWebdavFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void performPublish(webdavForm, true)
  }

  async function handleDockPublish() {
    if (webdavBusyRef.current) return
    if (activeSection === 'webdav') {
      await performPublish(webdavForm, true)
      return
    }
    if (!webdav) {
      setActiveSection('webdav')
      pushToast('info', '请先连接 WebDAV，再发布脚本')
      return
    }
    await performPublish(formFromConfig(webdav), true)
  }

  function handleDisconnectRequest() {
    askConfirm({
      title: '断开 WebDAV 连接？',
      message: '会删除当前浏览器中的 WebDAV 凭据和外链记录，并关闭自动发布。',
      detail: '已经上传到 WebDAV 上的脚本文件和公开读取地址保持不动，Clash 仍可继续读取旧版本。',
      confirmLabel: '断开并删除凭据',
      cancelLabel: '取消',
      tone: 'danger',
      onConfirm: () => {
        try {
          saveWebDavConfig(null)
        } catch {
          // Ignore storage failures while clearing; UI state is reset below.
        }
        setWebdav(null)
        setWebdavForm({ ...emptyWebDavForm })
        setWebdavFieldErrors({})
        setWebdavError(null)
        pushToast('success', '已断开 WebDAV 连接并删除本地凭据')
      },
    })
  }

  async function handleCopyReadUrl() {
    if (!webdav) return
    try {
      if (!navigator.clipboard?.writeText) throw new Error('剪贴板不可用')
      await navigator.clipboard.writeText(webdav.readUrl)
      setCopiedReadUrl(true)
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
      copyTimerRef.current = window.setTimeout(() => setCopiedReadUrl(false), 2000)
      pushToast('success', '已复制 Clash 读取地址')
    } catch {
      pushToast('error', '浏览器未授予剪贴板权限，请手动复制读取地址')
    }
  }

  // Automatically publish once the saved connection is enabled and the script drifts.
  useEffect(() => {
    if (!webdav || !webdav.autoPublish) return undefined
    if (webdav.lastPublishedHash === scriptHash) return undefined
    const timer = window.setTimeout(() => {
      if (!webdavBusyRef.current) void performPublish(formFromConfig(webdav), false)
    }, 900)
    return () => window.clearTimeout(timer)
    // The effect intentionally keys off the persisted publish hash and script hash only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webdav?.autoPublish, webdav?.lastPublishedHash, scriptHash])

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const minified = await minifyGeneratedScript(script)
          if (cancelled) return
          const size = new Blob([minified]).size
          setMinifiedStats({
            size,
            reduction: calculateReduction(scriptSize, size),
          })
        } catch {
          if (!cancelled) setMinifiedStats(null)
        }
      })()
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [script, scriptSize])

  useEffect(() => {
    if (!toast || toast.kind === 'error') return undefined
    const timer = window.setTimeout(
      () => setToast((current) => (current?.id === toast.id ? null : current)),
      toast.actionLabel ? 8000 : 5000,
    )
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    if (!isFileMenuOpen) return undefined
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      if (!fileMenuRef.current?.contains(event.target as Node)) setIsFileMenuOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFileMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('touchstart', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('touchstart', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [isFileMenuOpen])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    countSiteVisit()
      .then((count) => {
        if (!cancelled) setVisitCount(count)
      })
      .catch(() => {
        // The visit counter is optional; a blocked third-party request must not
        // interfere with the workbench.
      })
    return () => {
      cancelled = true
    }
  }, [])

  const presetNameTrimmed = presetName.trim()
  const presetNameLength = presetName.length
  const canSavePreset = presetNameTrimmed.length > 0 && presetNameLength <= 24
  const existingRuleNames = new Set([...builtInRuleNames, ...Object.keys(rules)])
  const newRuleValidation = ruleNameError(customRuleName, existingRuleNames)
  const canAddRule = customRuleName.trim().length > 0 && !newRuleValidation
  const existingRuleSetNames = new Set([...builtInRuleSetNames, ...Object.keys(ruleSets)])
  const newRuleSetValidation = ruleSetNameError(customRuleSetName, existingRuleSetNames)
  const canAddRuleSet = customRuleSetName.trim().length > 0 && !newRuleSetValidation
  const selectedPreset =
    workspace.presets.find((preset) => preset.id === selectedPresetId) ?? null
  const editingRuleData = editingRule ? rules[editingRule] : undefined
  const editingRuleIsBuiltIn = editingRule ? builtInRuleNames.has(editingRule) : false
  const presetOptions: DropdownOption[] = workspace.presets.map((preset) => {
    const presetRules = activeRules(preset.config)
    const enabledSitesInPreset = siteRuleOptionKeys.filter(
      (key) => preset.config.ruleOptions[key],
    ).length
    return {
      value: preset.id,
      label: preset.name,
      description: `启用分流 ${enabledSitesInPreset + regionRuleOptionKeys.filter((key) => preset.config.ruleOptions[key]).length} 项 · 规则 ${Object.keys(presetRules).length} 条`,
    }
  })

  const webdavCtaLabel = webdavBusy
    ? '正在发布…'
    : activeSection === 'webdav'
      ? webdavStatus.kind === 'pending'
        ? '发布更新'
        : webdavStatus.kind === 'error'
          ? '重试发布'
          : '测试并发布'
      : webdavStatus.kind === 'pending'
        ? '发布更新'
        : '发布到 WebDAV'

  const pageTag = (() => {
    switch (activeSection) {
      case 'overview':
        return visitCount === null ? null : (
          <span
            className="tag tag--neutral visit-counter"
            data-testid="visit-count"
            title="累计访问人次来自 Abacus，同一浏览器会话只计一次；不会读取配置、预设或凭据。"
          >
            <span className="dot dot--accent" aria-hidden="true" />
            累计访问 <strong>{visitCount.toLocaleString('zh-CN')}</strong> 人次
          </span>
        )
      case 'sites':
        return <Tag tone="accent">{enabledSiteCount} / {siteRuleOptionKeys.length} 已启用</Tag>
      case 'regions':
        return <Tag tone="accent">{enabledRegionCount} / 4 地区分组已启用</Tag>
      case 'rules':
        return <Tag tone="accent">{sourceRuleCount} 条规则</Tag>
      case 'ruleSets':
        return <Tag tone="accent">{ruleSetCount} 个已启用</Tag>
      case 'presets':
        return <Tag tone={workspace.presets.length > 0 ? 'accent' : 'neutral'} dot={workspace.presets.length > 0}>{workspace.presets.length} 个预设</Tag>
      case 'webdav':
        return webdavStatus.kind === 'unconfigured' ? (
          <Tag tone="gold">推荐 OpenList</Tag>
        ) : (
          <Tag tone={webdavStatus.tone}>{webdavStatus.label}</Tag>
        )
      default:
        return null
    }
  })()

  function renderOverview() {
    const siteSummaryLine =
      enabledSiteCount === 0
        ? '当前没有启用任何站点，全部流量会走兜底规则。'
        : `已启用 ${enabledSiteCount} / ${siteRuleOptionKeys.length} 个站点；地区网站 ${enabledRegionCount} / 4。`
    return (
      <div className="page-stack">
        <section className="card build-card" aria-labelledby="build-title">
          <div className="build-head">
            <div className="stack gap-4">
              <p className="eyebrow eyebrow--gold">
                <span className="dot dot--focus" aria-hidden="true" />
                LIVE BUILD
              </p>
              <h2 id="build-title" className="card-title-lg">
                你的脚本已就绪
              </h2>
              <p className="muted">修改任意选项后即时更新，并保存在当前浏览器。</p>
            </div>
            <div className="build-size">
              <strong>{formatBytes(scriptSize)}</strong>
              <span>普通版脚本</span>
            </div>
          </div>
          <div className="metrics-strip">
            <div className="metric">
              <span>启用分流</span>
              <strong>{enabledRuleCount}</strong>
            </div>
            <span className="metric-divider" aria-hidden="true" />
            <div className="metric">
              <span>规则总数</span>
              <strong>{sourceRuleCount}</strong>
            </div>
            <span className="metric-divider" aria-hidden="true" />
            <div className="metric">
              <span>运行开关</span>
              <strong>{runtimeCount} / 3</strong>
            </div>
            <span className="metric-divider" aria-hidden="true" />
            <div className="metric">
              <span>压缩预估</span>
              <strong>{minifiedStats ? formatBytes(minifiedStats.size) : '—'}</strong>
            </div>
          </div>
          <div className="build-foot">
            <div className="row gap-12 wrap align-center">
              <button
                type="button"
                className="btn btn--secondary"
                aria-label="展开脚本终端"
                onClick={() => setIsPreviewOpen(true)}
              >
                打开脚本预览
              </button>
              <button type="button" className="link-btn" onClick={() => handleSectionSelect('sites')}>
                继续调整配置 →
              </button>
            </div>
            <span className="muted small">已自动保存</span>
          </div>
        </section>

        <section className="card dav-card" aria-labelledby="publish-title">
          <div className="card-head-row align-start">
            <div>
              <p className="eyebrow eyebrow--gold">
                <span className="dot dot--focus" aria-hidden="true" />
                PUBLISH
              </p>
              <h2 id="publish-title" className="card-title">
                把脚本发布到你自己的 WebDAV
              </h2>
            </div>
            <Tag tone={webdavStatus.tone}>{webdavStatus.label}</Tag>
          </div>
          <p className="muted">Clash 只需要一个免登录读取地址，之后更新也会覆盖同一个文件。</p>
          <div className="recommend-strip">
            <BracketPreview />
            <div className="stack gap-2 grow">
              <div className="row gap-8 wrap align-center">
                <strong className="display-heading recommend-name">OpenList</strong>
                <Tag tone="gold" dot={false}>
                  推荐
                </Tag>
              </div>
              <p className="muted small">
                开源文件列表程序，已有部署的用户可直接用它的 WebDAV 与公开直链。
              </p>
            </div>
            <button type="button" className="link-btn nowrap" onClick={() => setGuideOpen(true)}>
              接入指南 ↗
            </button>
          </div>
          <div className="privacy-strip">
            <span className="dot dot--accent" aria-hidden="true" />
            <strong>仅保存在此浏览器</strong>
            <span>
              配置、预设与凭据不会上传到我们的服务器；只有点击“发布”时，脚本才会写入你的 WebDAV。访问计数使用 Abacus，仅统计页面访问人次。
            </span>
          </div>
          <div className="row gap-12 wrap align-center">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => handleSectionSelect('webdav')}
            >
              配置 WebDAV
            </button>
            <span className="muted small">推荐给已有 OpenList 的用户</span>
          </div>
        </section>

        <div className="overview-bottom-grid">
          <section className="card mini-card" aria-labelledby="quick-runtime-title">
            <div className="card-head-row">
              <h2 id="quick-runtime-title" className="card-title-sm">
                运行方式
              </h2>
              <button type="button" className="link-btn" onClick={() => handleSectionSelect('runtime')}>
                调整 →
              </button>
            </div>
            <div className="compact-switch-list">
              {(
                [
                  ['enable', '启用覆写', workspace.draft.enable],
                  ['enableUrltest', '自动测速', workspace.draft.enableUrltest],
                  ['enableDnsOverride', 'DNS 覆写', workspace.draft.enableDnsOverride],
                ] as const
              ).map(([key, label, checked]) => (
                <label className="compact-switch-row" key={key}>
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    className="toggle-input"
                    aria-label={label}
                    checked={checked}
                    onChange={(event) => toggleRuntime(key, event.target.checked)}
                  />
                  <span className="switch" aria-hidden="true" />
                </label>
              ))}
            </div>
            <p className="muted small">修改后立即重新生成脚本。</p>
          </section>

          <section className="card mini-card" aria-labelledby="quick-sites-title">
            <div className="card-head-row">
              <h2 id="quick-sites-title" className="card-title-sm">
                站点与地区
              </h2>
              <button type="button" className="link-btn" onClick={() => handleSectionSelect('sites')}>
                管理 →
              </button>
            </div>
            <div className="site-progress-row">
              <strong className="display-number">{enabledSiteCount}</strong>
              <span className="muted">/ {siteRuleOptionKeys.length} 个站点已启用</span>
            </div>
            <div className="progress-bar" aria-hidden="true">
              <span
                style={{
                  width: `${siteRuleOptionKeys.length ? (enabledSiteCount / siteRuleOptionKeys.length) * 100 : 0}%`,
                }}
              />
            </div>
            <div className="row gap-8 wrap">
              <Tag tone="accent" dot={false}>
                地区网站 {enabledRegionCount} / 4
              </Tag>
              <Tag tone="neutral" dot={false}>
                规则集 {ruleSetCount} 个
              </Tag>
            </div>
            <p className="muted small">{siteSummaryLine}</p>
          </section>
        </div>
      </div>
    )
  }

  function renderRuntime() {
    const runtimeRows = [
      {
        key: 'enable' as const,
        label: '启用覆写',
        description:
          '总开关。启用后脚本才会覆盖 Clash 配置；关闭时其余开关保留但不生效。',
        flag: 'enable',
      },
      {
        key: 'enableUrltest' as const,
        label: '自动测速',
        description: '在代理组里加入自动测速（url-test），按延迟自动选择更快的节点。',
        flag: 'enableUrltest',
      },
      {
        key: 'enableDnsOverride' as const,
        label: 'DNS 覆写',
        description: '同时写入 DNS 配置，让域名解析按你的规则进行，而不是系统默认。',
        flag: 'enableDnsOverride',
      },
    ]
    return (
      <div className="page-stack">
        <section className="card context-card">
          <div className="stack gap-4">
            <p className="eyebrow eyebrow--gold">
              <span className="dot dot--focus" aria-hidden="true" />
              INSTANT REBUILD
            </p>
            <h2 className="card-title">改一个开关，脚本立即重写。</h2>
            <p className="muted">三枚开关决定脚本的顶层行为；每次切换都会即时重新生成，并保存到当前浏览器。</p>
          </div>
          <div className="row gap-8 wrap">
            {runtimeRows.map((row) => (
              <Tag key={row.key} tone={workspace.draft[row.key] ? 'success' : 'neutral'}>
                {row.label} {workspace.draft[row.key] ? '开' : '关'}
              </Tag>
            ))}
          </div>
        </section>

        <div className="runtime-grid">
          <section className="card runtime-card" aria-labelledby="runtime-title">
            <div className="card-head-row align-start">
              <div className="stack gap-4">
                <p className="eyebrow eyebrow--gold">RUNTIME MODES</p>
                <h2 id="runtime-title" className="card-title-lg">
                  运行方式
                </h2>
                <p className="muted">三枚开关各自对应脚本里的一个布尔值。切换即生成，无需保存按钮。</p>
              </div>
              <Tag tone="accent">{runtimeCount} / 3 已启用</Tag>
            </div>
            <div className="runtime-list">
              {runtimeRows.map((row) => {
                const enabled = workspace.draft[row.key]
                return (
                  <label className="setting-row" key={row.key}>
                    <span className="setting-copy">
                      <span className="setting-label-row">
                        <strong>{row.label}</strong>
                        <Tag tone={enabled ? 'success' : 'neutral'} dot={false}>
                          {enabled ? '已启用' : '已关闭'}
                        </Tag>
                      </span>
                      <span className="setting-desc">{row.description}</span>
                      <code className="setting-flag">
                        &quot;{row.flag}&quot;: {String(enabled)}
                      </code>
                    </span>
                    <span className="switch-wrap">
                      <input
                        type="checkbox"
                        className="toggle-input"
                        aria-label={row.label}
                        checked={enabled}
                        onChange={(event) => toggleRuntime(row.key, event.target.checked)}
                      />
                      <span className="switch" aria-hidden="true" />
                    </span>
                  </label>
                )
              })}
            </div>
            <div className="card-foot-row">
              <span className="muted small">改动会写入浏览器本地存储</span>
              <span className="muted small">3 个布尔值 · {formatBytes(scriptSize)}</span>
            </div>
          </section>

          <div className="stack gap-14">
            <section className="code-card" aria-labelledby="script-flags-title">
              <div className="code-card-head">
                <p className="eyebrow eyebrow--gold">SCRIPT FLAGS</p>
                <span className="code-meta">JSON</span>
              </div>
              <h2 id="script-flags-title" className="code-card-title">
                脚本内的对应开关
              </h2>
              <pre className="mini-code">
                <code>
                  {runtimeRows.map((row) => (
                    <span key={row.key} className="mini-code-line">
                      <span className="tok-key">&quot;{row.flag}&quot;</span>: {' '}
                      <span className={workspace.draft[row.key] ? 'tok-true' : 'tok-false'}>
                        {String(workspace.draft[row.key])}
                      </span>
                      ,
                    </span>
                  ))}
                </code>
              </pre>
              <div className="code-card-foot">
                <span>写入后立即生效</span>
                <span>{formatBytes(scriptSize)} · 刚刚</span>
              </div>
            </section>

            <section className="card steps-card" aria-labelledby="steps-title">
              <div className="card-head-row">
                <h2 id="steps-title" className="card-title-sm">
                  生效方式
                </h2>
                <span className="eyebrow">AUTO</span>
              </div>
              <ol className="step-list">
                <li>
                  <span className="step-index">1</span>
                  <div>
                    <strong>切换开关</strong>
                    <span>立即重新生成脚本</span>
                  </div>
                </li>
                <li>
                  <span className="step-index">2</span>
                  <div>
                    <strong>自动保存</strong>
                    <span>写入当前浏览器本地存储</span>
                  </div>
                </li>
                <li>
                  <span className="step-index">3</span>
                  <div>
                    <strong>脚本预览</strong>
                    <span>在右上角查看更新后的脚本</span>
                  </div>
                </li>
              </ol>
              <div className="note-box">恢复默认只重置三枚开关；预设与 WebDAV 凭据保持不变。</div>
            </section>
          </div>
        </div>

        <section className="card reset-strip">
          <div>
            <h2 className="card-title-sm">恢复默认会重置什么？</h2>
            <p className="muted">启用覆写 开、自动测速 关、DNS 覆写 关；本地预设与 WebDAV 凭据保持不变。</p>
          </div>
          <div className="row gap-10 wrap align-center">
            <button
              type="button"
              className="btn btn--secondary"
              aria-label="重置为默认配置"
              onClick={askReset}
            >
              恢复默认
            </button>
            <button type="button" className="link-btn" onClick={askReset}>
              查看重置流程 →
            </button>
          </div>
        </section>
      </div>
    )
  }

  function renderSites() {
    const groupsLeft = [siteGroups[0], siteGroups[2]]
    const groupsRight = [siteGroups[1], siteGroups[3]]

    const renderGroup = (group: SiteGroup) => {
      const enabledCount = group.items.filter((item) => workspace.draft.ruleOptions[item.key]).length
      const allEnabled = enabledCount === group.items.length
      const noneEnabled = enabledCount === 0
      return (
        <section className="card group-card" aria-label={group.title} key={group.title}>
          <div className="group-head">
            <h2 className="card-title-sm">{group.title}</h2>
            <div className="group-head-right">
              <Tag tone={allEnabled ? 'success' : enabledCount > 0 ? 'accent' : 'neutral'} dot={false}>
                {enabledCount} / {group.items.length}
              </Tag>
              <div className="group-actions">
                <button
                  type="button"
                  className="link-btn link-btn--small"
                  aria-label={`全选${group.title}`}
                  disabled={allEnabled}
                  onClick={() => handleGroupBatch(group, true)}
                >
                  全选
                </button>
                <span className="dot-separator" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  className="link-btn link-btn--small"
                  aria-label={`清空${group.title}`}
                  disabled={noneEnabled}
                  onClick={() => handleGroupBatch(group, false)}
                >
                  清空
                </button>
              </div>
            </div>
          </div>
          <div className="check-list">
            {group.items.map((item) => {
              const checked = workspace.draft.ruleOptions[item.key]
              return (
                <label className="check-row" key={item.key}>
                  <span className={checked ? 'check-label is-on' : 'check-label'}>{item.label}</span>
                  <input
                    type="checkbox"
                    className="toggle-input"
                    aria-label={item.label}
                    checked={checked}
                    onChange={(event) => updateRuleOption(item.key, event.target.checked)}
                  />
                  <span className="checkbox" aria-hidden="true">
                    <IconCheck size={12} />
                  </span>
                </label>
              )
            })}
          </div>
        </section>
      )
    }

    return (
      <div className="page-stack">
        <section className="stats-strip" aria-label="站点分组概览">
          {siteGroups.map((group) => {
            const enabledCount = group.items.filter((item) => workspace.draft.ruleOptions[item.key]).length
            return (
              <div className="strip-metric" key={group.title}>
                <span>{group.title}</span>
                <strong>
                  {enabledCount} / {group.items.length}
                </strong>
              </div>
            )
          })}
        </section>

        {enabledSiteCount === 0 && (
          <section className="card empty-card" aria-label="站点全部关闭">
            <div className="stack gap-4">
              <Tag tone="neutral" dot={false}>
                0 / {siteRuleOptionKeys.length}
              </Tag>
              <h2 className="card-title">尚未启用任何站点</h2>
              <p className="muted">所有站点都会走兜底规则。可以先恢复默认站点配置，再逐项调整。</p>
            </div>
            <button type="button" className="btn btn--gold" onClick={restoreDefaultSiteOptions}>
              恢复默认 · 启用 11 项
            </button>
          </section>
        )}

        <div className="sites-columns">
          <div className="stack gap-14">{groupsLeft.map((group) => renderGroup(group))}</div>
          <div className="stack gap-14">{groupsRight.map((group) => renderGroup(group))}</div>
        </div>
      </div>
    )
  }

  function renderRegions() {
    const detection = workspace.draft.regionOptions
    return (
      <div className="page-stack">
        <section className="card region-intro">
          <div className="row gap-12 align-center">
            <span className="monogram monogram--light" aria-hidden="true">
              地
            </span>
            <div>
              <p className="eyebrow eyebrow--gold">REGION ROUTING</p>
              <h2 className="card-title">地区网站 → 订阅节点 → 专用策略组</h2>
              <p className="muted">
                按地区识别订阅节点，再把地区网站映射到对应节点；4 个地区开关各自生成一个专用代理组。
              </p>
            </div>
          </div>
          <div className="mini-steps" aria-hidden="true">
            <span>01 选择地区网站</span>
            <span>→</span>
            <span>02 按地区识别节点</span>
            <span>→</span>
            <span>03 生成专用策略组</span>
          </div>
        </section>

        <div className="region-grid">
          <section className="card region-sites-card" aria-labelledby="region-sites-title">
            <div className="card-head-row align-start">
              <div>
                <h2 id="region-sites-title" className="card-title-lg">
                  地区网站
                </h2>
                <p className="muted">为选中的地区网站生成专用策略组</p>
              </div>
              <Tag tone="accent">{enabledRegionCount} / 4 地区分组已启用</Tag>
            </div>
            <div className="region-site-grid">
              {regionWebsites.map((site) => {
                const enabled = workspace.draft.ruleOptions[site.key]
                return (
                  <label className={`region-tile${enabled ? '' : ' is-off'}`} key={site.key}>
                    <span className="region-tile-copy">
                      <span className="region-tile-title">
                        <strong>{site.label}</strong>
                        <span className="code-badge">{site.code}</span>
                      </span>
                      <span className="muted small">
                        {enabled ? `生成「${site.label}」专用策略组` : '已停用 · 不生成该策略组'}
                      </span>
                    </span>
                    <span className="switch-wrap">
                      <input
                        type="checkbox"
                        className="toggle-input"
                        aria-label={site.label}
                        checked={enabled}
                        onChange={(event) => updateRuleOption(site.key, event.target.checked)}
                      />
                      <span className="switch" aria-hidden="true" />
                    </span>
                  </label>
                )
              })}
            </div>
          </section>

          <section className="card detection-card" aria-labelledby="detection-title">
            <div className="card-head-row">
              <h2 id="detection-title" className="card-title-lg">
                识别与筛选
              </h2>
              <Tag tone="neutral" dot={false}>
                内置识别表
              </Tag>
            </div>
            <div className="stack gap-12">
              <label className="detect-row">
                <span className="detect-copy">
                  <strong>自动识别地区节点</strong>
                  <span className="muted small detect-desc">按节点名称与关键词识别所属地区。关闭后，地区分组不会匹配地区节点，将使用默认节点。</span>
                </span>
                <span className="switch-wrap">
                  <input
                    type="checkbox"
                    className="toggle-input"
                    aria-label="自动识别地区节点"
                    checked={detection.autoDetect}
                    onChange={(event) =>
                      applyDraft({
                        ...workspaceRef.current.draft,
                        regionOptions: {
                          ...workspaceRef.current.draft.regionOptions,
                          autoDetect: event.target.checked,
                        },
                      })
                    }
                  />
                  <span className="switch" aria-hidden="true" />
                </span>
              </label>
              <label className="detect-row">
                <span className="detect-copy">
                  <strong>过滤高倍率节点</strong>
                  <span className="muted small detect-desc">倍率高于 1.0x 的节点不进入地区分组。关闭后，高倍率节点也可能被选中。</span>
                </span>
                <span className="switch-wrap">
                  <input
                    type="checkbox"
                    className="toggle-input"
                    aria-label="过滤高倍率节点"
                    checked={detection.excludeHighPercentage}
                    onChange={(event) =>
                      applyDraft({
                        ...workspaceRef.current.draft,
                        regionOptions: {
                          ...workspaceRef.current.draft.regionOptions,
                          excludeHighPercentage: event.target.checked,
                        },
                      })
                    }
                  />
                  <span className="switch" aria-hidden="true" />
                </span>
              </label>
            </div>
            {!detection.autoDetect && (
              <p className="notice notice--warning">
                地区识别已关闭：4 个已启用的地区网站分组不会匹配地区节点，将使用默认节点。
              </p>
            )}
            {!detection.excludeHighPercentage && (
              <p className="notice notice--warning">
                高倍率节点可能被选中：流量费用可能更高，请确认订阅倍率。
              </p>
            )}
            <p className="muted small">识别表由内置脚本维护，无需手动编辑；订阅更新后自动匹配。</p>
          </section>
        </div>

        <section className="card region-list-card" aria-labelledby="region-list-title">
          <div className="card-head-row align-start">
            <div>
              <h2 id="region-list-title" className="card-title-lg">
                已识别的地区节点
              </h2>
              <p className="muted">内置识别表 · 只读 · 覆盖 20 个地区</p>
            </div>
            <div className="row gap-8 wrap align-center">
              <Tag tone="neutral" dot={false}>
                20 个地区
              </Tag>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                aria-expanded={regionsOpen}
                onClick={() => setRegionsOpen((open) => !open)}
              >
                {regionsOpen ? '收起列表 ▴' : '展开列表 ▾'}
              </button>
            </div>
          </div>
          {regionsOpen && (
            <div className={`region-groups${detection.autoDetect ? '' : ' is-dimmed'}`}>
              {regionGroups.map((group) => (
                <div className="region-group-row" key={group.title}>
                  <div className="region-group-title">
                    <strong>{group.title}</strong>
                    <span>{group.items.length} 个地区</span>
                  </div>
                  <div className="region-chips">
                    {group.items.map((item) => (
                      <span className="region-chip" key={item}>
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
              <p className="muted small">
                <span className="dot dot--accent" aria-hidden="true" />
                识别表内置在脚本规则中，随订阅更新自动匹配，无需手动维护。
              </p>
            </div>
          )}
        </section>

        <div className="region-bottom-grid">
          <section className="code-card code-card--compact" aria-label="地区偏好脚本片段">
            <div className="code-card-head">
              <p className="eyebrow eyebrow--gold">GENERATED SCRIPT</p>
              <span className="code-meta">regions.js</span>
            </div>
            <pre className="mini-code">
              <code>
                <span className="mini-code-line">
                  autoDetect: <span className={detection.autoDetect ? 'tok-true' : 'tok-false'}>{String(detection.autoDetect)}</span>, excludeHighPercentage:{' '}
                  <span className={detection.excludeHighPercentage ? 'tok-true' : 'tok-false'}>
                    {String(detection.excludeHighPercentage)}
                  </span>
                  ,
                </span>
                <span className="mini-code-line">
                  ruleOptions: {'{ '}
                  {regionWebsites.map((site, index) => (
                    <span key={site.key}>
                      &quot;{site.code}&quot;: <span className={workspace.draft.ruleOptions[site.key] ? 'tok-true' : 'tok-false'}>{String(workspace.draft.ruleOptions[site.key])}</span>
                      {index < regionWebsites.length - 1 ? ', ' : ' '}
                    </span>
                  ))}
                  {'}'},
                </span>
                <span className="mini-code-line tok-comment">
                  // {enabledRegionCount} / 4 地区分组 · 20 个可识别地区
                </span>
              </code>
            </pre>
          </section>
          <section className="card live-info-card" aria-labelledby="live-info-title">
            <div className="card-head-row">
              <h2 id="live-info-title" className="card-title-sm">
                当前生效
              </h2>
              <Tag tone={detection.autoDetect ? 'success' : 'warning'}>{detection.autoDetect ? '已生成' : '需注意'}</Tag>
            </div>
            <dl className="kv-list">
              <div>
                <dt>地区分组</dt>
                <dd>{enabledRegionCount} / 4 已启用</dd>
              </div>
              <div>
                <dt>可识别地区</dt>
                <dd>20 个</dd>
              </div>
              <div>
                <dt>倍率过滤</dt>
                <dd>{detection.excludeHighPercentage ? '排除 > 1.0x' : '已关闭'}</dd>
              </div>
              <div>
                <dt>地区识别</dt>
                <dd>{detection.autoDetect ? '已开启' : '已关闭'}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    )
  }

  function renderRuleTile(name: string, rule: CustomRule, builtIn: boolean) {
    const ruleSetText =
      rule.ruleSets.length > 0
        ? `规则集 ${rule.ruleSets.length} · ${rule.ruleSets.join('、')}`
        : '规则集 0'
    return (
      <article className="rule-tile" key={name}>
        <span className={`monogram ${builtIn ? 'monogram--outline' : 'monogram--soft'}`} aria-hidden="true">
          {getInitials(name)}
        </span>
        <div className="rule-tile-copy">
          <div className="rule-tile-title">
            <code>{name}</code>
            <Tag tone={builtIn ? 'neutral' : 'accent'} dot={false}>
              {builtIn ? '内置' : '自定义'}
            </Tag>
          </div>
          <p className="muted small">
            目标 {rule.target} · {ruleSetText}
          </p>
        </div>
        <button
          type="button"
          className="link-btn nowrap"
          aria-label={`编辑规则 ${name}`}
          aria-expanded={editingRule === name}
          onClick={() => setEditingRule(name)}
        >
          编辑 →
        </button>
      </article>
    )
  }

  function renderRules() {
    return (
      <div className="page-stack">
        <section className="card add-rule-card" aria-labelledby="new-rule-title">
          <div className="card-head-row align-start">
            <div>
              <p className="eyebrow eyebrow--gold">NEW RULE</p>
              <h2 id="new-rule-title" className="card-title-lg">
                新增自定义规则
              </h2>
            </div>
            <Tag tone="success">自动写入脚本</Tag>
          </div>
          <form className="add-rule-form" onSubmit={handleAddCustomRule} noValidate>
            <div className="field add-rule-field">
              <label className="field-label" htmlFor="new-rule-name">
                规则名称
              </label>
              <input
                id="new-rule-name"
                className={`input${newRuleValidation ? ' is-error' : ''}`}
                value={customRuleName}
                placeholder="例如 gamingSites"
                aria-label="规则名称"
                aria-invalid={newRuleValidation ? true : undefined}
                aria-describedby="new-rule-help"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setCustomRuleName(event.target.value)}
              />
              <p
                id="new-rule-help"
                className={`field-help${newRuleValidation ? ' field-help--error' : ''}`}
              >
                {newRuleValidation || '以英文字母开头，仅包含字母、数字和连字符。'}
              </p>
            </div>
            <button type="submit" className="btn btn--primary" disabled={!canAddRule}>
              添加规则
            </button>
            <div className="mini-stats" aria-hidden="true">
              <div>
                <span>内置规则</span>
                <strong>{builtInRuleEntries.length}</strong>
              </div>
              <div>
                <span>自定义规则</span>
                <strong>{customRuleEntries.length}</strong>
              </div>
              <div>
                <span>可用规则集</span>
                <strong>{ruleSetCount}</strong>
              </div>
            </div>
          </form>
        </section>

        <section className="card rules-card" aria-labelledby="builtin-rules-title">
          <div className="card-head-row align-start">
            <div>
              <div className="row gap-8 align-center">
                <h2 id="builtin-rules-title" className="card-title-lg">
                  内置规则
                </h2>
                <Tag tone="neutral" dot={false}>
                  {builtInRuleEntries.length} 条
                </Tag>
              </div>
              <p className="muted">可调整匹配条件与目标策略；内置规则可禁用，并随时恢复。</p>
            </div>
          </div>
          <div className="rule-tiles">
            {builtInRuleEntries.map(([name, rule]) => renderRuleTile(name, rule, true))}
          </div>
        </section>

        <section className="card rules-card" aria-labelledby="custom-rules-title">
          <div className="card-head-row align-start">
            <div className="row gap-8 align-center">
              <h2 id="custom-rules-title" className="card-title-lg">
                自定义规则
              </h2>
              <Tag tone="neutral" dot={false}>
                {customRuleEntries.length} 条
              </Tag>
            </div>
            <span className="muted small">按名称排序</span>
          </div>
          {customRuleEntries.length > 0 ? (
            <div className="rule-tiles">
              {customRuleEntries.map(([name, rule]) => renderRuleTile(name, rule, false))}
            </div>
          ) : (
            <div className="empty-panel empty-panel--dashed">
              <span className="empty-plus" aria-hidden="true">
                <IconPlus size={16} />
              </span>
              <div>
                <strong>还没有自定义规则</strong>
                <p className="muted small">在上方输入名称，添加第一条规则。</p>
              </div>
            </div>
          )}
          <p className="muted small">
            <span className="dot dot--focus" aria-hidden="true" />
            新增后会展开编辑匹配条件与目标策略。
          </p>
        </section>

        {editingRule && editingRuleData && (
          <RuleEditorPanel
            name={editingRule}
            rule={editingRuleData}
            ruleSetNames={Object.keys(ruleSets)}
            builtIn={editingRuleIsBuiltIn}
            onChange={(changes) => updateCustomRule(editingRule, changes)}
            onDelete={() => handleRuleDeleteRequest(editingRule)}
            onClose={() => setEditingRule(null)}
          />
        )}

        {disabledBuiltInRules.length > 0 && (
          <section className="card disabled-card" aria-labelledby="disabled-rules-title">
            <div className="card-head-row align-start">
              <div>
                <h2 id="disabled-rules-title" className="card-title-sm">
                  已禁用的内置规则
                </h2>
                <p className="muted small">禁用后不会写入生成脚本，可以随时恢复。</p>
              </div>
            </div>
            <div className="row gap-8 wrap">
              {disabledBuiltInRules.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => handleRestoreBuiltInRule(name)}
                >
                  恢复内置规则 {name}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="card ruleset-summary-card" aria-labelledby="ruleset-summary-title">
          <div className="card-head-row">
            <div>
              <div className="row gap-8 align-center">
                <h2 id="ruleset-summary-title" className="card-title-sm">
                  规则集管理
                </h2>
                <Tag tone="neutral" dot={false}>
                  {ruleSetCount} 个可用
                </Tag>
              </div>
            </div>
            <button type="button" className="link-btn" onClick={() => handleSectionSelect('ruleSets')}>
              管理规则集 →
            </button>
          </div>
          {Object.entries(ruleSets).length > 0 ? (
            <div className="ruleset-summary-list">
              {Object.entries(ruleSets).map(([name, ruleSet]) => (
                <div className="ruleset-summary-row" key={name}>
                  <span className="monogram monogram--outline" aria-hidden="true">
                    {getInitials(name)}
                  </span>
                  <div className="grow">
                    <div className="row gap-8 wrap align-center">
                      <strong>{name}</strong>
                      <Tag tone={builtInRuleSetNames.has(name) ? 'neutral' : 'accent'} dot={false}>
                        {builtInRuleSetNames.has(name) ? '内置' : '自定义'}
                      </Tag>
                    </div>
                    <p className="muted small">
                      {ruleSet.behavior} · {ruleSet.format} · 每 {formatInterval(ruleSet.interval)}更新
                    </p>
                  </div>
                  <Tag tone="neutral" dot={false}>
                    被引用 {Object.values(rules).filter((rule) => rule.ruleSets.includes(name)).length} 次
                  </Tag>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">当前没有启用的规则集，请到「规则集」页面创建。</p>
          )}
          <p className="muted small">
            <span className="dot dot--focus" aria-hidden="true" />
            规则集会生成 rule-providers，供规则按名称勾选。
          </p>
        </section>

        <div className="footer-note">
          <span>
            <strong>MATCH ORDER</strong> 按匹配条件 → 规则集 → 目标策略生成规则。
          </span>
          <span>
            当前 {sourceRuleCount} 条规则 · {ruleSetCount} 个规则集
          </span>
        </div>
      </div>
    )
  }

  function renderRuleSets() {
    return (
      <div className="page-stack">
        <section className="card add-ruleset-card" aria-labelledby="new-ruleset-title">
          <form className="add-ruleset-form" onSubmit={handleAddRuleSet} noValidate>
            <div className="field grow">
              <label className="field-label" htmlFor="new-ruleset-name">
                <span id="new-ruleset-title">新建规则集</span>
              </label>
              <input
                id="new-ruleset-name"
                className={`input${newRuleSetValidation ? ' is-error' : ''}`}
                value={customRuleSetName}
                placeholder="例如 gaming"
                aria-label="规则集名称"
                aria-invalid={newRuleSetValidation ? true : undefined}
                aria-describedby="new-ruleset-help"
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => setCustomRuleSetName(event.target.value)}
              />
              <p
                id="new-ruleset-help"
                className={`field-help${newRuleSetValidation ? ' field-help--error' : ''}`}
              >
                {newRuleSetValidation || '以英文字母开头，仅包含字母、数字和连字符。'}
              </p>
            </div>
            <button type="submit" className="btn btn--primary" disabled={!canAddRuleSet}>
              添加规则集
            </button>
          </form>
        </section>

        {customRuleSetEntries.map(([name, ruleSet]) => (
          <RuleSetCard
            key={name}
            name={name}
            ruleSet={ruleSet}
            builtIn={false}
            onChange={(changes) => updateRuleSet(name, changes)}
            onDelete={() => handleRuleSetDeleteRequest(name)}
          />
        ))}

        {builtInRuleSetEntries.map(([name, ruleSet]) => (
          <RuleSetCard
            key={name}
            name={name}
            ruleSet={ruleSet}
            builtIn
            onChange={(changes) => updateRuleSet(name, changes)}
            onDelete={() => handleRuleSetDeleteRequest(name)}
          />
        ))}

        {customRuleSetEntries.length === 0 && builtInRuleSetEntries.length === 0 && (
          <section className="card empty-card">
            <div className="stack gap-4">
              <Tag tone="neutral" dot={false}>
                0 个规则集
              </Tag>
              <h2 className="card-title">还没有可用的规则集</h2>
              <p className="muted">在上方创建自定义规则集，随后可以在规则编辑中勾选引用。</p>
            </div>
          </section>
        )}

        {disabledBuiltInRuleSets.length > 0 && (
          <section className="card disabled-card" aria-labelledby="disabled-rulesets-title">
            <div className="card-head-row">
              <div>
                <h2 id="disabled-rulesets-title" className="card-title-sm">
                  已禁用的内置规则集
                </h2>
                <p className="muted small">恢复后会重新写入生成脚本，规则引用需要重新勾选。</p>
              </div>
            </div>
            <div className="row gap-8 wrap">
              {disabledBuiltInRuleSets.map((name) => (
                <button
                  key={name}
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => handleRestoreBuiltInRuleSet(name)}
                >
                  恢复内置规则集 {name}
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="info-strip" aria-label="规则集生成流程">
          <div className="info-step">
            <span className="step-index">01</span>
            <strong>外部匹配清单</strong>
            <p className="muted small">维护地址、格式和更新周期</p>
          </div>
          <div className="info-step">
            <span className="step-index">02</span>
            <strong>在规则中勾选</strong>
            <p className="muted small">规则集名称会出现在规则编辑表单中</p>
          </div>
          <div className="info-step">
            <span className="step-index">03</span>
            <strong>生成 rule-provider</strong>
            <p className="muted small">导出脚本时自动写入配置</p>
          </div>
        </section>
      </div>
    )
  }

  function renderPresets() {
    const snapshotEnabledSites = enabledSiteCount + enabledRegionCount
    return (
      <div className="page-stack">
        <section className="card preset-intro-card">
          <div className="stack gap-4">
            <p className="eyebrow eyebrow--gold">
              <span className="dot dot--focus" aria-hidden="true" />
              LOCAL SNAPSHOT
            </p>
            <h2 className="card-title-lg">预设只保存在这个浏览器里</h2>
            <p className="muted">一份预设 = 名称 + 完整配置快照。不会上传；加载会替换当前配置并重新生成脚本。</p>
          </div>
          <div className="snapshot-flow" aria-hidden="true">
            <span className="snapshot-chip">
              <small>名称</small>
              <strong>家庭网络</strong>
            </span>
            <span className="plus-sign">+</span>
            <span className="snapshot-chip">
              <small>配置快照</small>
              <strong>完整当前配置</strong>
            </span>
            <span className="plus-sign">→</span>
            <span className="snapshot-chip snapshot-chip--accent">
              <small>加载</small>
              <strong>重新生成脚本</strong>
            </span>
          </div>
        </section>

        <div className="preset-grid">
          <section className="card preset-editor-card" aria-labelledby="new-preset-title">
            <div className="card-head-row align-start">
              <div>
                <h2 id="new-preset-title" className="card-title-lg">
                  新建预设
                </h2>
                <p className="muted">把当前配置另存为一个本地快照</p>
              </div>
              <Tag tone="neutral" dot={false}>
                保存当前配置
              </Tag>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="preset-name">
                预设名称
              </label>
              <input
                id="preset-name"
                className="input"
                aria-label="预设名称"
                value={presetName}
                placeholder="例如：家庭网络"
                maxLength={24}
                autoComplete="off"
                onChange={(event) => setPresetName(event.target.value)}
              />
              <div className="field-meta-row">
                <span className="muted small">以名称区分快照，重名时会先确认是否覆盖</span>
                <span className="muted small mono">{presetNameLength} / 24</span>
              </div>
            </div>
            <div className="snapshot-summary" aria-label="当前配置快照">
              <div className="snapshot-summary-head">
                <span>将保存的快照</span>
                <span className="muted small">当前配置 · 实时统计</span>
              </div>
              <div className="snapshot-stats">
                <div>
                  <span>启用分流</span>
                  <strong>{snapshotEnabledSites} 项</strong>
                </div>
                <div>
                  <span>规则</span>
                  <strong>{sourceRuleCount} 条</strong>
                </div>
                <div>
                  <span>运行开关</span>
                  <strong>{runtimeCount} / 3</strong>
                </div>
                <div>
                  <span>脚本</span>
                  <strong>{formatBytes(scriptSize)}</strong>
                </div>
              </div>
              <p className="muted small">包含：运行方式、站点分流、地区偏好、规则、规则集、WebDAV 设置</p>
            </div>
            <button
              type="button"
              className="btn btn--primary btn--block"
              aria-label="保存预设"
              disabled={!canSavePreset}
              onClick={handleSavePreset}
            >
              保存预设
            </button>
            <p className="muted small">名称必填，最多 24 个字符。</p>
          </section>

          <section className="card preset-loader-card" aria-labelledby="saved-presets-title">
            <div className="card-head-row align-start">
              <div>
                <h2 id="saved-presets-title" className="card-title-lg">
                  已保存预设
                </h2>
                <p className="muted">选择一个预设后，可加载或删除</p>
              </div>
              <Tag tone="neutral" dot={false}>
                {workspace.presets.length} 个
              </Tag>
            </div>

            {workspace.presets.length === 0 ? (
              <div className="empty-panel empty-panel--large">
                <span className="empty-eyebrow">NO PRESETS YET</span>
                <strong>还没有保存预设</strong>
                <p className="muted small">输入名称并保存后，可在这里加载或删除。</p>
                <Tag tone="neutral" dot={false}>
                  仅保存在此浏览器
                </Tag>
              </div>
            ) : (
              <div className="preset-list" role="group" aria-label="已保存预设列表">
                {workspace.presets.map((preset) => {
                  const selected = selectedPresetId === preset.id
                  const presetRules = activeRules(preset.config)
                  const presetSwitchCount = [
                    preset.config.enable,
                    preset.config.enableUrltest,
                    preset.config.enableDnsOverride,
                  ].filter(Boolean).length
                  const presetEnabledSites =
                    siteRuleOptionKeys.filter((key) => preset.config.ruleOptions[key]).length +
                    regionRuleOptionKeys.filter((key) => preset.config.ruleOptions[key]).length
                  return (
                    <button
                      type="button"
                      key={preset.id}
                      className={`preset-row${selected ? ' is-selected' : ''}`}
                      aria-pressed={selected}
                      onClick={() => setSelectedPresetId(preset.id)}
                    >
                      <span className="preset-row-mark" aria-hidden="true">
                        {selected && <IconCheck size={12} />}
                      </span>
                      <span className="preset-row-copy">
                        <strong>{preset.name}</strong>
                        <span className="muted small">
                          启用分流 {presetEnabledSites} 项 · 规则 {Object.keys(presetRules).length} 条 · 开关 {presetSwitchCount} / 3
                        </span>
                      </span>
                      {selected && <Tag tone="success">已选择</Tag>}
                    </button>
                  )
                })}
              </div>
            )}

            <div className="field">
              <Dropdown
                label="已保存预设"
                value={selectedPresetId}
                options={presetOptions}
                placeholder="选择预设"
                disabled={workspace.presets.length === 0}
                onChange={setSelectedPresetId}
              />
            </div>

            <div className="preset-action-row">
              <button
                type="button"
                className="btn btn--primary"
                aria-label="加载预设"
                disabled={!selectedPreset}
                onClick={handleLoadPreset}
              >
                加载预设
              </button>
              <button
                type="button"
                className="btn btn--danger"
                aria-label="删除预设"
                disabled={!selectedPreset}
                onClick={handleDeletePresetRequest}
              >
                删除预设
              </button>
            </div>
            <p className="muted small">预设保存在此浏览器中，清除浏览器数据会一并移除。</p>
          </section>
        </div>

        <section className="preset-rules-strip" aria-label="预设操作规则">
          <div>
            <Tag tone="gold" dot={false}>
              保存
            </Tag>
            <strong>名称必填，重名先确认</strong>
            <p className="muted small">输入为空或仅含空格时保持禁用；同名不会静默覆盖。</p>
          </div>
          <div>
            <Tag tone="accent" dot={false}>
              加载
            </Tag>
            <strong>替换当前配置并重算脚本</strong>
            <p className="muted small">需要先选择一个预设，未选择时按钮禁用。</p>
          </div>
          <div>
            <Tag tone="danger" dot={false}>
              删除
            </Tag>
            <strong>二次确认，删除不可恢复</strong>
            <p className="muted small">只移除这一份快照，不影响当前配置。</p>
          </div>
        </section>
      </div>
    )
  }

  function renderWebdav() {
    const status = webdavStatus
    const formBusy = webdavBusy
    const submitLabel = formBusy
      ? '正在测试并发布…'
      : webdav
        ? status.kind === 'pending'
          ? '发布更新'
          : status.kind === 'error'
            ? '重试发布'
            : '重新发布'
        : '测试并发布'

    const hasFieldError = (field: WebDavField) => Boolean(webdavFieldErrors[field])
    const fieldClass = (field: WebDavField) => `input${hasFieldError(field) ? ' is-error' : ''}`

    return (
      <div className="page-stack">
        <section className="privacy-banner" aria-label="隐私说明">
          <span className="dot dot--focus" aria-hidden="true" />
          <strong>隐私优先</strong>
          <span>配置、预设和 WebDAV 凭据只保存在当前浏览器，不会上传到我们的服务器。</span>
        </section>

        {webdav && (
          <section className="card connected-card" aria-labelledby="connected-title">
            <div className="card-head-row align-start">
              <div className="row gap-10 wrap align-center">
                <span className={`dot dot--${status.tone === 'success' ? 'success' : status.tone === 'danger' ? 'danger' : status.tone === 'warning' ? 'warning' : 'accent'}`} aria-hidden="true" />
                <div>
                  <h2 id="connected-title" className="card-title-lg">
                    {status.kind === 'published'
                      ? '已连接并已发布'
                      : status.kind === 'pending'
                        ? '已连接 · 有未发布修改'
                        : 'WebDAV 连接异常'}
                  </h2>
                  <p className="muted small">
                    {webdav.lastPublishedAt
                      ? `上次发布：${formatPublishedAt(webdav.lastPublishedAt)}`
                      : '尚未成功发布脚本'}
                  </p>
                </div>
                <Tag tone={status.tone}>{status.label}</Tag>
              </div>
            </div>

            <div className="field">
              <span className="field-label">Clash 读取地址</span>
              <div className="read-url-row">
                <code className="read-url">{webdav.readUrl}</code>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  aria-label="复制 Clash 读取地址"
                  onClick={() => void handleCopyReadUrl()}
                >
                  {copiedReadUrl ? '✓ 已复制' : '复制地址'}
                </button>
                <a
                  className="btn btn--secondary btn--sm"
                  href={webdav.readUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  打开检查
                </a>
              </div>
              <p className="muted small">把这个地址填到 Clash 的在线脚本导入处；不要填到节点订阅栏。</p>
            </div>

            {status.kind === 'pending' && (
              <p className="notice notice--warning">
                本地脚本已更新，WebDAV 上仍是旧版本。点击“发布更新”会覆盖同一个文件，读取地址保持不变。
              </p>
            )}
            {status.kind === 'error' && webdavError && (
              <p className="notice notice--error">{webdavError}</p>
            )}

            <div className="connected-foot">
              <label className="compact-switch-row">
                <span>配置变化后自动发布</span>
                <input
                  type="checkbox"
                  className="toggle-input"
                  aria-label="配置变化后自动发布"
                  checked={webdav.autoPublish}
                  onChange={(event) => setAutoPublish(event.target.checked)}
                  disabled={formBusy}
                />
                <span className="switch" aria-hidden="true" />
              </label>
              <button
                type="button"
                className="btn btn--danger btn--sm"
                disabled={formBusy}
                onClick={handleDisconnectRequest}
              >
                断开连接
              </button>
            </div>
            <p className="muted small">
              读取地址是公开可读的；请把链接当作密码保管，泄露后请修改公开分享地址并重新发布。
            </p>
          </section>
        )}

        <section className="card openlist-card" aria-labelledby="openlist-title">
          <BracketPreview />
          <div className="stack gap-3 grow">
            <div className="row gap-8 wrap align-center">
              <h2 id="openlist-title" className="display-heading recommend-name">
                OpenList
              </h2>
              <Tag tone="gold" dot={false}>
                推荐方案
              </Tag>
              <span className="muted small">第三方开源自建工具，非必需</span>
            </div>
            <p className="muted">
              开源文件列表程序，自带 WebDAV 与多种存储后端。已有部署的用户可以直接使用它的 WebDAV 和公开直链。
            </p>
            <button type="button" className="link-btn" onClick={() => setGuideOpen(true)}>
              查看接入指南 ↗
            </button>
          </div>
        </section>

        <section className="card connection-card" aria-labelledby="connection-title">
          <div className="card-head-row align-start">
            <div>
              <p className="eyebrow eyebrow--gold">PUBLISH</p>
              <h2 id="connection-title" className="card-title-lg">
                连接 WebDAV
              </h2>
              <p className="muted">使用应用密码。上传地址和 Clash 读取地址可以不同。</p>
            </div>
            <Tag tone="neutral" dot={false}>
              步骤 1 / 2
            </Tag>
          </div>

          {webdavError && (
            <p className="notice notice--error">
              <strong>连接未通过</strong>
              <span>{webdavError}</span>
            </p>
          )}

          <form className="connection-form" onSubmit={handleWebdavFormSubmit} noValidate>
            <div className="field">
              <label className="field-label" htmlFor="webdav-upload-url">
                WebDAV 上传地址
              </label>
              <input
                id="webdav-upload-url"
                className={fieldClass('uploadUrl')}
                type="url"
                inputMode="url"
                aria-label="WebDAV 上传地址"
                aria-invalid={hasFieldError('uploadUrl') || undefined}
                value={webdavForm.uploadUrl}
                placeholder="https://openlist.example.com/dav/clash-override/global_script.js"
                autoComplete="url"
                spellCheck={false}
                disabled={formBusy}
                onChange={(event) => updateWebdavForm({ uploadUrl: event.target.value })}
              />
              <p className={`field-help${hasFieldError('uploadUrl') ? ' field-help--error' : ''}`}>
                {webdavFieldErrors.uploadUrl ||
                  '指向脚本文件的完整 WebDAV 地址；发布时会覆盖这个文件。'}
              </p>
            </div>

            <div className="field-grid-2">
              <div className="field">
                <label className="field-label" htmlFor="webdav-username">
                  用户名
                </label>
                <input
                  id="webdav-username"
                  className={fieldClass('username')}
                  aria-label="用户名"
                  aria-invalid={hasFieldError('username') || undefined}
                  value={webdavForm.username}
                  placeholder="your-name"
                  autoComplete="username"
                  spellCheck={false}
                  disabled={formBusy}
                  onChange={(event) => updateWebdavForm({ username: event.target.value })}
                />
                {hasFieldError('username') && (
                  <p className="field-help field-help--error">{webdavFieldErrors.username}</p>
                )}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="webdav-password">
                  应用密码
                </label>
                <div className={`password-wrap${hasFieldError('password') ? ' is-error' : ''}`}>
                  <input
                    id="webdav-password"
                    className={fieldClass('password')}
                    type={showPassword ? 'text' : 'password'}
                    aria-label="应用密码"
                    aria-invalid={hasFieldError('password') || undefined}
                    value={webdavForm.password}
                    placeholder="应用密码"
                    autoComplete="new-password"
                    disabled={formBusy}
                    onChange={(event) => updateWebdavForm({ password: event.target.value })}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={showPassword ? '隐藏应用密码' : '显示应用密码'}
                    onClick={() => setShowPassword((visible) => !visible)}
                    disabled={formBusy}
                  >
                    {showPassword ? '隐藏' : '显示'}
                  </button>
                </div>
                {hasFieldError('password') && (
                  <p className="field-help field-help--error">{webdavFieldErrors.password}</p>
                )}
              </div>
            </div>

            <div className="field">
              <label className="field-label" htmlFor="webdav-read-url">
                Clash 读取地址
              </label>
              <input
                id="webdav-read-url"
                className={fieldClass('readUrl')}
                type="url"
                inputMode="url"
                aria-label="Clash 读取地址"
                aria-invalid={hasFieldError('readUrl') || undefined}
                value={webdavForm.readUrl}
                placeholder="https://openlist.example.com/p/clash-override/global_script.js"
                autoComplete="url"
                spellCheck={false}
                disabled={formBusy}
                onChange={(event) => updateWebdavForm({ readUrl: event.target.value })}
              />
              <p className={`field-help${hasFieldError('readUrl') ? ' field-help--error' : ''}`}>
                {webdavFieldErrors.readUrl ||
                  '必须免登录、长期有效，并直接返回脚本原文；不要填登录页或需要密码的分享页。'}
              </p>
            </div>

            <div className="form-foot-row">
              <span className="status-line">
                <span
                  className={`dot dot--${formBusy ? 'warning' : webdavError ? 'danger' : webdav ? 'accent' : 'muted'}`}
                  aria-hidden="true"
                />
                {formBusy
                  ? '正在测试并发布…'
                  : webdavError
                    ? '连接未通过，请修正后重试'
                    : webdav
                      ? `已连接 · ${status.label}`
                      : '尚未测试连接'}
              </span>
              <div className="row gap-8 wrap align-center">
                <button type="button" className="link-btn" onClick={() => setGuideOpen(true)}>
                  查看填写示例 ↗
                </button>
                <button
                  type="submit"
                  className="btn btn--gold"
                  disabled={formBusy}
                >
                  {formBusy && <span className="spinner spinner--dark" aria-hidden="true" />}
                  {submitLabel}
                </button>
              </div>
            </div>
          </form>
        </section>

        <div className="webdav-info-grid">
          <section className="card check-card" aria-labelledby="checklist-title">
            <h2 id="checklist-title" className="card-title-sm">
              连接前检查
            </h2>
            <ul className="check-list-simple">
              <li>
                <span className="check-bullet" aria-hidden="true">
                  ✓
                </span>
                WebDAV 允许浏览器跨域 PUT，或已配置反向代理
              </li>
              <li>
                <span className="check-bullet" aria-hidden="true">
                  ✓
                </span>
                读取地址直接返回脚本原文
              </li>
              <li>
                <span className="check-bullet" aria-hidden="true">
                  ✓
                </span>
                凭据仅保存在当前浏览器
              </li>
            </ul>
          </section>
          <section className="card check-card" aria-labelledby="clash-help-title">
            <h2 id="clash-help-title" className="card-title-sm">
              在 Clash 中填写
            </h2>
            <div className="clash-help-row">
              <strong>Clash Verge Rev</strong>
              <span className="muted small">设置 → 配置 → 全局扩展脚本 → 导入在线地址</span>
            </div>
            <div className="clash-help-row">
              <strong>Mihomo Party</strong>
              <span className="muted small">覆写 → 脚本覆写 → 填入在线地址</span>
            </div>
          </section>
        </div>
      </div>
    )
  }

  function renderSection() {
    switch (activeSection) {
      case 'runtime':
        return renderRuntime()
      case 'sites':
        return renderSites()
      case 'regions':
        return renderRegions()
      case 'rules':
        return renderRules()
      case 'ruleSets':
        return renderRuleSets()
      case 'presets':
        return renderPresets()
      case 'webdav':
        return renderWebdav()
      default:
        return renderOverview()
    }
  }

  function renderDock() {
    const status = webdavStatus
    return (
      <aside
        className="output-dock"
        id="script-preview-drawer"
        aria-label="脚本预览"
      >
        <div className="dock-head">
          <p className="eyebrow eyebrow--gold">OUTPUT</p>
          <div className="row gap-8 align-center">
            <Tag tone="dark">已生成</Tag>
            <button
              type="button"
              className="icon-btn icon-btn--dark"
              aria-label="关闭预览"
              onClick={() => setIsPreviewOpen(false)}
            >
              <IconChevronRight size={16} />
            </button>
          </div>
        </div>
        <div className="dock-title">
          <h2 className="display-heading">global_script.js</h2>
          <p>Clash Verge Rev / Mihomo Party</p>
        </div>
        <div className="dock-metrics">
          <div className="dock-size-line">
            <strong>{formatBytes(scriptSize)}</strong>
            <span>普通版</span>
          </div>
          <button
            type="button"
            className="dock-compression"
            aria-label="下载预览压缩版"
            disabled={isMinifying}
            onClick={() => void handleDownloadMinified()}
          >
            {isMinifying
              ? '正在压缩脚本…'
              : minifiedStats
                ? `压缩版 ${formatBytes(minifiedStats.size)} · 减少 ${minifiedStats.reduction.toFixed(1)}% · 下载 ↓`
                : '计算压缩大小… · 下载压缩版 ↓'}
          </button>
        </div>
        <pre className="dock-code" data-testid="script-preview">
          <code>{highlightCode(script)}</code>
        </pre>
        <button
          type="button"
          className="dock-status"
          onClick={() => handleSectionSelect('webdav')}
        >
          <span className={`dot dot--${status.tone === 'success' ? 'success' : status.tone === 'danger' ? 'danger' : status.tone === 'warning' ? 'warning' : 'focus'}`} aria-hidden="true" />
          <span className="dock-status-copy">
            <strong>{status.title}</strong>
            <span>{status.description}</span>
          </span>
          <span className="dock-status-link">{status.linkLabel}</span>
        </button>
        <div className="dock-spacer" />
        <div className="dock-actions">
          <button
            type="button"
            className="btn btn--gold btn--block dock-cta"
            onClick={() => void handleDockPublish()}
            disabled={webdavBusy}
            aria-label={
              activeSection === 'webdav' ? '在脚本预览中测试并发布' : webdavCtaLabel
            }
          >
            {webdavBusy && <span className="spinner spinner--dark" aria-hidden="true" />}
            <span>{webdavCtaLabel}</span>
            {!webdavBusy && <IconArrowRight size={16} />}
          </button>
          <div className="dock-secondary-row">
            <button
              type="button"
              className="btn btn--dark-outline"
              aria-label="复制预览脚本"
              onClick={() => void handleCopyScript()}
            >
              复制脚本
            </button>
            <button
              type="button"
              className="btn btn--dark-outline"
              aria-label="下载预览脚本"
              onClick={handleDownloadScript}
            >
              下载
            </button>
          </div>
        </div>
        <div className="dock-foot">
          <span>LOCAL ONLY</span>
          <span>Clash Override</span>
        </div>
      </aside>
    )
  }

  const sidebarActive = activeSection

  return (
    <div className="app-frame">
      <aside className="sidebar" aria-label="工作台侧栏">
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            CO
          </span>
          <div>
            <strong>Clash Override</strong>
            <span>LOCAL SCRIPT STUDIO</span>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="配置分组">
          {navGroups.map((group) => (
            <div className="nav-group" key={group.title}>
              <span className="nav-group-title">{group.title}</span>
              <div className="nav-group-items">
                {group.ids.map((id) => {
                  const section = sections.find((item) => item.id === id)!
                  const active = sidebarActive === id
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`nav-item${active ? ' is-active' : ''}`}
                      aria-label={section.label}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => handleSectionSelect(id)}
                    >
                      <span className="nav-item-main">
                        <span className="dot nav-dot" aria-hidden="true" />
                        <span>{section.label}</span>
                      </span>
                      {navBadges[id] !== undefined && (
                        <span className="nav-badge" aria-hidden="true">
                          {navBadges[id]}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="repo-block">
          <span className="repo-eyebrow">PROJECT REPO</span>
          <span className="repo-pill">Adsryen/clash-override</span>
          <div className="repo-links">
            <a href="https://github.com/Adsryen/clash-override" target="_blank" rel="noreferrer">
              查看 GitHub 仓库
              <span aria-hidden="true"> ↗</span>
            </a>
            <a
              className="repo-link--star"
              href="https://github.com/Adsryen/clash-override"
              target="_blank"
              rel="noreferrer"
            >
              给项目点 Star
              <span aria-hidden="true"> ↗</span>
            </a>
            <a
              href="https://github.com/Adsryen/clash-override/pulls"
              target="_blank"
              rel="noreferrer"
            >
              欢迎提交 PR，一起改进这个项目
              <span aria-hidden="true"> ↗</span>
            </a>
          </div>
        </div>

        <div className="privacy-card">
          <span className="privacy-eyebrow">
            <span className="dot dot--focus" aria-hidden="true" />
            PRIVACY
          </span>
          <strong>仅保存在此浏览器</strong>
          <span className="privacy-copy">配置、预设与凭据不会上传到我们的服务器。</span>
          <span className="privacy-note">
            访问计数使用 Abacus，仅统计页面访问人次，不读取配置、预设或凭据。
          </span>
        </div>
      </aside>

      <div className="mobile-topbar">
        <div className="mobile-brand">
          <span className="brand-mark brand-mark--small" aria-hidden="true">
            CO
          </span>
          <span>Clash Override</span>
        </div>
        <label className="mobile-nav-select">
          <span className="sr-only">切换配置分组</span>
          <select
            aria-label="切换配置分组"
            value={activeSection}
            onChange={(event) => handleSectionSelect(event.target.value as WorkbenchSection)}
          >
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <main className="app-main">
        <div className={`workspace-layout${isPreviewOpen ? ' preview-open' : ''}`}>
          <div className="workspace-main">
            <div className="utility-bar">
              <span className="breadcrumb">
                WORKBENCH / {activeSectionDef.crumb}
              </span>
              <div className="utility-cluster">
                <span className="saved-state">
                  <span className="dot dot--accent" aria-hidden="true" />
                  已保存到本机
                </span>
                <span className="utility-divider" aria-hidden="true" />
                <div className="file-menu-wrap" ref={fileMenuRef}>
                  <button
                    type="button"
                    className="utility-button"
                    aria-label="文件操作"
                    aria-haspopup="menu"
                    aria-expanded={isFileMenuOpen}
                    onClick={() => setIsFileMenuOpen((open) => !open)}
                  >
                    导入 / 导出
                  </button>
                  {isFileMenuOpen && (
                    <div className="file-menu" role="menu" aria-label="文件操作菜单">
                      <button
                        type="button"
                        role="menuitem"
                        className="file-menu-item"
                        onClick={() => {
                          setIsFileMenuOpen(false)
                          document.getElementById('config-import')?.click()
                        }}
                      >
                        导入配置
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="file-menu-item"
                        onClick={() => {
                          setIsFileMenuOpen(false)
                          document.getElementById('script-import')?.click()
                        }}
                      >
                        导入脚本
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="file-menu-item"
                        onClick={handleConfigExport}
                      >
                        导出配置
                      </button>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="utility-button"
                  aria-label="恢复默认"
                  onClick={askReset}
                >
                  恢复默认
                </button>
                <button
                  type="button"
                  className="preview-pill"
                  aria-label={isPreviewOpen ? '收起脚本预览' : '打开脚本预览'}
                  aria-expanded={isPreviewOpen}
                  aria-controls="script-preview-drawer"
                  onClick={() => setIsPreviewOpen((open) => !open)}
                >
                  <span>脚本预览</span>
                  <span className="dot dot--focus" aria-hidden="true" />
                  <span className="preview-pill-size">{formatBytes(scriptSize)}</span>
                </button>
                <span className="sr-only" data-testid="compression-summary" aria-label="脚本大小">
                  普通版 {formatBytes(scriptSize)}
                  {minifiedStats && (
                    <>
                      {' '}压缩版 {formatBytes(minifiedStats.size)} 减少 {minifiedStats.reduction.toFixed(1)}%
                    </>
                  )}
                </span>
              </div>
            </div>

            <header className="page-header">
              <div className="stack gap-3">
                <p className="page-eyebrow">{activeSectionDef.eyebrow}</p>
                <h1 className="page-title">{activeSectionDef.label}</h1>
                <p className="page-description">{activeSectionDef.description}</p>
              </div>
              {pageTag && <div className="page-header-tag">{pageTag}</div>}
            </header>

            <input
              id="config-import"
              className="sr-only"
              aria-label="导入配置"
              type="file"
              accept=".json,application/json"
              onChange={(event) => void handleConfigImport(event)}
            />
            <input
              id="script-import"
              className="sr-only"
              aria-label="导入生成器脚本"
              type="file"
              accept=".js,text/javascript"
              onChange={(event) => void handleImport(event)}
            />

            <div className="page-content">{renderSection()}</div>
          </div>

          {isPreviewOpen && (
            <div
              className="preview-backdrop"
              aria-hidden="true"
              onClick={() => setIsPreviewOpen(false)}
            />
          )}
          <div className="workspace-side">
            {isPreviewOpen ? (
              renderDock()
            ) : (
              <button
                type="button"
                className="output-rail"
                aria-label="展开脚本预览"
                onClick={() => setIsPreviewOpen(true)}
              >
                <span className="rail-button" aria-hidden="true">
                  <IconChevronLeft size={16} />
                </span>
                <span className="rail-label" aria-hidden="true">
                  脚本
                  <br />
                  预览
                </span>
                <span className="dot dot--focus" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </main>

      {toast && (
        <div
          className={`toast toast--${toast.kind}`}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <span className="toast-mark" aria-hidden="true">
            {toast.kind === 'success' ? '✓' : toast.kind === 'error' ? '!' : toast.kind === 'warning' ? '!' : 'i'}
          </span>
          <span className="toast-message">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                const action = toast.onAction
                setToast(null)
                action?.()
              }}
            >
              {toast.kind === 'success' && toast.actionLabel === '撤销' && <IconUndo size={13} />}
              {toast.actionLabel}
            </button>
          )}
          <button
            type="button"
            className="toast-close"
            aria-label="关闭提示"
            onClick={() => setToast(null)}
          >
            <IconClose size={14} />
          </button>
        </div>
      )}

      {confirmDialog && (
        <Modal
          title={confirmDialog.title}
          onClose={() => setConfirmDialog(null)}
          footer={
            <>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={() => setConfirmDialog(null)}
              >
                {confirmDialog.cancelLabel}
              </button>
              <button
                type="button"
                className={`btn ${confirmDialog.tone === 'danger' ? 'btn--danger-solid' : 'btn--primary'}`}
                onClick={() => {
                  const action = confirmDialog.onConfirm
                  setConfirmDialog(null)
                  action()
                }}
              >
                {confirmDialog.confirmLabel}
              </button>
            </>
          }
        >
          <p className="modal-copy">{confirmDialog.message}</p>
          {confirmDialog.detail && <p className="modal-detail">{confirmDialog.detail}</p>}
        </Modal>
      )}

      {guideOpen && (
        <Modal
          title="OpenList / WebDAV 接入指南"
          onClose={() => setGuideOpen(false)}
          className="modal-card--wide"
          footer={
            <button type="button" className="btn btn--primary" onClick={() => setGuideOpen(false)}>
              知道了
            </button>
          }
        >
          <div className="guide-content">
            <section>
              <h3>推荐方案：OpenList</h3>
              <p>
                OpenList 是一个开源的的文件列表程序，自带 WebDAV 与多种存储后端。如果你已经部署了
                OpenList，可以直接使用它；也可以换成任何支持 WebDAV 与公开直链的服务。
              </p>
            </section>
            <section>
              <h3>需要分开的两个地址</h3>
              <div className="guide-address-grid">
                <div>
                  <span className="field-label">WebDAV 上传地址</span>
                  <code>https://openlist.example.com/dav/clash-override/global_script.js</code>
                  <p className="muted small">给生成器使用，需要用户名和应用密码；发布时覆盖同一个文件。</p>
                </div>
                <div>
                  <span className="field-label">Clash 读取地址</span>
                  <code>https://openlist.example.com/p/clash-override/global_script.js</code>
                  <p className="muted small">给 Clash 使用，必须免登录、长期有效，并直接返回脚本原文。</p>
                </div>
              </div>
            </section>
            <section>
              <h3>读取地址必须满足</h3>
              <ul className="guide-list">
                <li>直接返回生成的 <code>global_script.js</code> 原文，而不是网页。</li>
                <li>不要打开登录页、需要密码的分享页或会过期的签名链接。</li>
                <li>用随机文件名降低被猜中的概率；公开链接本身就是访问凭证。</li>
              </ul>
            </section>
            <section>
              <h3>浏览器跨域（CORS）</h3>
              <p className="muted small">
                Cloudflare / GitHub Pages 页面直接向 WebDAV 发起 PUT，需要服务端或反向代理允许以下跨域头，并让
                OPTIONS 预检免认证返回成功：
              </p>
              <pre className="guide-code">
{`Access-Control-Allow-Origin: https://adsryen.github.io
Access-Control-Allow-Methods: GET, PUT, OPTIONS
Access-Control-Allow-Headers: Authorization, Content-Type`}
              </pre>
            </section>
            <section>
              <h3>隐私与凭据</h3>
              <p>
                配置、预设与 WebDAV 凭据只保存在当前浏览器，不会上传到我们的服务器；只有点击“发布”时，生成的
                脚本才会直接写入你的 WebDAV。建议使用应用密码或专用账号，不要使用管理员主密码。
              </p>
            </section>
          </div>
        </Modal>
      )}
    </div>
  )
}

export default App
