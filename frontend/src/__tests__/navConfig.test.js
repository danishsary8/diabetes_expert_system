import { describe, expect, it } from 'vitest'
import { getVisibleNavItems, userHasStaffRole } from '@/lib/nav-config'

const paths = (user) => getVisibleNavItems(user, 'en').map((item) => item.to)

describe('sidebar navigation', () => {
  it('shows patients their own pages, never clinical tools', () => {
    const patient = { role: 'patient', roles: ['patient'], permissions: ['patient.view_own', 'diagnosis.run', 'diagnosis.view_own'] }
    const visible = paths(patient)
    expect(visible).toContain('/care-plan')
    expect(visible).not.toContain('/patients')
    expect(visible).not.toContain('/treatment-plans')
    expect(visible).not.toContain('/users')
  })

  it('shows clinicians the clinical workspace', () => {
    const doctor = { role: 'doctor', roles: ['doctor'], permissions: ['patient.view', 'patient.manage', 'diagnosis.run', 'diagnosis.review_any', 'rule.view'] }
    const visible = paths(doctor)
    expect(visible).toEqual(expect.arrayContaining(['/dashboard', '/patients', '/treatment-plans', '/review']))
    expect(visible).not.toContain('/care-plan')
  })

  it('tells staff and patients apart', () => {
    expect(userHasStaffRole({ roles: ['patient'] })).toBe(false)
    expect(userHasStaffRole({ roles: ['nurse'] })).toBe(true)
    expect(userHasStaffRole(null)).toBe(false)
  })
})
