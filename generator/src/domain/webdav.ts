export const webdavStorageKey = 'clash-override-generator.webdav'

export interface WebDavFormValues {
  uploadUrl: string
  username: string
  password: string
  readUrl: string
  autoPublish: boolean
}

export interface WebDavSavedConfig extends WebDavFormValues {
  lastPublishedHash: string | null
  lastPublishedAt: string | null
}

export type WebDavField = 'uploadUrl' | 'username' | 'password' | 'readUrl'
export type WebDavFieldErrors = Partial<Record<WebDavField, string>>

export type WebDavErrorCode =
  | 'validation'
  | 'auth'
  | 'forbidden'
  | 'not-found'
  | 'network'
  | 'timeout'
  | 'http'
  | 'read-url'

export interface PublishWebDavOptions {
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

export class WebDavError extends Error {
  readonly code: WebDavErrorCode
  readonly field?: WebDavField
  readonly status?: number

  constructor(code: WebDavErrorCode, message: string, options: { field?: WebDavField; status?: number } = {}) {
    super(message)
    this.name = 'WebDavError'
    this.code = code
    this.field = options.field
    this.status = options.status
  }
}

export const emptyWebDavForm: WebDavFormValues = {
  uploadUrl: '',
  username: '',
  password: '',
  readUrl: '',
  autoPublish: false,
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function validateWebDavForm(values: WebDavFormValues): WebDavFieldErrors {
  const errors: WebDavFieldErrors = {}

  if (!values.uploadUrl.trim()) {
    errors.uploadUrl = '请填写 WebDAV 上传地址'
  } else if (!isHttpUrl(values.uploadUrl.trim())) {
    errors.uploadUrl = '请输入以 http:// 或 https:// 开头的完整地址'
  }

  if (!values.username.trim()) {
    errors.username = '请填写 WebDAV 用户名'
  }

  if (!values.password) {
    errors.password = '请填写应用密码'
  }

  if (!values.readUrl.trim()) {
    errors.readUrl = '请填写 Clash 读取地址'
  } else if (!isHttpUrl(values.readUrl.trim())) {
    errors.readUrl = '请输入以 http:// 或 https:// 开头的完整地址'
  }

  return errors
}

export function hasWebDavErrors(errors: WebDavFieldErrors): boolean {
  return Object.keys(errors).length > 0
}

export function buildBasicAuth(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `Basic ${btoa(binary)}`
}

export function hashScript(script: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < script.length; index += 1) {
    hash ^= script.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function looksLikeGeneratedScript(text: string): boolean {
  return text.includes('@clash-override-generator:') && text.includes('const generatorConfig')
}

export function loadWebDavConfig(): WebDavSavedConfig | null {
  let raw: string | null
  try {
    raw = localStorage.getItem(webdavStorageKey)
  } catch {
    return null
  }
  if (!raw) return null

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return null
    if (
      typeof parsed.uploadUrl !== 'string' ||
      typeof parsed.username !== 'string' ||
      typeof parsed.password !== 'string' ||
      typeof parsed.readUrl !== 'string' ||
      typeof parsed.autoPublish !== 'boolean'
    ) {
      return null
    }

    const lastPublishedHash =
      typeof parsed.lastPublishedHash === 'string' ? parsed.lastPublishedHash : null
    const lastPublishedAt =
      typeof parsed.lastPublishedAt === 'string' ? parsed.lastPublishedAt : null

    return {
      uploadUrl: parsed.uploadUrl,
      username: parsed.username,
      password: parsed.password,
      readUrl: parsed.readUrl,
      autoPublish: parsed.autoPublish,
      lastPublishedHash,
      lastPublishedAt,
    }
  } catch {
    return null
  }
}

export function saveWebDavConfig(config: WebDavSavedConfig | null): void {
  if (!config) {
    localStorage.removeItem(webdavStorageKey)
    return
  }
  localStorage.setItem(webdavStorageKey, JSON.stringify(config))
}

export function formFromConfig(config: WebDavSavedConfig): WebDavFormValues {
  return {
    uploadUrl: config.uploadUrl,
    username: config.username,
    password: config.password,
    readUrl: config.readUrl,
    autoPublish: config.autoPublish,
  }
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  input: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetchImpl(input, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

function responseHeader(response: Response, name: string): string {
  return typeof response.headers?.get === 'function' ? response.headers.get(name) ?? '' : ''
}

/**
 * Publish one generated script to a user-owned WebDAV server and verify that
 * the separate public read URL returns raw generated script text.
 */
export async function publishScriptToWebDav(
  values: WebDavFormValues,
  script: string,
  options: PublishWebDavOptions = {},
): Promise<{ lastPublishedHash: string; lastPublishedAt: string }> {
  const errors = validateWebDavForm(values)
  const firstErrorField = Object.keys(errors)[0] as WebDavField | undefined
  if (firstErrorField) {
    throw new WebDavError('validation', errors[firstErrorField] ?? '请检查 WebDAV 配置', {
      field: firstErrorField,
    })
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? 12000
  const uploadUrl = values.uploadUrl.trim()
  const readUrl = values.readUrl.trim()
  const username = values.username.trim()
  const password = values.password

  let putResponse: Response
  try {
    putResponse = await fetchWithTimeout(
      fetchImpl,
      uploadUrl,
      {
        method: 'PUT',
        headers: {
          Authorization: buildBasicAuth(username, password),
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
        body: script,
        cache: 'no-store',
      },
      timeoutMs,
    )
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new WebDavError('timeout', '连接 WebDAV 超时，请检查网络或上传地址后重试', {
        field: 'uploadUrl',
      })
    }
    throw new WebDavError(
      'network',
      '浏览器无法连接 WebDAV：请检查地址、网络与 CORS 设置（OPTIONS 预检需允许 PUT）。',
      { field: 'uploadUrl' },
    )
  }

  if (!putResponse.ok) {
    const status = putResponse.status
    if (status === 401) {
      throw new WebDavError(
        'auth',
        '认证失败（401）：请检查用户名和应用密码，部分服务需要使用应用专用密码。',
        { field: 'password', status },
      )
    }
    if (status === 403) {
      throw new WebDavError('forbidden', '没有写入权限（403）：请检查目录权限与跨域设置。', {
        field: 'uploadUrl',
        status,
      })
    }
    if (status === 404) {
      throw new WebDavError('not-found', '上传地址不存在（404）：请检查 WebDAV 文件路径。', {
        field: 'uploadUrl',
        status,
      })
    }
    throw new WebDavError('http', `WebDAV 返回 HTTP ${status}，发布失败。`, {
      field: 'uploadUrl',
      status,
    })
  }

  let readResponse: Response
  try {
    readResponse = await fetchWithTimeout(
      fetchImpl,
      readUrl,
      { method: 'GET', cache: 'no-store' },
      timeoutMs,
    )
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new WebDavError('timeout', '检查 Clash 读取地址超时，请检查网络后重试。', {
        field: 'readUrl',
      })
    }
    throw new WebDavError(
      'read-url',
      '浏览器无法校验 Clash 读取地址：请确认它免登录、允许跨域，并直接返回脚本原文。',
      { field: 'readUrl' },
    )
  }

  if (!readResponse.ok) {
    throw new WebDavError(
      'read-url',
      `Clash 读取地址返回 HTTP ${readResponse.status}，请确认该地址免登录且长期有效。`,
      { field: 'readUrl', status: readResponse.status },
    )
  }

  const contentType = responseHeader(readResponse, 'content-type').toLowerCase()
  let body = ''
  try {
    body = await readResponse.text()
  } catch {
    throw new WebDavError('read-url', '读取 Clash 读取地址的内容失败，请重新检查地址。', {
      field: 'readUrl',
    })
  }

  if (contentType.includes('text/html') || !looksLikeGeneratedScript(body)) {
    throw new WebDavError(
      'read-url',
      'Clash 读取地址没有返回生成的脚本原文（可能打开了登录页或分享页），请改用免登录公开直链。',
      { field: 'readUrl' },
    )
  }

  return {
    lastPublishedHash: hashScript(script),
    lastPublishedAt: new Date().toISOString(),
  }
}