// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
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
    if (url !== '/diagnosis/mine') return { data: { success: true, data: url === '/patients/mine' ? {} : null } }
    throw new Error('Service unavailable')
  })
  const view = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PatientDashboardPage /></MemoryRouter>)
  try {
    const retry = await screen.findByRole('button', { name: 'Try again' })
    expect(screen.queryByText('No assessment yet')).toBeNull()
    get.mockResolvedValueOnce({ data: { success: true, data: [{ id: 42, diagnosis: 'Test assessment', facts: {} }] } })
    fireEvent.click(retry)
    expect(await screen.findByText('Test assessment')).toBeTruthy()
    expect(get).toHaveBeenCalledWith('/diagnosis/mine', expect.objectContaining({
      params: { limit: 20 }, timeout: 65000,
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
    if (url !== '/diagnosis/mine') return Promise.resolve({ data: { success: true, data: url === '/patients/mine' ? {} : null } })
    if (++summaries === 1) {
      firstSignal = options.signal
      return new Promise(resolve => { finishFirst = resolve })
    }
    return Promise.resolve({ data: { success: true, data: [{ id: 1, diagnosis: 'Current', facts: {} }] } })
  })
  const view = render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><PatientDashboardPage /></MemoryRouter>)
  try {
    expect(screen.getByRole("link", { name: "Start assessment" }).getAttribute("href")).toBe("/diagnosis")
    expect(screen.getByRole("link", { name: "Open guide" }).getAttribute("href")).toBe("/guide")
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
    if (url !== '/diagnosis/mine') return Promise.resolve({ data: { success: true, data: url === '/patients/mine' ? {} : null } })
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

it('renders only saved readings and keeps them visible when the care plan request fails', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async url => {
    if (url === '/treatment-plans/mine') throw Object.assign(new Error('Service unavailable'), { response: { status: 503 } })
    return { data: { success: true, data: url === '/patients/mine'
      ? { profile_completed: false, smoking: false }
      : [
          { id: 2, created_at: '2026-12-28T08:00:00Z', diagnosis: 'Saved assessment', facts: { hba1c: 5.2 } },
          { id: 1, created_at: '2026-12-22T08:00:00Z', facts: { fasting_glucose: 97 } },
        ] } }
  })
  const view = render(<MemoryRouter><PatientDashboardPage /></MemoryRouter>)
  try {
    expect(await screen.findByText('Saved assessment')).toBeTruthy()
    expect(within(screen.getByRole('heading', { name: 'Fasting glucose', level: 3 }).parentElement).getByText('97')).toBeTruthy()
    expect(screen.getByText('5.2')).toBeTruthy()
    expect(screen.queryByText('118')).toBeNull()
    expect(screen.getAllByText('Not recorded')).toHaveLength(5)
    expect(screen.getByRole('alert').textContent).toMatch(/could not load/)
    expect(screen.queryByText('No care plan yet')).toBeNull()
    expect(screen.getByText('HTTP 503')).toBeTruthy()
  } finally {
    view.unmount()
    get.mockRestore()
  }
})

it.each([
  [{}, 'No care plan yet'],
  [null, 'No care plan yet'],
  [{ id: 7 }, 'Your care plan is available'],
  [{ unexpected: true }, 'The API returned an unexpected response.'],
])('handles care plan responses with data %j', async (plan, expected) => {
  const get = vi.spyOn(api, 'get').mockImplementation(async url => ({
    data: { success: true, data: url === '/treatment-plans/mine' ? plan : url === '/diagnosis/mine' ? [] : {} },
  }))
  const view = render(<MemoryRouter><PatientDashboardPage /></MemoryRouter>)
  try {
    expect(await screen.findByText(expected)).toBeTruthy()
  } finally {
    view.unmount()
    get.mockRestore()
  }
})

it('helps a first-time patient start without showing an empty measurement dashboard', async () => {
  const get = vi.spyOn(api, 'get').mockImplementation(async url => ({
    data: { success: true, data: url === '/diagnosis/mine' ? [] : {} },
  }))
  const view = render(<MemoryRouter><PatientDashboardPage /></MemoryRouter>)
  try {
    expect(await screen.findByRole('heading', { name: 'How the health check works' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Start assessment' }).getAttribute('href')).toBe('/diagnosis')
    expect(screen.queryByRole('heading', { name: 'Health measurements' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Glucose trend' })).toBeNull()
  } finally {
    view.unmount()
    get.mockRestore()
  }
})
