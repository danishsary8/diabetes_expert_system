import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import api, { STARTUP_READ_MS, getApiData } from '../api/client'
import { useAuth } from './AuthContext'

const NotificationContext = createContext(null)

export function NotificationProvider({ children }) {
  const { user } = useAuth()
  const userId = user?.id
  const activeRead = useRef(null)
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(false)

  const fetchNotifications = useCallback(async (options = {}) => {
    if (!userId) {
      setNotifications([])
      setUnreadCount(0)
      setTotalCount(0)
      return
    }

    // Focus events and the 45s poll can overlap the initial cold request.
    if (activeRead.current) return
    const controller = new AbortController()
    activeRead.current = controller
    if (options.silent !== true) {
      setLoading(true)
    }

    try {
      const response = await api.get('/notifications?limit=50', {
        timeout: STARTUP_READ_MS,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      const data = getApiData(response) || {}
      setNotifications(data.notifications || [])
      setUnreadCount(Number(data.unread_count || 0))
      setTotalCount(Number(data.total || 0))
    } catch {
      // Background fetch silent ignore
    } finally {
      if (activeRead.current === controller) {
        activeRead.current = null
        setLoading(false)
      }
    }
  }, [userId])

  // Periodic polling when window is active
  useEffect(() => {
    setNotifications([])
    setUnreadCount(0)
    setTotalCount(0)
    setLoading(false)
    if (!userId) return

    fetchNotifications()

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchNotifications({ silent: true })
      }
    }, 45000)

    const onFocus = () => {
      fetchNotifications({ silent: true })
    }

    window.addEventListener('focus', onFocus)
    return () => {
      activeRead.current?.abort()
      activeRead.current = null
      clearInterval(interval)
      window.removeEventListener('focus', onFocus)
    }
  }, [userId, fetchNotifications])

  const markAsRead = useCallback(async (id) => {
    // Optimistic update
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    )
    setUnreadCount((prev) => Math.max(0, prev - 1))

    try {
      await api.patch(`/notifications/${id}/read`)
    } catch {
      // Revert if error
      fetchNotifications({ silent: true })
    }
  }, [fetchNotifications])

  const markAllAsRead = useCallback(async () => {
    // Optimistic update
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
    setUnreadCount(0)

    try {
      await api.post('/notifications/mark-all-read')
    } catch {
      fetchNotifications({ silent: true })
    }
  }, [fetchNotifications])

  const deleteNotification = useCallback(async (id) => {
    const target = notifications.find((n) => n.id === id)
    // Optimistic update
    setNotifications((prev) => prev.filter((n) => n.id !== id))
    if (target && !target.is_read) {
      setUnreadCount((prev) => Math.max(0, prev - 1))
    }
    setTotalCount((prev) => Math.max(0, prev - 1))

    try {
      await api.delete(`/notifications/${id}`)
    } catch {
      fetchNotifications({ silent: true })
    }
  }, [notifications, fetchNotifications])

  const clearReadNotifications = useCallback(async () => {
    setNotifications((prev) => prev.filter((n) => !n.is_read))
    try {
      await api.delete('/notifications/clear-read')
    } catch {
      fetchNotifications({ silent: true })
    }
  }, [fetchNotifications])

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      totalCount,
      loading,
      fetchNotifications,
      markAsRead,
      markAllAsRead,
      deleteNotification,
      clearReadNotifications,
    }),
    [
      notifications,
      unreadCount,
      totalCount,
      loading,
      fetchNotifications,
      markAsRead,
      markAllAsRead,
      deleteNotification,
      clearReadNotifications,
    ]
  )

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
}

export function useNotifications() {
  const context = useContext(NotificationContext)
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider')
  }
  return context
}
