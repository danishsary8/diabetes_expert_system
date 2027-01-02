// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import axios from 'axios'
import { loadLanguage } from '@/lib/i18n'
import api, { AUTH_EXPIRED_EVENT, getApiErrorMessage, setAuthTokens } from '@/api/client'

// A fake network: each call is answered by the handler for its URL.
let handlers
function adapter(config) {
  const url = config.url.replace(api.defaults.baseURL, '')
  const reply = handlers[url](config)
  return Promise.resolve(reply).then((res) => {
    const response = { data: res.data, status: res.status, statusText: '', headers: {}, config }
    if (res.status >= 400) {
      const error = new Error(`HTTP ${res.status}`)
      error.config = config
      error.response = response
      throw error
    }
    return response
  })
}

beforeEach(() => {
  localStorage.clear()
  api.defaults.adapter = adapter
  axios.defaults.adapter = adapter
})

const ok = (data) => ({ status: 200, data: { success: true, data } })

describe('login session refresh', () => {
  it('refreshes an expired access token once and retries the request', async () => {
    setAuthTokens('old-access', 'refresh-1')
    const refresh = vi.fn(() => ok({ access_token: 'new-access', refresh_token: 'refresh-2' }))
    handlers = {
      '/auth/refresh': refresh,
      '/patients': (config) => (config.headers.Authorization === 'Bearer new-access' ? ok(['p']) : { status: 401, data: {} }),
    }
    const response = await api.get('/patients')
    expect(response.data.data).toEqual(['p'])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('refresh_token')).toBe('refresh-2')
  })

  it('signs the user out when the refresh token is rejected', async () => {
    setAuthTokens('old-access', 'refresh-1')
    const expired = vi.fn()
    window.addEventListener(AUTH_EXPIRED_EVENT, expired)
    handlers = {
      '/auth/refresh': () => ({ status: 401, data: {} }),
      '/patients': () => ({ status: 401, data: {} }),
    }
    await expect(api.get('/patients')).rejects.toBeTruthy()
    expect(expired).toHaveBeenCalled()
    expect(localStorage.getItem('access_token')).toBeNull()
    window.removeEventListener(AUTH_EXPIRED_EVENT, expired)
  })

  it('uses tokens another tab just stored instead of signing out', async () => {
    setAuthTokens('old-access', 'refresh-1')
    handlers = {
      // Another tab already rotated refresh-1; it stored fresh tokens meanwhile.
      '/auth/refresh': () => {
        setAuthTokens('tab2-access', 'refresh-2')
        return { status: 401, data: {} }
      },
      '/patients': (config) => (config.headers.Authorization === 'Bearer tab2-access' ? ok(['p']) : { status: 401, data: {} }),
    }
    const response = await api.get('/patients')
    expect(response.data.data).toEqual(['p'])
    expect(localStorage.getItem('access_token')).toBe('tab2-access')
  })
})

it('bounds refresh time and allows retry after a temporary outage', async () => {
  setAuthTokens('old-access', 'refresh-1')
  const refresh = vi.fn()
    .mockReturnValueOnce({ status: 503, data: {} })
    .mockReturnValueOnce(ok({ access_token: 'new-access', refresh_token: 'refresh-2' }))
  handlers = {
    '/auth/refresh': refresh,
    '/patients': config => config.headers.Authorization === 'Bearer new-access' ? ok(['p']) : { status: 401, data: {} },
  }
  await expect(api.get('/patients')).rejects.toThrow('HTTP 503')
  expect(refresh.mock.calls[0][0].timeout).toBe(api.defaults.timeout)
  expect(localStorage.getItem('refresh_token')).toBe('refresh-1')
  expect((await api.get('/patients')).data.data).toEqual(['p'])
})

it('recovers from a temporary database failure and stops after one retry', async () => {
  const read = vi.fn()
    .mockReturnValueOnce({ status: 503 })
    .mockReturnValueOnce(ok([]))
    .mockReturnValue({ status: 503 })
  handlers = { '/diagnosis/mine': read }
  const load = () => api.get('/diagnosis/mine', { retryDashboardRead: true })
  expect((await load()).data.data).toEqual([])
  await expect(load()).rejects.toThrow('HTTP 503')
  expect(read).toHaveBeenCalledTimes(4)
})

it('expires the session once when notifications and dashboard share a rejected refresh', async () => {
  setAuthTokens('old-access', 'old-refresh')
  const expired = vi.fn()
  const refresh = vi.fn(() => ({ status: 401 }))
  handlers = {
    '/notifications': () => ({ status: 401 }),
    '/diagnosis/mine': () => ({ status: 401 }),
    '/auth/refresh': refresh,
  }
  window.addEventListener(AUTH_EXPIRED_EVENT, expired)
  try {
    const results = await Promise.allSettled([api.get('/notifications'), api.get('/diagnosis/mine')])
    expect(results.map(r => r.status)).toEqual(['rejected', 'rejected'])
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(expired).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('refresh_token')).toBeNull()
  } finally {
    window.removeEventListener(AUTH_EXPIRED_EVENT, expired)
  }
})

it('reuses the rotated access token for a late dashboard 401', async () => {
  setAuthTokens('old-access', 'old-refresh')
  let release
  const delayed = new Promise(resolve => { release = resolve })
  const refresh = vi.fn(() => ok({ access_token: 'rotated', refresh_token: 'new-refresh' }))
  handlers = {
    '/notifications': config => config.headers.Authorization === 'Bearer rotated' ? ok([]) : { status: 401 },
    '/diagnosis/mine': config => config.headers.Authorization === 'Bearer rotated' ? ok([]) : delayed,
    '/auth/refresh': refresh,
  }
  const dashboard = api.get('/diagnosis/mine')
  await api.get('/notifications')
  release({ status: 401 })
  expect((await dashboard).data.data).toEqual([])
  expect(refresh).toHaveBeenCalledTimes(1)
})

it('does not refresh or replay a rejected Google sign-in with a single-use challenge', async () => {
  setAuthTokens('old-access', 'old-refresh')
  const refresh = vi.fn(() => ok({ access_token: 'rotated' }))
  const google = vi.fn(() => ({ status: 401 }))
  handlers = { '/auth/google': google, '/auth/refresh': refresh }
  await expect(api.post('/auth/google', { turnstile_token: 'one-use' })).rejects.toThrow('HTTP 401')
  expect(refresh).not.toHaveBeenCalled()
  expect(google).toHaveBeenCalledTimes(1)
})

it('localizes authentication and network failures for Khmer users', async () => {
  await loadLanguage('km')
  const root = document.documentElement
  const previous = root.lang
  const invalid = { response: { data: { error: { message: 'Invalid credentials.' } } } }
  try {
    root.lang = 'km'
    expect(getApiErrorMessage(invalid)).toBe('អ៊ីមែល ឬពាក្យសម្ងាត់មិនត្រឹមត្រូវទេ។')
    expect(getApiErrorMessage({ code: 'ECONNABORTED' })).toMatch(/ព្យាយាមម្ដងទៀត/)
    expect(getApiErrorMessage({ request: {} })).toMatch(/អ៊ីនធឺណិត/)
    expect(getApiErrorMessage({ response: { data: { error: { code: 'unknown' } } } }, 'សូមព្យាយាមម្ដងទៀត។'))
      .toBe('សូមព្យាយាមម្ដងទៀត។')

    root.lang = 'en'
    expect(getApiErrorMessage(invalid)).toBe('Invalid credentials.')
  } finally {
    root.lang = previous
  }
})
