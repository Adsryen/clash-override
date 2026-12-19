import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { defaultGeneratorConfig } from './domain/config'
import { serializeConfigFile } from './domain/config-file'
import { renderScript } from './domain/script'
import { generatorWorkspaceStorageKey } from './domain/storage'
import { resetVisitCounterForTests } from './domain/visit-counter'
import { webdavStorageKey } from './domain/webdav'

const createObjectUrl = vi.fn(() => 'blob:generated-script')
const revokeObjectUrl = vi.fn()
const anchorClick = vi.fn()

const uploadUrl = 'https://openlist.example.com/dav/clash-override/global_script.js'
const readUrl = 'https://openlist.example.com/p/clash-override/global_script.js'

function createTextFile(source: string, name: string): File {
  const file = new File([source], name, { type: 'text/javascript' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(source) })
  return file
}

function createJsonFile(source: string, name: string): File {
  const file = new File([source], name, { type: 'application/json' })
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(source) })
  return file
}

function openPreview() {
  fireEvent.click(screen.getByRole('button', { name: '打开脚本预览' }))
}

async function chooseOption(
  user: ReturnType<typeof userEvent.setup>,
  comboName: string,
  optionPattern: RegExp,
) {
  await user.click(screen.getByRole('combobox', { name: comboName }))
  await user.click(await screen.findByRole('option', { name: optionPattern }))
}

