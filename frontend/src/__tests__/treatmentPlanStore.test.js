import { beforeEach, describe, expect, it, vi } from 'vitest'

// Plans now come from the server; stub the API client.
const get = vi.fn()
const post = vi.fn()
vi.mock('@/api/client', () => ({
  default: { get: (...args) => get(...args), post: (...args) => post(...args), patch: vi.fn() },
  getApiData: (response) => response?.data?.data ?? null,
}))

const { fetchMyTreatmentPlan, fetchTreatmentPlans, createTreatmentPlan } = await import('@/lib/treatmentPlanStore')

function installStorage() {
  const store = new Map([['des_treatment_plans_v1', '[{"patientName":"old"}]']])
  globalThis.window = globalThis.window || {}
  globalThis.window.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  }
  return store
}

describe('treatment plan store', () => {
  let store
  beforeEach(() => {
    get.mockReset()
    post.mockReset()
    store = installStorage()
  })

  it('returns the patient plan from the server', async () => {
    get.mockResolvedValue({ data: { success: true, data: { id: 7, patientName: 'John' } } })
    await expect(fetchMyTreatmentPlan()).resolves.toMatchObject({ id: 7 })
    expect(get).toHaveBeenCalledWith('/treatment-plans/mine')
  })

  it('returns null when the doctor has not written a plan yet', async () => {
    get.mockResolvedValue({ data: { success: true, data: {} } })
    await expect(fetchMyTreatmentPlan()).resolves.toBeNull()
  })

  it('removes the old browser-only plans', async () => {
    get.mockResolvedValue({ data: { success: true, data: [] } })
    await expect(fetchTreatmentPlans()).resolves.toEqual([])
    expect(store.has('des_treatment_plans_v1')).toBe(false)
  })

  it('creates plans through the API', async () => {
    post.mockResolvedValue({ data: { success: true, data: { id: 9 } } })
    await expect(createTreatmentPlan({ patientRecordId: 3 })).resolves.toEqual({ id: 9 })
    expect(post).toHaveBeenCalledWith('/treatment-plans', { patientRecordId: 3 })
  })
})
