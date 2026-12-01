// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { RoleGuard } from '@/components/guards/RoleGuard'
import { ProtectedRoute } from '@/components/guards/ProtectedRoute'

afterEach(cleanup)

function renderAt(element, path = '/secret') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/secret" element={element} />
        <Route path="/login" element={<p>login page</p>} />
        <Route path="/unauthorized" element={<p>unauthorized page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const doctor = { role: 'doctor', roles: ['doctor'], permissions: ['patient.view', 'patient.manage', 'diagnosis.review_any'] }
const patient = { role: 'patient', roles: ['patient'], permissions: ['patient.view_own', 'diagnosis.run'] }
const nurse = { role: 'nurse', roles: ['nurse'], permissions: ['patient.view', 'patient.manage'] }

describe('ProtectedRoute', () => {
  it('sends signed-out visitors to the login page', () => {
    renderAt(<ProtectedRoute user={null}><p>secret</p></ProtectedRoute>)
    expect(screen.getByText('login page')).toBeTruthy()
  })

  it('shows the page to a signed-in user', () => {
    renderAt(<ProtectedRoute user={patient}><p>secret</p></ProtectedRoute>)
    expect(screen.getByText('secret')).toBeTruthy()
  })
})

describe('RoleGuard', () => {
  it('lets a doctor open the treatment plan planner', () => {
    renderAt(<RoleGuard user={doctor} notRoles={['patient', 'nurse']} permissions={['patient.manage']}><p>planner</p></RoleGuard>)
    expect(screen.getByText('planner')).toBeTruthy()
  })

  it('keeps patients and nurses out of the planner', () => {
    for (const user of [patient, nurse]) {
      cleanup()
      renderAt(<RoleGuard user={user} notRoles={['patient', 'nurse']} permissions={['patient.manage']}><p>planner</p></RoleGuard>)
      expect(screen.queryByText('planner')).toBeNull()
      expect(screen.getByText('unauthorized page')).toBeTruthy()
    }
  })

  it('needs every permission by default, and any one with permissionMode="any"', () => {
    renderAt(<RoleGuard user={patient} permissions={['diagnosis.run', 'diagnosis.review_any']}><p>page</p></RoleGuard>)
    expect(screen.getByText('unauthorized page')).toBeTruthy()
    cleanup()
    renderAt(<RoleGuard user={patient} permissions={['diagnosis.run', 'diagnosis.review_any']} permissionMode="any"><p>page</p></RoleGuard>)
    expect(screen.getByText('page')).toBeTruthy()
  })

  it('requires one of the listed roles', () => {
    renderAt(<RoleGuard user={patient} roles={['doctor', 'admin']}><p>page</p></RoleGuard>)
    expect(screen.getByText('unauthorized page')).toBeTruthy()
  })
})
