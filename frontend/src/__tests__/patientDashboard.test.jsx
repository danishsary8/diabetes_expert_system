// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import api from '@/api/client'
import { PatientDashboardPage } from '@/pages/dashboard/PatientDashboardPage'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 1 } }) }))
vi.mock('@/contexts/LanguageContext', () => {
  const language = { language: 'en', t: (key, fallback) => typeof fallback === 'string' ? fallback : key, tExact: text => text }
  return { useLanguage: () => language }
})
vi.mock('recharts', async importOriginal => ({ ...await importOriginal(), ResponsiveContainer: () => null }))

it('shows a recoverable error instead of empty history and retries the summary', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url === '/patients/mine') return { data: { success: true, data: {} } }
    throw new Error('Service unavailable')
  })
  const view = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PatientDashboardPage /></MemoryRouter>)
  try {
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText('No assessment yet')).toBeNull()
    get.mockResolvedValueOnce({ data: { success: true, data: [{ id: 42, diagnosis: 'Test assessment', facts: {} }] } })
    fireEvent.click(retry)
    expect(await screen.findByText('Test assessment')).toBeTruthy()
    expect(get).toHaveBeenLastCalledWith('/diagnosis/mine', expect.objectContaining({
      params: { view: 'dashboard', limit: 1 }, timeout: 65000,
    }))
  } finally {
    view.unmount()
    get.mockRestore()
  }
})

it('bounds the entire load, including delayed retries, and ignores an obsolete response', async () => {
  vi.useFakeTimers()
  let finishFirst
  let firstSignal
  let summaries = 0
  const get = vi.spyOn(api, 'get').mockImplementation((url, options) => {
    if (url === '/patients/mine') return new Promise(() => {})
    if (++summaries === 1) {
      firstSignal = options.signal
      return new Promise(resolve => { finishFirst = resolve })
    }
    return Promise.resolve({ data: { success: true, data: [{ id: 1, diagnosis: 'Current', facts: {} }] } })
  })
  const view = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PatientDashboardPage /></MemoryRouter>)
  try {
    expect(screen.getByRole("link", { name: "Health check" }).getAttribute("href")).toBe("/diagnosis")
    expect(screen.getByRole("link", { name: "Diabetes Guide" }).getAttribute("href")).toBe("/guide")
    await act(() => vi.advanceTimersByTimeAsync(4000))
    expect(screen.getByRole('status').textContent).toMatch(/taking longer/)
    expect(firstSignal.aborted).toBe(false)
    await act(() => vi.advanceTimersByTimeAsync(71000))
    expect(firstSignal.aborted).toBe(true)
    expect(screen.getByRole('alert').textContent).toMatch(/in time/)
    expect(screen.queryByText('No assessment yet')).toBeNull()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
    await act(async () => finishFirst({ data: { success: true, data: [] } }))
    expect(screen.getByText('Current')).toBeTruthy()
  } finally {
    view.unmount()
    get.mockRestore()
    vi.useRealTimers()
  }
})

it('lets a slow summary finish without making a second request', async () => {
  vi.useFakeTimers()
  let resolveSummary
  const get = vi.spyOn(api, 'get').mockImplementation(url => {
    if (url === '/patients/mine') return Promise.resolve({ data: {} })
    return new Promise(resolve => { resolveSummary = resolve })
  })
  const view = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PatientDashboardPage /></MemoryRouter>)
  try {
    await act(() => vi.advanceTimersByTimeAsync(55000))
    expect(screen.getByRole('status')).toBeTruthy()
    await act(async () => resolveSummary({ data: { success: true, data: [{ id: 2, diagnosis: 'Delayed result', facts: {} }] } }))
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(screen.getByText('Delayed result')).toBeTruthy()
    expect(get.mock.calls.filter(([url]) => url === '/diagnosis/mine')).toHaveLength(1)
  } finally {
    view.unmount()
    get.mockRestore()
    vi.useRealTimers()
  }
})
