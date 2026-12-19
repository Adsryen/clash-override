import { expect, test, type Page } from '@playwright/test'

async function clickVisualToggle(page: Page, checkboxName: string): Promise<void> {
  const checkbox = page.getByRole('checkbox', { name: checkboxName, exact: true })
  const before = await checkbox.isChecked()
  const label = checkbox.locator('xpath=ancestor::label[1]')
  const visual = label.locator('.switch, .checkbox, .inline-check-box').first()
  await visual.scrollIntoViewIfNeeded()
  const box = await visual.boundingBox()
  if (!box) throw new Error(`关卡 ${checkboxName} 的可见控件未找到`)
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(checkbox).toHaveJSProperty('checked', !before)
}

test.beforeEach(async ({ page }) => {
  await page.route('https://abacus.jasoncameron.dev/**', async (route) => {
    await route.fulfill({
      status: 200,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ value: 1234 }),
    })
  })
  await page.goto('/clash-override/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
})

test('loads the V2 workbench and manages a built-in source rule', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByRole('heading', { name: '概览', level: 1 })).toBeVisible()
  await expect(page.getByTestId('visit-count')).toContainText('1,234')
  await expect(page.getByRole('button', { name: '脚本内容' })).toHaveCount(0)
  await page.getByRole('button', { name: '规则', exact: true }).click()
  await page.getByRole('button', { name: '打开脚本预览' }).click()

  await page.getByRole('button', { name: '编辑规则 direct' }).click()
  const directTarget = page.getByRole('textbox', { name: '规则目标 direct' })
  await expect(directTarget).toHaveValue('DIRECT')
  await directTarget.fill('自定义直连')
  await expect(page.getByTestId('script-preview')).toContainText('"target":"自定义直连"')

  await page.getByRole('button', { name: '编辑规则 downloadApps' }).click()
  await page.getByRole('button', { name: '禁用内置规则 downloadApps' }).click()
  await page.getByRole('dialog').getByRole('button', { name: '禁用内置规则', exact: true }).click()
  await expect(page.getByRole('button', { name: '恢复内置规则 downloadApps' })).toBeVisible()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '../.github/screenshots/generator-desktop.png' })
})

test('adds a source rule set and links it from a rule', async ({ page }) => {
  await page.getByRole('button', { name: '规则集', exact: true }).click()
  await page.getByRole('textbox', { name: '规则集名称' }).fill('gaming')
  await page.getByRole('button', { name: '添加规则集' }).click()
  await page.getByRole('textbox', { name: '规则集地址 gaming' }).fill('https://example.com/gaming.list')
  await page.getByRole('button', { name: '规则', exact: true }).click()
  await page.getByRole('button', { name: '打开脚本预览' }).click()
  await page.getByRole('textbox', { name: '规则名称' }).fill('gamingSites')
  await page.getByRole('button', { name: '添加规则', exact: true }).click()
  await clickVisualToggle(page, '规则集 gaming gamingSites')

  await expect(page.getByTestId('script-preview')).toContainText('https://example.com/gaming.list')
  await expect(page.getByTestId('script-preview')).toContainText('"ruleSets":["gaming"]')
})

test('keeps source rule changes after a reload and downloads a script', async ({ page }) => {
  await page.getByRole('button', { name: '规则', exact: true }).click()
  await page.getByRole('textbox', { name: '规则名称' }).fill('localSites')
  await page.getByRole('button', { name: '添加规则', exact: true }).click()
  await page.getByRole('textbox', { name: '域名后缀 localSites' }).fill('example.com')
  await page.reload()
  await page.getByRole('button', { name: '规则', exact: true }).click()
  await page.getByRole('button', { name: '编辑规则 localSites' }).click()
  await page.getByRole('button', { name: '打开脚本预览' }).click()
  await expect(page.getByRole('textbox', { name: '域名后缀 localSites' })).toHaveValue('example.com')

  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载预览脚本' }).click()
  expect((await downloadPromise).suggestedFilename()).toBe('global_script.js')
})

test('imports and exports configuration files', async ({ page }) => {
  await page.getByRole('button', { name: '站点分流' }).click()
  const appleToggle = page.getByRole('checkbox', { name: 'Apple' })
  await appleToggle.uncheck()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '文件操作' }).click()
  await page.getByRole('menuitem', { name: '导出配置' }).click()
  const download = await downloadPromise
  const configPath = await download.path()

  await appleToggle.check()
  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '文件操作' }).click()
  await page.getByRole('menuitem', { name: '导入配置' }).click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles(configPath ?? '')
  await expect(appleToggle).not.toBeChecked()
})

