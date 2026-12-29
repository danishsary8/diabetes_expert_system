// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { TreatmentPlanCreatePage } from '@/pages/TreatmentPlanCreatePage'
import { CarePlanAppointments } from '@/components/dashboard/patient/CarePathHubComponents'
import { createTreatmentPlan } from '@/lib/treatmentPlanStore'
import api from '@/api/client'

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { name: 'Test', role: 'doctor', permissions: ['patient.manage'] } }),
}))
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (_, fallback) => fallback }) }))
vi.mock('@/lib/treatmentPlanStore', () => ({ createTreatmentPlan: vi.fn() }))
vi.mock('@/lib/toast', () => ({ notify: { success: vi.fn(), error: vi.fn() } }))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

it('requires a protocol name before publishing a plan for the selected patient', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: [] })
  const state = { initialData: { patientRecordId: 7 } }
  render(<MemoryRouter initialEntries={[{ pathname: '/create', state }]}><TreatmentPlanCreatePage /></MemoryRouter>)
  const name = screen.getByPlaceholderText('e.g. Intensive Glycemic Stabilization Protocol')
  const publish = screen.getByRole('button', { name: 'Save & Publish Plan' })
  fireEvent.change(name, { target: { value: '' } })
  fireEvent.click(publish)
  expect(createTreatmentPlan).not.toHaveBeenCalled()
  fireEvent.change(name, { target: { value: 'Follow up' } })
  fireEvent.click(publish)
  await waitFor(() => expect(createTreatmentPlan).toHaveBeenCalledTimes(1))
  expect(createTreatmentPlan).toHaveBeenCalledWith(expect.objectContaining({
    patientRecordId: 7, protocolName: 'Follow up',
  }))
})

it('starts a new plan and its procedures on the Cambodian calendar date', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2025-12-31T17:00:00Z'))
  vi.spyOn(api, 'get').mockResolvedValue({ data: [] })
  const state = { initialData: { patientRecordId: 7 } }
  render(<MemoryRouter initialEntries={[{ pathname: '/create', state }]}><TreatmentPlanCreatePage /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Save & Publish Plan' }))
  await waitFor(() => expect(createTreatmentPlan).toHaveBeenCalledOnce())
  const plan = createTreatmentPlan.mock.calls[0][0]
  expect(plan.startDate).toBe('2026-01-01')
  expect(plan.procedures.map(item => item.scheduledDate)).toEqual(Array(3).fill('2026-01-01'))
})

it('removes yesterday from upcoming appointments at Cambodian midnight', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2025-12-31T16:59:59Z'))
  const plan = { procedures: [
    { id: 1, title: 'December visit', scheduledDate: '2025-12-31', status: 'Scheduled' },
    { id: 2, title: 'January visit', scheduledDate: '2026-01-01', status: 'Scheduled' },
  ] }
  const appointments = () => <CarePlanAppointments plan={plan} t={(_, fallback) => fallback} />
  const view = render(appointments())
  expect(screen.getByText('December visit')).toBeTruthy()
  vi.setSystemTime(new Date('2025-12-31T17:00:00Z'))
  view.rerender(appointments())
  expect(screen.queryByText('December visit')).toBeNull()
  expect(screen.getByText('January visit')).toBeTruthy()
})
