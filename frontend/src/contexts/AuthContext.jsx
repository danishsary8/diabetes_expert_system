import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import api, { STARTUP_READ_MS, AUTH_EXPIRED_EVENT, clearAuthStorage, getAccessToken, getApiData, getRefreshToken, setAuthTokens } from '../api/client'

const AuthContext = createContext(null)

function readStoredUser() {
  const savedUser = localStorage.getItem('user')
  const token = getAccessToken()
  if (!savedUser || !token) return null

  try {
    return JSON.parse(savedUser)
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const [user, commitUser] = useState(() => readStoredUser())
  // A local edit, account change or newer read supersedes pending profile reads.
  const profileVersion = useRef(0)
  const setUser = useCallback((value) => {
    profileVersion.current += 1
    commitUser(value)
  }, [])

  useEffect(() => {
    if (user) localStorage.setItem('user', JSON.stringify(user))
    else localStorage.removeItem('user')
  }, [user])

  // Session rejected by the API (e.g. stale token after a secret/database change):
  // drop the user and send them to sign in again instead of looping on 401s.
  useEffect(() => {
    const onExpired = () => {
      setUser(null)
      if (window.location.pathname !== '/login') window.location.assign('/login')
    }
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired)
  }, [])

  // Keep the cached user in sync (e.g. profile_completed flips after onboarding,
  // or the cached copy predates that field existing).
  useEffect(() => {
    if (!getAccessToken()) return
    const version = ++profileVersion.current
    api.get('/auth/me', { timeout: STARTUP_READ_MS })
      .then((response) => {
        const data = getApiData(response)
        const nextUser = data?.user || data
        if (version === profileVersion.current && nextUser?.email) setUser((current) => ({ ...current, ...nextUser }))
      })
      .catch(() => { /* offline or token refresh in flight — cached user stays */ })
    return () => { profileVersion.current += 1 }
  }, [])

  const loginWithGoogle = async (credential, verification = {}) => {
    const response = await api.post('/auth/google', { credential, ...verification })
    const data = getApiData(response)
    setAuthTokens(data.access_token || data.token, data.refresh_token)
    setUser(data.user)
    return data.user
  }

  const logout = async () => {
    try {
      await api.post('/auth/logout', { refresh_token: getRefreshToken() })
    } catch {
      // Best effort logout; local cleanup still enforced.
    } finally {
      clearAuthStorage()
      setUser(null)
      window.location.assign('/login')
    }
  }

  const refreshUser = async () => {
    const version = ++profileVersion.current
    const response = await api.get('/auth/me', { timeout: STARTUP_READ_MS })
    const data = getApiData(response)
    const nextUser = data?.user || data
    if (version === profileVersion.current && nextUser?.email) setUser((current) => ({ ...current, ...nextUser }))
    return nextUser
  }

  const updateUser = (patch) => {
    setUser((current) => {
      const updated = { ...current, ...patch }
      localStorage.setItem('user', JSON.stringify(updated))
      return updated
    })
  }

  const value = useMemo(() => ({
    user,
    setUser,
    updateUser,
    logout,
    refreshUser,
    loginWithGoogle,
  }), [user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
