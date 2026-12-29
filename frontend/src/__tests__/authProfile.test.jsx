// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import api from '@/api/client'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.clear()
})

function startProfileRead() {
  const user = { id: 1, email: 'first@example.com', profile_completed: false }
  localStorage.setItem('user', JSON.stringify(user))
  localStorage.setItem('access_token', 'test-access')
  let finish
  vi.spyOn(api, 'get').mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ data: user })
  }))
  const { result } = renderHook(useAuth, { wrapper: AuthProvider })
  return { result, finish, user }
}

it('keeps the newly signed-in account when a previous profile arrives late', async () => {
  const { result, finish } = startProfileRead()
  const next = { id: 2, email: 'second@example.com' }
  act(() => result.current.setUser(next))
  await act(async () => finish())
  expect(result.current.user).toEqual(next)
  expect(JSON.parse(localStorage.getItem('user'))).toEqual(next)
})

it('keeps completed onboarding when the startup profile arrives after refresh', async () => {
  const { result, finish, user } = startProfileRead()
  api.get.mockResolvedValueOnce({ data: { ...user, profile_completed: true } })
  await act(async () => { await result.current.refreshUser() })
  await act(async () => finish())
  expect(result.current.user.profile_completed).toBe(true)
})

it('does not undo an edit made during an explicit refresh', async () => {
  const { result, finish, user } = startProfileRead()
  await act(async () => finish())
  let respond
  api.get.mockImplementationOnce(() => new Promise(resolve => {
    respond = () => resolve({ data: user })
  }))
  const pending = result.current.refreshUser()
  act(() => result.current.updateUser({ email: 'edited@example.com' }))
  await act(async () => {
    respond()
    await pending
  })
  expect(result.current.user.email).toBe('edited@example.com')
})
