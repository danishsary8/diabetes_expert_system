import axios from 'axios'
import { translate, translateExact } from '@/lib/i18n'

export const ACCESS_TOKEN_KEY = 'access_token'
export const REFRESH_TOKEN_KEY = 'refresh_token'
// A sleeping Render instance may need over 50 seconds for the first read.
export const STARTUP_READ_MS = 65000
const DEFAULT_API_TIMEOUT_MS = 30000

function resolveApiTimeout() {
  const configuredTimeout = Number(import.meta.env.VITE_API_TIMEOUT_MS)
  if (Number.isFinite(configuredTimeout) && configuredTimeout > 0) {
    return configuredTimeout
  }
  return DEFAULT_API_TIMEOUT_MS
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:5001/api',
  timeout: resolveApiTimeout(),
})

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY) || localStorage.getItem('token')
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY)
}

export function setAuthTokens(accessToken, refreshToken) {
  if (accessToken) {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken)
    localStorage.removeItem('token')
  }
  if (refreshToken) {
    localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken)
  }
}

export function clearAuthStorage() {
  localStorage.removeItem(ACCESS_TOKEN_KEY)
  localStorage.removeItem(REFRESH_TOKEN_KEY)
  localStorage.removeItem('token')
  localStorage.removeItem('user')
}

export const AUTH_EXPIRED_EVENT = 'auth:expired'

// Tokens were rejected and could not be refreshed: wipe them and tell the
// AuthProvider so the in-memory user is dropped too.
function expireSession() {
  clearAuthStorage()
  window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
}

function storedAccountId() {
  try {
    return JSON.parse(localStorage.getItem('user'))?.id ?? null
  } catch {
    return null
  }
}

api.interceptors.request.use((config) => {
  config._accountId = storedAccountId()
  const token = getAccessToken()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Share the entire rotation (including storage and expiry), not just the POST.
async function refreshSession(refreshToken) {
  let response
  try {
    response = await axios.post(
      `${api.defaults.baseURL}/auth/refresh`,
      { refresh_token: refreshToken },
      { timeout: api.defaults.timeout },
    )
  } catch (error) {
    // Another tab may already have rotated the single-use refresh token.
    if (getRefreshToken() !== refreshToken) {
      if (getRefreshToken() && getAccessToken()) return
      throw error
    }
    if ([400, 401, 403].includes(error.response?.status)) expireSession()
    throw error
  }
  // Never restore a session that was signed out while refresh was pending.
  if (getRefreshToken() !== refreshToken) return
  const data = getApiData(response)
  setAuthTokens(data.access_token, data.refresh_token)
  if (data.user) localStorage.setItem('user', JSON.stringify(data.user))
}

let refreshPromise = null

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error?.config
    const status = error?.response?.status

    // Retry fast, transient dashboard read failures once. Never replay writes.
    if (originalRequest?.method === 'get' && originalRequest.retryDashboardRead &&
        ([502, 503, 504].includes(status) || error.code === 'ERR_NETWORK') &&
        !originalRequest.signal?.aborted) {
      originalRequest.retryDashboardRead = false
      const token = getAccessToken()
      await new Promise(resolve => setTimeout(resolve, 350))
      if (token === getAccessToken() && !originalRequest.signal?.aborted) {
        return api(originalRequest)
      }
    }

    if (!originalRequest || status !== 401 || originalRequest.signal?.aborted) {
      return Promise.reject(error)
    }

    const requestUrl = originalRequest.url || ''
    // Never replay session creation with an already-consumed Turnstile token.
    const isAuthEndpoint = ['/auth/login', '/auth/google', '/auth/register', '/auth/refresh']
      .some(path => requestUrl.includes(path))
    if (originalRequest._retry || isAuthEndpoint) {
      return Promise.reject(error)
    }

    if (originalRequest._accountId !== storedAccountId()) throw error
    originalRequest._retry = true
    const access = getAccessToken()
    // A concurrent request may already have rotated the rejected token.
    if (access && originalRequest.headers.Authorization !== `Bearer ${access}`) {
      return api(originalRequest)
    }

    const refreshToken = getRefreshToken()
    if (!refreshToken) {
      if (access) expireSession()
      throw error
    }

    if (!refreshPromise) {
      refreshPromise = refreshSession(refreshToken).finally(() => {
        refreshPromise = null
      })
    }
    await refreshPromise
    if (originalRequest.signal?.aborted || originalRequest._accountId !== storedAccountId() || !getAccessToken()) {
      throw error
    }
    return api(originalRequest)
  },
)

export function getApiData(response) {
  if (!response || !response.data) {
    return null
  }

  if (typeof response.data.success === 'boolean') {
    return response.data.data
  }

  return response.data
}

export function getApiPaginated(response) {
  if (!response || !response.data) {
    return { data: [], page: 1, limit: 20, total: 0, totalPages: 1 }
  }

  const payload = response.data
  const items = Array.isArray(payload.data)
    ? payload.data
    : Array.isArray(payload.data?.data)
      ? payload.data.data
      : Array.isArray(payload)
        ? payload
        : []

  const limit = payload.limit || payload.data?.limit || items.length || 20
  const total = payload.total ?? payload.data?.total ?? items.length
  const totalPages = payload.total_pages || payload.data?.total_pages || Math.max(1, Math.ceil(total / limit))

  return {
    data: items,
    page: payload.page || payload.data?.page || 1,
    limit,
    total,
    totalPages,
  }
}

export function getApiErrorMessage(error, fallbackMessage = 'Request failed') {
  const serverError = error?.response?.data?.error
  const responseMessage = serverError?.message ?? serverError
  const serverMessage = typeof responseMessage === 'string' ? responseMessage : null

  if (typeof document !== 'undefined' && document.documentElement.lang === 'km') {
    const khmerText = /[ក-៿]/
    if (serverMessage) {
      const localized = translateExact('km', serverMessage)
      if (khmerText.test(localized)) return localized
    } else if (error?.code === 'ECONNABORTED') {
      return translate('km', 'errors.request.timeout', 'ការឆ្លើយតបចំណាយពេលយូរពេក។ សូមព្យាយាមម្ដងទៀត។')
    } else if (error?.request && !error?.response) {
      return translate('km', 'errors.request.offline', 'មិនអាចភ្ជាប់បានទេ។ សូមពិនិត្យការតភ្ជាប់អ៊ីនធឺណិត ហើយព្យាយាមម្ដងទៀត។')
    }
    return khmerText.test(fallbackMessage)
      ? fallbackMessage
      : translate('km', 'errors.request.failed', 'មិនអាចបំពេញសំណើបានទេ។ សូមព្យាយាមម្ដងទៀត។')
  }

  if (serverMessage) return serverMessage
  if (error?.code === 'ECONNABORTED') {
    return 'Request timed out. Check that the backend server is running.'
  }
  if (error?.request && !error?.response) {
    return `Cannot connect to the backend at ${api.defaults.baseURL}. Start the backend server and try again.`
  }
  return fallbackMessage
}

// Files served by the backend (e.g. uploaded avatars) come back as "/api/..."
// paths. Resolve them against the API host so they still load when the
// backend runs on a different domain than the frontend (Railway + Vercel).
export function resolveApiAssetUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('/api/')) return url
  try {
    return new URL(url, api.defaults.baseURL).href
  } catch {
    return url
  }
}

export default api