test('keeps the preview fixed and uses a themed scrollbar', async ({ page }) => {
  await page.getByRole('button', { name: '打开脚本预览' }).click()
  const metrics = await page.getByTestId('script-preview').evaluate((element) => {
    const styles = getComputedStyle(element)
    return {
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      scrollbarColor: styles.scrollbarColor,
      scrollbarWidth: styles.scrollbarWidth,
    }
  })

  expect(metrics.clientHeight).toBeLessThanOrEqual(724)
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight)
  expect(metrics.scrollbarColor).not.toBe('auto')
  expect(metrics.scrollbarWidth).toBe('thin')
})

test('keeps the source rule management view usable on mobile without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await page.getByRole('combobox', { name: '切换配置分组' }).selectOption('rules')
  await expect(page.getByRole('heading', { name: '规则', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: '打开脚本预览' }).click()
  await expect(page.getByTestId('script-preview')).toBeVisible()

  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.viewport)
  await page.getByRole('button', { name: '关闭预览' }).click()
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: '../.github/screenshots/generator-mobile.png', fullPage: true })

  await page.getByRole('combobox', { name: '切换配置分组' }).selectOption('regions')
  await expect(page.getByRole('heading', { name: '地区偏好', level: 1 })).toBeVisible()
  await clickVisualToggle(page, '自动识别地区节点')
  await expect(page.getByRole('checkbox', { name: '自动识别地区节点' })).not.toBeChecked()
})

test('opens the preview from every entry and routes auxiliary controls', async ({ page }) => {
  await page.getByRole('button', { name: '展开脚本预览' }).click()
  await expect(page.getByTestId('script-preview')).toBeVisible()
  await page.getByRole('button', { name: '关闭预览' }).click()

  await page.getByRole('button', { name: '展开脚本终端' }).click()
  await expect(page.getByTestId('script-preview')).toBeVisible()
  await page.getByRole('button', { name: '关闭预览' }).click()

  await page.getByRole('button', { name: '继续调整配置 →' }).click()
  await expect(page.getByRole('heading', { name: '站点分流', level: 1 })).toBeVisible()
  await page.getByRole('button', { name: '打开脚本预览' }).click()
  await page.getByRole('button', { name: '发布到 WebDAV' }).click()
  await expect(page.getByRole('heading', { name: 'WebDAV 外链', level: 1 })).toBeVisible()
  await expect(page.getByRole('status')).toContainText('请先连接 WebDAV，再发布脚本')
  await page.getByRole('button', { name: '关闭提示' }).click()
  await page.getByRole('button', { name: '关闭预览' }).click()

  await page.getByRole('button', { name: '查看填写示例 ↗' }).click()
  const guide = page.getByRole('dialog')
  await expect(guide).toContainText('OpenList / WebDAV 接入指南')
  await guide.getByRole('button', { name: '知道了' }).click()

  await page.getByRole('button', { name: '规则', exact: true }).click()
  await page.getByRole('button', { name: '编辑规则 direct' }).click()
  await page.getByRole('combobox', { name: '常用策略组 direct' }).click()
  await page.getByRole('option', { name: '日本网站', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '规则目标 direct' })).toHaveValue('日本网站')
  await page.getByRole('button', { name: '收起编辑' }).click()
  await expect(page.getByRole('textbox', { name: '规则目标 direct' })).toHaveCount(0)

  await page.getByRole('button', { name: '管理规则集 →' }).click()
  await expect(page.getByRole('heading', { name: '规则集', level: 1 })).toBeVisible()
})

test('toggles the region detection switches from the visible slider area', async ({ page }) => {
  await page.getByRole('button', { name: '地区偏好' }).click()
  const autoDetect = page.getByRole('checkbox', { name: '自动识别地区节点' })
  await expect(autoDetect).toBeChecked()

  const autoRow = page.locator('.detect-row').first()
  await autoRow.scrollIntoViewIfNeeded()
  const autoBox = await autoRow.boundingBox()
  if (!autoBox) throw new Error('自动识别地区节点行不可见')
  await page.mouse.click(autoBox.x + autoBox.width - 30, autoBox.y + 18)

  await expect(autoDetect).not.toBeChecked()
  await expect(
    page.getByText('地区识别已关闭：4 个已启用的地区网站分组不会匹配地区节点，将使用默认节点。'),
  ).toBeVisible()

  const filterRow = page.locator('.detect-row').nth(1)
  await filterRow.scrollIntoViewIfNeeded()
  const filterBox = await filterRow.boundingBox()
  if (!filterBox) throw new Error('过滤高倍率节点行不可见')
  await page.mouse.click(filterBox.x + filterBox.width - 30, filterBox.y + 18)
  await expect(page.getByRole('checkbox', { name: '过滤高倍率节点' })).not.toBeChecked()
})

