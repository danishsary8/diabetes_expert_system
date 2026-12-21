// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import api from '@/api/client'
import { AuthProvider } from '@/contexts/AuthContext'
import { NotificationProvider } from '@/contexts/NotificationContext'

it('allows a sleeping server to wake without duplicate notification polling', async () => {
  vi.useFakeTimers()
  localStorage.setItem('user', JSON.stringify({ id: 7 }))
  localStorage.setItem('access_token', 'test-access')
  const get = vi.spyOn(api, 'get').mockImplementation(url => new Promise(resolve => {
    const data = url === '/auth/me' ? { id: 7, email: 'patient@example.com' } : { notifications: [] }
    setTimeout(() => resolve({ data: { success: true, data } }), 52000)
  }))
  const view = render(<AuthProvider><NotificationProvider><div /></NotificationProvider></AuthProvider>)
  try {
    await act(() => vi.advanceTimersByTimeAsync(45000))
    window.dispatchEvent(new Event('focus'))
    await act(() => vi.advanceTimersByTimeAsync(7000))
    expect(get).toHaveBeenCalledTimes(2)
    for (const path of ['/auth/me', '/notifications?limit=50']) {
      expect(get).toHaveBeenCalledWith(path, expect.objectContaining({ timeout: 65000 }))
    }
    await act(() => vi.advanceTimersByTimeAsync(38000))
    expect(get).toHaveBeenCalledTimes(3)
    expect(get.mock.calls[2][0]).toBe('/notifications?limit=50')
  } finally {
    view.unmount()
    localStorage.clear()
    get.mockRestore()
    vi.useRealTimers()
  }
})
