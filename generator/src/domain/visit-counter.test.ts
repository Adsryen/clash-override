import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  countSiteVisit,
  resetVisitCounterForTests,
  visitCounterConfig,
} from './visit-counter'

const hitUrl = `${visitCounterConfig.baseUrl}/hit/${visitCounterConfig.namespace}/${visitCounterConfig.key}`
const getUrl = `${visitCounterConfig.baseUrl}/get/${visitCounterConfig.namespace}/${visitCounterConfig.key}`

function jsonResponse(value: number): Response {
  return new Response(JSON.stringify({ value }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('site visit counter', () => {
  beforeEach(() => {
    sessionStorage.clear()
    resetVisitCounterForTests()
  })

  it('hits once per browser session, then reads the current total', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(128))
      .mockResolvedValueOnce(jsonResponse(131))
    const fetchImpl = fetchMock as unknown as typeof fetch

    await expect(countSiteVisit({ fetchImpl })).resolves.toBe(128)
    await expect(countSiteVisit({ fetchImpl })).resolves.toBe(131)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][0]).toBe(hitUrl)
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET', cache: 'no-store' })
    expect(fetchMock.mock.calls[1][0]).toBe(getUrl)
  })

  it('deduplicates concurrent mounts (React StrictMode double effects)', async () => {
    let resolveFetch: ((response: Response) => void) | undefined
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    ) as unknown as typeof fetch

    const first = countSiteVisit({ fetchImpl })
    const second = countSiteVisit({ fetchImpl })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    resolveFetch?.(jsonResponse(7))

    await expect(Promise.all([first, second])).resolves.toEqual([7, 7])
  })

  it('hits again when session storage is unavailable', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(1))
      .mockResolvedValueOnce(jsonResponse(2))
    const fetchImpl = fetchMock as unknown as typeof fetch
    const storage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    }

    await expect(countSiteVisit({ fetchImpl, storage })).resolves.toBe(1)
    await expect(countSiteVisit({ fetchImpl, storage })).resolves.toBe(2)

    expect(fetchMock.mock.calls[0][0]).toBe(hitUrl)
    expect(fetchMock.mock.calls[1][0]).toBe(hitUrl)
  })

  it('rejects invalid payloads and retries a hit after a failed request', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('not json', { status: 200 }))
      .mockResolvedValueOnce(new Response('nope', { status: 503 }))
      .mockResolvedValueOnce(jsonResponse(3))
    const fetchImpl = fetchMock as unknown as typeof fetch

    await expect(countSiteVisit({ fetchImpl })).rejects.toThrow('invalid JSON')
    await expect(countSiteVisit({ fetchImpl })).rejects.toThrow('HTTP 503')
    await expect(countSiteVisit({ fetchImpl })).resolves.toBe(3)

    expect(fetchMock.mock.calls[0][0]).toBe(hitUrl)
    expect(fetchMock.mock.calls[1][0]).toBe(hitUrl)
    expect(fetchMock.mock.calls[2][0]).toBe(hitUrl)
  })

  it('uses the configured external counting service', () => {
    expect(visitCounterConfig.provider).toBe('Abacus')
    expect(hitUrl).toContain('https://abacus.jasoncameron.dev/hit/')
  })
})
