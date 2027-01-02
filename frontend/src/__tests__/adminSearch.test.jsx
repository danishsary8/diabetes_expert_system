// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LanguageProvider } from '@/contexts/LanguageContext'
import { loadLanguage } from '@/lib/i18n'
import { AdminPage } from '@/pages/AdminPage'
import api from '@/api/client'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 } }) }))
vi.mock('recharts', () => ({
  Cell: () => null, Pie: () => null, PieChart: () => null,
  ResponsiveContainer: () => null, Tooltip: () => null,
}))

afterEach(() => {
  cleanup()
  localStorage.removeItem('app-language')
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('keeps the filtered user list when the initial request finishes last', async () => {
  localStorage.setItem('app-language', 'en')
  await loadLanguage('en')
  vi.useFakeTimers()
  let finish
  const results = name => ({ data: { success: true, data: [{ id: 2, name, email: name + '@example.com' }] } })
  vi.spyOn(api, 'get').mockImplementation(async url => {
    if (!url.startsWith('/admin/users?')) return { data: [] }
    if (url.includes('search=Lee')) return results('Lee')
    return new Promise(resolve => { finish = () => resolve(results('Alex')) })
  })
  render(<MemoryRouter><LanguageProvider><AdminPage /></LanguageProvider></MemoryRouter>)
  await act(() => vi.advanceTimersByTimeAsync(250))
  fireEvent.change(screen.getByPlaceholderText('Search name, email, or ID...'), { target: { value: 'Lee' } })
  await act(() => vi.advanceTimersByTimeAsync(250))
  expect(screen.getAllByText('Lee').length).toBeGreaterThan(0)
  await act(async () => finish())
  expect(screen.queryAllByText('Alex')).toHaveLength(0)
  expect(screen.getAllByText('Lee').length).toBeGreaterThan(0)
})
