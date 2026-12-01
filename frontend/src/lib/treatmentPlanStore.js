/**
 * Treatment plans live on the server (`/api/treatment-plans`): clinicians
 * write them, and each patient reads only their own. They used to be kept in
 * this browser's localStorage, so a plan never reached the patient.
 */
import api, { getApiData } from '@/api/client'

const LEGACY_STORAGE_KEY = 'des_treatment_plans_v1'

/** Drop the old browser-only copy once; the server is the source of truth now. */
export function clearLegacyTreatmentPlans() {
  try {
    window.localStorage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // Storage can be unavailable (private mode); nothing to clean then.
  }
}

/** Every plan the signed-in user may see (all for clinicians, own for patients). */
export async function fetchTreatmentPlans() {
  clearLegacyTreatmentPlans()
  const response = await api.get('/treatment-plans')
  return getApiData(response) || []
}

/** The signed-in patient's latest plan, or null when their doctor hasn't written one. */
export async function fetchMyTreatmentPlan() {
  clearLegacyTreatmentPlans()
  const response = await api.get('/treatment-plans/mine')
  const plan = getApiData(response)
  return plan && plan.id ? plan : null
}

export async function createTreatmentPlan(planData) {
  const response = await api.post('/treatment-plans', planData)
  return getApiData(response)
}

export async function updateTreatmentPlan(id, updates) {
  const response = await api.patch(`/treatment-plans/${id}`, updates)
  return getApiData(response)
}
