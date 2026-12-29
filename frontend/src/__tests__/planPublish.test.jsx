// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { TreatmentPlanCreatePage } from '@/pages/TreatmentPlanCreatePage'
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