test('checks every visible switch and navigation reset with real pointer clicks', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  for (const name of ['启用覆写', '自动测速', 'DNS 覆写']) {
    await clickVisualToggle(page, name)
  }

  await page.getByRole('button', { name: '运行方式', exact: true }).click()
  for (const name of ['启用覆写', '自动测速', 'DNS 覆写']) {
    await clickVisualToggle(page, name)
  }

  await page.getByRole('button', { name: '站点分流', exact: true }).click()
  const siteNames = [
    'Apple', 'Microsoft', 'GitHub', 'Google', 'OpenAI', 'Spotify', 'YouTube',
    '巴哈姆特', 'Netflix', 'TikTok', 'Disney+', 'Pixiv', 'HBO', '哔哩哔哩国际',
    'TVB', 'Hulu', 'Prime Video', 'Telegram', 'LINE', 'WhatsApp', '游戏',
    '分析与跟踪', '广告拦截',
  ]
  for (const name of siteNames) {
    await clickVisualToggle(page, name)
  }

  for (const group of ['基础服务', '流媒体', '通信与游戏', '网络维护']) {
    const clearButton = page.getByRole('button', { name: `清空${group}` })
    if (!(await clearButton.isEnabled())) continue
    await clearButton.click()
    const closeToast = page.getByRole('button', { name: '关闭提示' })
    if (await closeToast.count()) await closeToast.click()
  }
  await expect(page.getByRole('heading', { name: '尚未启用任何站点' })).toBeVisible()
  await page.getByRole('button', { name: '恢复默认 · 启用 11 项' }).click()
  await expect(page.getByRole('checkbox', { name: 'YouTube' })).toBeChecked()
  const closeToast = page.getByRole('button', { name: '关闭提示' })
  if (await closeToast.count()) await closeToast.click()

  await page.getByRole('button', { name: '地区偏好', exact: true }).click()
  for (const name of ['日本网站', '香港网站', '美国网站', '俄罗斯网站', '自动识别地区节点', '过滤高倍率节点']) {
    await clickVisualToggle(page, name)
  }

  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await page.getByRole('button', { name: '规则', exact: true }).click()
  await expect(page.getByRole('heading', { name: '规则', level: 1 })).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test('tests and publishes to a user-owned WebDAV without CORS errors', async ({ page }) => {
  const uploadUrl = 'https://openlist.example.com/dav/clash-override/global_script.js'
  const readUrl = 'https://openlist.example.com/p/clash-override/global_script.js'
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  }

  await page.route('https://openlist.example.com/**', async (route) => {
    const request = route.request()
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: corsHeaders })
      return
    }
    if (request.method() === 'PUT') {
      await route.fulfill({ status: 201, headers: corsHeaders })
      return
    }
    if (request.url() === readUrl) {
      await route.fulfill({
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'text/plain; charset=utf-8' },
        body: '/** @clash-override-generator:{"version":1} */\nconst generatorConfig = {}\n',
      })
      return
    }
    await route.fulfill({ status: 404, headers: corsHeaders })
  })

  await page.getByRole('button', { name: 'WebDAV 外链' }).click()
  const passwordInput = page.getByLabel('应用密码', { exact: true })
  await expect(passwordInput).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: '显示应用密码' }).click()
  await expect(passwordInput).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: '隐藏应用密码' }).click()
  await expect(passwordInput).toHaveAttribute('type', 'password')

  await page.getByLabel('WebDAV 上传地址').fill(uploadUrl)
  await page.getByLabel('用户名').fill('publisher')
  await passwordInput.fill('app-password')
  await page.getByLabel('Clash 读取地址').fill(readUrl)
  await page.getByRole('button', { name: '测试并发布', exact: true }).click()

  await expect(page.getByText('已连接并已发布')).toBeVisible()
  await expect(page.getByRole('status')).toContainText('连接成功，脚本已发布到你的 WebDAV')
  await expect(page.getByText(readUrl)).toBeVisible()

  const autoPublish = page.getByRole('checkbox', { name: '配置变化后自动发布' })
  await expect(autoPublish).not.toBeChecked()
  await clickVisualToggle(page, '配置变化后自动发布')
  await expect(autoPublish).toBeChecked()
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem('clash-override-generator.webdav') ?? '{}').autoPublish,
    ),
  ).toBe(true)

  await page.getByRole('button', { name: '断开连接' }).click()
  const disconnectDialog = page.getByRole('dialog')
  await expect(disconnectDialog).toContainText('断开 WebDAV 连接')
  await disconnectDialog.getByRole('button', { name: '断开并删除凭据' }).click()
  await expect(page.getByRole('button', { name: '测试并发布', exact: true })).toBeVisible()
  expect(
    await page.evaluate(() => localStorage.getItem('clash-override-generator.webdav')),
  ).toBeNull()
})
