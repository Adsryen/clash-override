import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/clash-override/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
})

test('loads the V2 workbench and manages a built-in source rule', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByRole('heading', { name: '概览', level: 1 })).toBeVisible()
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
  await page.getByRole('checkbox', { name: '规则集 gaming gamingSites' }).check()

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
  await page.getByLabel('导入配置').setInputFiles(configPath ?? '')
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
  await page.getByLabel('WebDAV 上传地址').fill(uploadUrl)
  await page.getByLabel('用户名').fill('publisher')
  await page.getByLabel('应用密码', { exact: true }).fill('app-password')
  await page.getByLabel('Clash 读取地址').fill(readUrl)
  await page.getByRole('button', { name: '测试并发布', exact: true }).click()

  await expect(page.getByText('已连接并已发布')).toBeVisible()
  await expect(page.getByRole('status')).toContainText('连接成功，脚本已发布到你的 WebDAV')
  await expect(page.getByText(readUrl)).toBeVisible()
})
