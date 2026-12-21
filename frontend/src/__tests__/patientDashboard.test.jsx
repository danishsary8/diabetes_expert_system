// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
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
      params: { view: 'dashboard', limit: 1 },
    }))
  } finally {
    view.unmount()
    get.mockRestore()
  }
})
