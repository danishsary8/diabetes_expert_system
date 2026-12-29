import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const origin = 'https://diabetes-expert-system-chi.vercel.app'

function allows(response, header, value) {
  const entries = (response.headers.get(header) || '').toLowerCase().split(/,\s*/)
  return entries.includes(value)
}

export async function checkApi(base, request = fetch) {
  const url = new URL(base)
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('VITE_API_BASE_URL must be an HTTPS API base URL without credentials or parameters')
  }
  const api = url.href.replace(/\/+$/, '')
  const options = { redirect: 'error', signal: AbortSignal.timeout(60000) }
  const health = await request(api + '/health', { ...options, headers: { Origin: origin } })
  if (!health.ok) throw new Error('API health returned HTTP ' + health.status)
  const body = await health.json()
  if (!body.success || body.data?.status !== 'ok' || body.data.database !== 'postgresql' ||
      body.data.database_fallback_active !== false) {
    throw new Error('API did not confirm PostgreSQL readiness')
  }
  for (const path of ['/diagnosis/mine?limit=20', '/patients/mine', '/treatment-plans/mine']) {
    const response = await request(api + path, {
      ...options,
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization',
      },
    })
    if (!response.ok || ![origin, '*'].includes(response.headers.get('access-control-allow-origin')) ||
        !allows(response, 'access-control-allow-methods', 'get') ||
        !allows(response, 'access-control-allow-headers', 'authorization')) {
      throw new Error('Dashboard preflight failed for ' + path)
    }
  }
}

// Frontend and API deploy concurrently. Allow a brief worker restart without
// skipping readiness checks or retrying indefinitely.
export async function waitForApi(check, pause = delay) {
  const waits = [5000, 15000, 30000]
  for (const ms of waits) {
    try {
      return await check()
    } catch {
      await pause(ms)
    }
  }
  return check()
}

if (process.env.VERCEL_ENV === 'production' && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.VITE_API_BASE_URL) throw new Error('Missing production VITE_API_BASE_URL')
  await waitForApi(() => checkApi(process.env.VITE_API_BASE_URL))
  console.log('PostgreSQL readiness and dashboard preflights passed')
}