async function fillWebdavForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('WebDAV 上传地址'), uploadUrl)
  await user.type(screen.getByLabelText('用户名'), 'publisher')
  await user.type(screen.getByLabelText('应用密码'), 'app-password')
  await user.type(screen.getByLabelText('Clash 读取地址'), readUrl)
}

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    resetVisitCounterForTests()
    createObjectUrl.mockClear()
    revokeObjectUrl.mockClear()
    anchorClick.mockClear()
    Object.assign(URL, { createObjectURL: createObjectUrl, revokeObjectURL: revokeObjectUrl })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(anchorClick)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    })
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('abacus.jasoncameron.dev')) {
          return new Response(JSON.stringify({ value: 1024 }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        throw new TypeError(`Unexpected fetch: ${String(input)}`)
      }),
    )
  })

  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('links back to the source repository and star page', () => {
    render(<App />)

    const repositoryUrl = 'https://github.com/Adsryen/clash-override'
    expect(screen.getByRole('link', { name: '查看 GitHub 仓库' })).toHaveAttribute('href', repositoryUrl)
    expect(screen.getByRole('link', { name: '给项目点 Star' })).toHaveAttribute('href', repositoryUrl)
    expect(screen.getByRole('link', { name: '欢迎提交 PR，一起改进这个项目' })).toHaveAttribute(
      'href',
      `${repositoryUrl}/pulls`,
    )
  })

  it('renders the V2 overview with real counts and section badges', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: '概览', level: 1 })).toBeVisible()
    expect(screen.getByText('你的脚本已就绪')).toBeVisible()
    expect(screen.getByText('启用分流')).toBeVisible()
    expect(screen.getByText('规则总数')).toBeVisible()
    expect(screen.queryByText('自定义规则')).not.toBeInTheDocument()
    expect(screen.getByText('OpenList')).toBeVisible()
    expect(screen.getAllByText('仅保存在此浏览器').length).toBeGreaterThan(0)

    const navigation = within(screen.getByRole('navigation', { name: '配置分组' }))
    expect(navigation.getByRole('button', { name: '站点分流' })).toHaveTextContent('11')
    expect(navigation.getByRole('button', { name: '地区偏好' })).toHaveTextContent('4')
    expect(navigation.getByRole('button', { name: '规则' })).toHaveTextContent('6')
    expect(navigation.getByRole('button', { name: '规则集' })).toHaveTextContent('1')
  })

  it('shows the cumulative visit count from the external counter', async () => {
    render(<App />)

    await waitFor(() => expect(screen.getByTestId('visit-count')).toHaveTextContent('1,024'))
    expect(screen.getByTestId('visit-count')).toHaveTextContent('累计访问 1,024 人次')
    expect(screen.getByTestId('visit-count').getAttribute('title')).toContain('Abacus')
  })

  it('updates the generated preview when a service switch changes', async () => {
    const user = userEvent.setup()
    render(<App />)
    openPreview()

    await user.click(screen.getByRole('button', { name: '站点分流' }))
    await user.click(screen.getByRole('checkbox', { name: 'YouTube' }))

    expect(screen.getByTestId('script-preview')).toHaveTextContent('"youtube":false')
  })

  it('supports group quick actions with undo feedback', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '站点分流' }))
    expect(screen.getByRole('checkbox', { name: 'Apple' })).toBeChecked()
    await user.click(screen.getByRole('button', { name: '清空基础服务' }))

    expect(screen.getByRole('checkbox', { name: 'Apple' })).not.toBeChecked()
    const toast = screen.getByRole('status')
    expect(toast).toHaveTextContent('已将「基础服务」7 项全部关闭')
    await user.click(within(toast).getByRole('button', { name: '撤销' }))
    expect(screen.getByRole('checkbox', { name: 'Apple' })).toBeChecked()
    expect(screen.getByRole('status')).toHaveTextContent('已撤销刚才的分组操作')
  })

  it('imports a generator script and rejects unrelated JavaScript', async () => {
    render(<App />)
    openPreview()
    const input = screen.getByLabelText('导入生成器脚本')
    const importedConfig = {
      ...defaultGeneratorConfig,
      ruleOptions: { ...defaultGeneratorConfig.ruleOptions, youtube: false },
    }

    fireEvent.change(input, {
      target: { files: [createTextFile(renderScript(importedConfig), 'global_script.js')] },
    })
    await waitFor(() => expect(screen.getByTestId('script-preview')).toHaveTextContent('"youtube":false'))

    fireEvent.change(input, { target: { files: [createTextFile('const enable = true', 'manual.js')] } })
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('not created by this generator'))
  })

  it('imports a configuration file and restores selected options', async () => {
    render(<App />)
    openPreview()
    const input = screen.getByLabelText('导入配置')
    const config = {
      ...defaultGeneratorConfig,
      ruleOptions: { ...defaultGeneratorConfig.ruleOptions, youtube: false },
    }

    fireEvent.change(input, {
      target: { files: [createJsonFile(serializeConfigFile(config), 'config.json')] },
    })
    await waitFor(() => expect(screen.getByTestId('script-preview')).toHaveTextContent('"youtube":false'))
    expect(screen.getByRole('status')).toHaveTextContent('已导入配置 config.json')
  })

  it('opens the file menu and exports the current configuration', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '文件操作' }))
    expect(screen.getByRole('menuitem', { name: '导入配置' })).toBeVisible()
    expect(screen.getByRole('menuitem', { name: '导入脚本' })).toBeVisible()
    await user.click(screen.getByRole('menuitem', { name: '导出配置' }))

    expect(anchorClick).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('配置已导出')
  })

  it('adds, edits, and deletes a custom rule with inline validation and a confirmation dialog', async () => {
    const user = userEvent.setup()
    render(<App />)
    openPreview()

    await user.click(screen.getByRole('button', { name: /^规则$/ }))
    const nameInput = screen.getByRole('textbox', { name: '规则名称' })
    const addButton = screen.getByRole('button', { name: '添加规则' })
    expect(addButton).toBeDisabled()

    await user.type(nameInput, '1bad_name')
    expect(screen.getByText('规则名称必须以英文字母开头，只能包含英文字母、数字和连字符')).toBeVisible()
    expect(addButton).toBeDisabled()

    await user.clear(nameInput)
    await user.type(nameInput, 'direct')
    expect(screen.getByText('规则名称已存在，请更换名称')).toBeVisible()
    expect(addButton).toBeDisabled()

    await user.clear(nameInput)
    await user.type(nameInput, 'gamingSites')
    expect(addButton).toBeEnabled()
    await user.click(addButton)

    const suffixInput = screen.getByRole('textbox', { name: '域名后缀 gamingSites' })
    await user.type(suffixInput, 'example.com')
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"gamingSites"')
    expect(screen.getByTestId('script-preview')).toHaveTextContent('example.com')

    await user.click(screen.getByRole('button', { name: '删除规则 gamingSites' }))
    let dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('确定删除规则 gamingSites 吗')
    await user.click(within(dialog).getByRole('button', { name: '保留规则' }))
    expect(screen.getByRole('button', { name: '删除规则 gamingSites' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: '删除规则 gamingSites' }))
    dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '删除规则' }))

    expect(screen.queryByRole('button', { name: '删除规则 gamingSites' })).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('已删除规则 gamingSites')
    expect(screen.getByTestId('script-preview')).not.toHaveTextContent('"gamingSites"')
  })

  it('edits built-in rule targets and disables and restores a built-in rule', async () => {
    const user = userEvent.setup()
    render(<App />)
    openPreview()

    await user.click(screen.getByRole('button', { name: /^规则$/ }))
    await user.click(screen.getByRole('button', { name: '编辑规则 direct' }))
    const targetInput = screen.getByRole('textbox', { name: '规则目标 direct' })
    expect(targetInput).toHaveValue('DIRECT')

    await user.clear(targetInput)
    await user.type(targetInput, '自定义直连')
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"target":"自定义直连"')

    await user.click(screen.getByRole('button', { name: '禁用内置规则 direct' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('禁用后，direct 会从生成脚本的规则中移除')
    await user.click(within(dialog).getByRole('button', { name: '禁用内置规则' }))

    expect(screen.getByRole('button', { name: '恢复内置规则 direct' })).toBeVisible()
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"removedBuiltInRules":["direct"]')
    await user.click(screen.getByRole('button', { name: '恢复内置规则 direct' }))
    expect(screen.getByRole('status')).toHaveTextContent('已恢复内置规则 direct')
  })

  it('creates, edits, and removes a custom rule set with impact feedback', async () => {
    const user = userEvent.setup()
    render(<App />)
    openPreview()

    await user.click(screen.getByRole('button', { name: /^规则集$/ }))
    await user.type(screen.getByRole('textbox', { name: '规则集名称' }), 'gaming')
    await user.click(screen.getByRole('button', { name: '添加规则集' }))
    expect(screen.getByRole('textbox', { name: '规则集地址 gaming' })).toHaveValue('https://example.com/rules.list')

    const urlInput = screen.getByRole('textbox', { name: '规则集地址 gaming' })
    await user.clear(urlInput)
    await user.type(urlInput, 'https://example.com/gaming.list')
    await chooseOption(user, '规则集行为 gaming', /domain/)
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"behavior":"domain"')
    expect(screen.getByTestId('script-preview')).toHaveTextContent('https://example.com/gaming.list')

    await user.click(screen.getByRole('button', { name: /^规则$/ }))
    await user.type(screen.getByRole('textbox', { name: '规则名称' }), 'gamingSites')
    await user.click(screen.getByRole('button', { name: '添加规则' }))
    await user.click(screen.getByRole('checkbox', { name: '规则集 gaming gamingSites' }))
    expect(screen.getByRole('checkbox', { name: '规则集 gaming gamingSites' })).toBeChecked()
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"ruleSets":["gaming"]')

    await user.click(screen.getByRole('button', { name: /^规则集$/ }))
    await user.click(screen.getByRole('button', { name: '删除规则集 gaming' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('gamingSites')
    expect(dialog).toHaveTextContent('将从 1 条规则中移除对 gaming 的引用')
    await user.click(within(dialog).getByRole('button', { name: '删除规则集' }))

    expect(screen.getByRole('status')).toHaveTextContent('已删除规则集 gaming，并从 1 条规则中移除引用')
    expect(screen.getByTestId('script-preview')).not.toHaveTextContent('"ruleSets":["gaming"]')
  })

  it('disables and restores a built-in rule set', async () => {
    const user = userEvent.setup()
    render(<App />)
    openPreview()

    await user.click(screen.getByRole('button', { name: /^规则集$/ }))
    await user.click(screen.getByRole('button', { name: '禁用规则集 applications' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('将从 1 条规则中移除对 applications 的引用')
    await user.click(within(dialog).getByRole('button', { name: '禁用内置规则集' }))

    expect(screen.getByRole('button', { name: '恢复内置规则集 applications' })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent('已禁用内置规则集 applications')
    await user.click(screen.getByRole('button', { name: '恢复内置规则集 applications' }))
    expect(screen.getByRole('status')).toHaveTextContent('已恢复内置规则集 applications')
  })

  it('groups region controls with region preferences and shows a read-only source list', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '运行方式' }))
    expect(screen.queryByRole('checkbox', { name: '自动识别地区节点' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '地区偏好' }))
    expect(screen.getByText('地区网站 → 订阅节点 → 专用策略组')).toBeVisible()
    expect(screen.getByText('HK香港')).toBeVisible()
    expect(screen.getByText('AR阿根廷')).toBeVisible()
    expect(screen.getByRole('checkbox', { name: '自动识别地区节点' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: '过滤高倍率节点' })).toBeChecked()

    await user.click(screen.getByRole('button', { name: '收起列表 ▴' }))
    expect(screen.getByRole('button', { name: '展开列表 ▾' })).toBeVisible()
    expect(screen.queryByText('HK香港')).not.toBeInTheDocument()

    openPreview()
    await user.click(screen.getByText('自动识别地区节点'))
    expect(screen.getByRole('checkbox', { name: '自动识别地区节点' })).not.toBeChecked()
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"autoDetect":false')
    expect(screen.getByText('地区识别已关闭：4 个已启用的地区网站分组不会匹配地区节点，将使用默认节点。')).toBeVisible()

    await user.click(screen.getByText('过滤高倍率节点'))
    expect(screen.getByRole('checkbox', { name: '过滤高倍率节点' })).not.toBeChecked()
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"excludeHighPercentage":false')
  })

  it('switches runtime modes and resets only after a confirmation dialog', async () => {
    const user = userEvent.setup()
    render(<App />)
    openPreview()

    await user.click(screen.getByRole('button', { name: '运行方式' }))
    await user.click(screen.getByRole('checkbox', { name: '自动测速' }))
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"enableUrltest":true')

    await user.click(screen.getByRole('button', { name: '恢复默认' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('当前配置会被默认配置覆盖')
    await user.click(within(dialog).getByRole('button', { name: '恢复默认' }))
    expect(screen.getByTestId('script-preview')).toHaveTextContent('"enableUrltest":false')
    expect(screen.getByRole('status')).toHaveTextContent('已恢复默认配置')
  })

  it('preserves legacy content overrides while hiding their editor', () => {
    const draft = {
      ...defaultGeneratorConfig,
      contentOverrides: {
        rules: { add: ['DOMAIN-SUFFIX,legacy.example,DIRECT'], remove: [] },
        ruleProviders: { add: {}, remove: [] },
        proxyGroups: { add: [], remove: [] },
      },
    }
    localStorage.setItem(generatorWorkspaceStorageKey, JSON.stringify({ version: 1, draft, recentScript: null, presets: [] }))
    render(<App />)
    openPreview()

    expect(screen.getByTestId('script-preview')).toHaveTextContent('legacy.example')
    expect(screen.queryByRole('button', { name: '脚本内容' })).not.toBeInTheDocument()
    expect(screen.queryByText('内容变更')).not.toBeInTheDocument()
  })

  it('saves, selects, and reloads a named preset through the custom dropdown', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '站点分流' }))
    await user.click(screen.getByRole('checkbox', { name: 'YouTube' }))
    await user.click(screen.getByRole('button', { name: '本地预设' }))

    const saveButton = screen.getByRole('button', { name: '保存预设' })
    expect(saveButton).toBeDisabled()
    await user.type(screen.getByLabelText('预设名称'), 'No YouTube')
    expect(saveButton).toBeEnabled()
    await user.click(saveButton)
    expect(screen.getByRole('status')).toHaveTextContent('预设已保存')
    expect(screen.getAllByText('No YouTube').length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: '站点分流' }))
    await user.click(screen.getByRole('checkbox', { name: 'YouTube' }))
    await user.click(screen.getByRole('button', { name: '本地预设' }))
    await chooseOption(user, '已保存预设', /No YouTube/)
    await user.click(screen.getByRole('button', { name: '加载预设' }))
    expect(screen.getByRole('status')).toHaveTextContent('已加载 No YouTube')

    await user.click(screen.getByRole('button', { name: '站点分流' }))
    expect(screen.getByRole('checkbox', { name: 'YouTube' })).not.toBeChecked()
  })

  it('confirms preset overwrite and delete actions without using window.confirm', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '本地预设' }))
    const presetInput = screen.getByLabelText('预设名称')
    await user.type(presetInput, 'Family')
    await user.click(screen.getByRole('button', { name: '保存预设' }))
    await user.clear(presetInput)
    await user.type(presetInput, 'Family')
    await user.click(screen.getByRole('button', { name: '保存预设' }))

    let dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('已存在同名预设「Family」')
    await user.click(within(dialog).getByRole('button', { name: '用当前配置覆盖' }))
    expect(screen.getByRole('status')).toHaveTextContent('已覆盖预设「Family」')

    await user.click(screen.getByRole('button', { name: '删除预设' }))
    dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('确定删除预设「Family」吗')
    await user.click(within(dialog).getByRole('button', { name: '删除预设' }))
    expect(screen.getByRole('status')).toHaveTextContent('预设已删除')
    expect(screen.getByText('还没有保存预设')).toBeVisible()
  })

  it('selects a saved preset by clicking its list row and then loads it', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: '本地预设' }))
    const presetInput = screen.getByLabelText('预设名称')
    await user.type(presetInput, 'First')
    await user.click(screen.getByRole('button', { name: '保存预设' }))
    await user.type(presetInput, 'Second')
    await user.click(screen.getByRole('button', { name: '保存预设' }))

    const firstRow = screen.getByRole('button', { name: /^First/ })
    expect(firstRow).toHaveAttribute('aria-pressed', 'false')
    await user.click(firstRow)
    expect(firstRow).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: '加载预设' }))
    expect(screen.getByRole('status')).toHaveTextContent('已加载 First')
  })

  it('copies, downloads, and compresses the current generated script', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    render(<App />)
    openPreview()

    await user.click(screen.getByRole('button', { name: '复制预览脚本' }))
    await user.click(screen.getByRole('button', { name: '下载预览脚本' }))
    await user.click(screen.getByRole('button', { name: '下载预览压缩版' }))

    await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(2))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('@clash-override-generator:'))
    await waitFor(() => expect(screen.getByTestId('compression-summary')).toHaveTextContent('压缩版'))
  })

  it('opens and closes the script preview drawer and starts closed', async () => {
    const user = userEvent.setup()
    render(<App />)

    expect(screen.queryByTestId('script-preview')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '打开脚本预览' }))
    expect(screen.getByTestId('script-preview')).toBeVisible()
    await user.click(screen.getByRole('button', { name: '关闭预览' }))
    expect(screen.queryByTestId('script-preview')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '打开脚本预览' })).toBeVisible()
  })

  it('uses the rules view from the mobile configuration selector', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.selectOptions(screen.getByRole('combobox', { name: '切换配置分组' }), 'rules')
    expect(screen.getByRole('heading', { name: '规则', level: 1 })).toBeVisible()
  })

  it('opens the OpenList guide from the WebDAV page', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'WebDAV 外链' }))
    await user.click(screen.getByRole('button', { name: '查看接入指南 ↗' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Clash 读取地址')
    expect(dialog).toHaveTextContent('Access-Control-Allow-Methods: GET, PUT, OPTIONS')
    await user.click(within(dialog).getByRole('button', { name: '知道了' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('tests and publishes the script to WebDAV and persists the connection', async () => {
    const user = userEvent.setup()
    const script = renderScript(defaultGeneratorConfig)
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      if (String(input).includes('abacus.jasoncameron.dev')) {
        return new Response(JSON.stringify({ value: 1024 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (init.method === 'PUT') return new Response(null, { status: 201 })
      return new Response(script, {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'WebDAV 外链' }))
    await fillWebdavForm(user)
    await user.click(screen.getByRole('button', { name: '测试并发布' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('连接成功'))
    const davCalls = fetchMock.mock.calls.filter(([input]) =>
      String(input).startsWith('https://openlist.example.com'),
    )
    expect(davCalls).toHaveLength(2)
    expect(davCalls[0][1]).toMatchObject({ method: 'PUT', body: script })
    expect(davCalls[1][0]).toBe(readUrl)
    expect(screen.getByText('已连接并已发布')).toBeVisible()
    expect(screen.getByText(readUrl)).toBeVisible()
    expect(JSON.parse(localStorage.getItem(webdavStorageKey) ?? '{}')).toMatchObject({
      uploadUrl,
      username: 'publisher',
      password: 'app-password',
      readUrl,
      autoPublish: false,
    })
  })

  it('shows field-level authentication errors when WebDAV rejects credentials', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input).includes('abacus.jasoncameron.dev')) {
        return new Response(JSON.stringify({ value: 1024 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(null, { status: 401 })
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)

    await user.click(screen.getByRole('button', { name: 'WebDAV 外链' }))
    await fillWebdavForm(user)
    await user.click(screen.getByRole('button', { name: '测试并发布' }))

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('认证失败（401）'))
    expect(
      fetchMock.mock.calls.filter(([input]) =>
        String(input).startsWith('https://openlist.example.com'),
      ),
    ).toHaveLength(1)
    expect(screen.getAllByText(/认证失败（401）/).length).toBeGreaterThan(1)
    expect(localStorage.getItem(webdavStorageKey)).toBeNull()
  })
})
