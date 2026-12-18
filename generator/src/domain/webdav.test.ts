import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildBasicAuth,
  emptyWebDavForm,
  formFromConfig,
  hashScript,
  loadWebDavConfig,
  looksLikeGeneratedScript,
  publishScriptToWebDav,
  saveWebDavConfig,
  validateWebDavForm,
  WebDavError,
  webdavStorageKey,
  type WebDavFormValues,
} from './webdav'

const sampleScript = '/** @clash-override-generator:{"version":1} */\nconst generatorConfig = {}\n'

function validForm(overrides: Partial<WebDavFormValues> = {}): WebDavFormValues {
  return {
    uploadUrl: 'https://openlist.example.com/dav/clash-override/global_script.js',
    username: 'publisher',
    password: 'app-password',
    readUrl: 'https://openlist.example.com/p/clash-override/global_script.js',
    autoPublish: false,
    ...overrides,
  }
}

function textResponse(body: string, init: ResponseInit = {}): Response {
  return new Response(body, { status: 200, ...init })
}

describe('webdav domain', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('validates required fields and http(s) URLs', () => {
    expect(validateWebDavForm(emptyWebDavForm)).toEqual({
      uploadUrl: '请填写 WebDAV 上传地址',
      username: '请填写 WebDAV 用户名',
      password: '请填写应用密码',
      readUrl: '请填写 Clash 读取地址',
    })

    expect(validateWebDavForm(validForm())).toEqual({})
    expect(
      validateWebDavForm(validForm({ uploadUrl: 'ftp://example.com/a.js', readUrl: 'not-a-url' })),
    ).toEqual({
      uploadUrl: '请输入以 http:// 或 https:// 开头的完整地址',
      readUrl: '请输入以 http:// 或 https:// 开头的完整地址',
    })
  })

  it('builds UTF-8 Basic authentication and stable script hashes', () => {
    const header = buildBasicAuth('用户名', '密码')
    expect(header.startsWith('Basic ')).toBe(true)
    expect(atob(header.slice('Basic '.length))).toBe(
      Array.from(new TextEncoder().encode('用户名:密码'))
        .map((byte) => String.fromCharCode(byte))
        .join(''),
    )
    expect(hashScript(sampleScript)).toBe(hashScript(sampleScript))
    expect(hashScript(sampleScript)).not.toBe(hashScript(sampleScript + ' '))
  })

  it('recognizes generated script text and rejects HTML pages', () => {
    expect(looksLikeGeneratedScript(sampleScript)).toBe(true)
    expect(looksLikeGeneratedScript('<html><body>Login</body></html>')).toBe(false)
  })

  it('publishes via PUT and verifies the separate public read URL', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = []
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input)
      calls.push({ url, init })
      if (init.method === 'PUT') return new Response(null, { status: 201 })
      return textResponse(sampleScript, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    }) as unknown as typeof fetch

    const result = await publishScriptToWebDav(validForm(), sampleScript, { fetchImpl })

    expect(calls).toHaveLength(2)
    expect(calls[0].url).toBe('https://openlist.example.com/dav/clash-override/global_script.js')
    expect(calls[0].init.method).toBe('PUT')
    expect(calls[0].init.body).toBe(sampleScript)
    expect(calls[0].init.headers).toMatchObject({
      Authorization: buildBasicAuth('publisher', 'app-password'),
      'Content-Type': 'text/plain; charset=utf-8',
    })
    expect(calls[1].url).toBe('https://openlist.example.com/p/clash-override/global_script.js')
    expect(calls[1].init.method).toBe('GET')
    expect(result.lastPublishedHash).toBe(hashScript(sampleScript))
    expect(Number.isNaN(Date.parse(result.lastPublishedAt))).toBe(false)
  })

  it('reports authentication failures on the password field and does not read back', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 401 })) as unknown as typeof fetch
    await expect(publishScriptToWebDav(validForm(), sampleScript, { fetchImpl })).rejects.toMatchObject({
      code: 'auth',
      field: 'password',
      status: 401,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('explains CORS/network failures coming from browser fetch', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch')
    }) as unknown as typeof fetch

    const error = await publishScriptToWebDav(validForm(), sampleScript, { fetchImpl }).catch(
      (cause: unknown) => cause,
    )
    expect(error).toBeInstanceOf(WebDavError)
    expect(error).toMatchObject({ code: 'network', field: 'uploadUrl' })
    expect((error as Error).message).toContain('CORS')
  })

  it('rejects public read URLs that return HTML or unrelated content', async () => {
    const htmlFetch = vi.fn(async (_input: RequestInfo | URL, init: RequestInit = {}) => {
      if (init.method === 'PUT') return new Response(null, { status: 204 })
      return textResponse('<html><body>Sign in</body></html>', {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      })
    }) as unknown as typeof fetch

    await expect(
      publishScriptToWebDav(validForm(), sampleScript, { fetchImpl: htmlFetch }),
    ).rejects.toMatchObject({ code: 'read-url', field: 'readUrl' })

    const wrongScriptFetch = vi.fn(async (_input: RequestInfo | URL, init: RequestInit = {}) => {
      if (init.method === 'PUT') return new Response(null, { status: 204 })
      return textResponse('console.log("not generated")', {
        headers: { 'Content-Type': 'application/javascript' },
      })
    }) as unknown as typeof fetch

    await expect(
      publishScriptToWebDav(validForm(), sampleScript, { fetchImpl: wrongScriptFetch }),
    ).rejects.toMatchObject({ code: 'read-url', field: 'readUrl' })
  })

  it('saves, normalizes, and clears WebDAV config in localStorage', () => {
    const config = {
      ...validForm(),
      autoPublish: true,
      lastPublishedHash: hashScript(sampleScript),
      lastPublishedAt: '2026-12-18T10:00:00.000Z',
    }
    saveWebDavConfig(config)
    expect(JSON.parse(localStorage.getItem(webdavStorageKey) ?? '{}')).toMatchObject(config)
    expect(loadWebDavConfig()).toEqual(config)
    expect(formFromConfig(config)).toEqual({ ...validForm(), autoPublish: true })

    localStorage.setItem(webdavStorageKey, '{"uploadUrl":42}')
    expect(loadWebDavConfig()).toBeNull()

    saveWebDavConfig(null)
    expect(localStorage.getItem(webdavStorageKey)).toBeNull()
  })
})