const defaultBaseUrl = 'https://abacus.jasoncameron.dev'

const baseUrl = (
  (import.meta.env.VITE_VISIT_COUNTER_BASE_URL as string | undefined) ?? defaultBaseUrl
).replace(/\/+$/, '')
const namespace =
  (import.meta.env.VITE_VISIT_COUNTER_NAMESPACE as string | undefined) ?? 'adsryen.github.io'
const key = (import.meta.env.VITE_VISIT_COUNTER_KEY as string | undefined) ?? 'clash-override'

const sessionStorageKey = `clash-override-visit-counted:${namespace}:${key}`

export interface VisitCounterOptions {
  fetchImpl?: typeof fetch
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
}

let inflight: Promise<number> | null = null

function parseCount(payload: unknown): number {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Visit counter returned an unexpected payload')
  }
  const record = payload as Record<string, unknown>
  const rawCount = typeof record.value === 'number' ? record.value : record.count
  if (typeof rawCount !== 'number' || !Number.isFinite(rawCount) || rawCount < 0) {
    throw new Error('Visit counter returned an invalid count')
  }
  return Math.floor(rawCount)
}

function counterUrl(action: 'hit' | 'get'): string {
  return `${baseUrl}/${action}/${encodeURIComponent(namespace)}/${encodeURIComponent(key)}`
}

async function requestVisitCount(options: VisitCounterOptions): Promise<number> {
  const fetchImpl = options.fetchImpl ?? fetch
  const storage =
    options.storage ?? (typeof sessionStorage === 'undefined' ? null : sessionStorage)

  let alreadyCounted = false
  try {
    alreadyCounted = storage?.getItem(sessionStorageKey) === '1'
  } catch {
    alreadyCounted = false
  }

  const response = await fetchImpl(counterUrl(alreadyCounted ? 'get' : 'hit'), {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })
  if (!response.ok) {
    throw new Error(`Visit counter request failed with HTTP ${response.status}`)
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new Error('Visit counter returned invalid JSON')
  }

  const count = parseCount(payload)
  if (!alreadyCounted) {
    try {
      storage?.setItem(sessionStorageKey, '1')
    } catch {
      // Storage can be unavailable in private browsing; the count still renders.
    }
  }
  return count
}

/**
 * Counts one visit per browser session. The first request for a session hits
 * the counter; later mounts (for example a reload) read the current total
 * instead of incrementing it again. The returned count is intentionally
 * best-effort: a blocked or unavailable counter never blocks the workbench.
 */
export function countSiteVisit(options: VisitCounterOptions = {}): Promise<number> {
  if (inflight) return inflight
  const request = requestVisitCount(options).finally(() => {
    inflight = null
  })
  inflight = request
  return request
}

export function resetVisitCounterForTests(): void {
  inflight = null
}

export const visitCounterConfig = {
  baseUrl,
  namespace,
  key,
  provider: 'Abacus',
}
