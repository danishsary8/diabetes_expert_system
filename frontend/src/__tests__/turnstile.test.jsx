// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import api from '@/api/client'
import { LoginPage } from '@/pages/LoginPage'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({}) }))
vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'en', t: (_, fallback) => fallback }),
}))
vi.mock('@/components/auth/LanguageSwitcher', () => ({ LanguageSwitcher: () => null }))
vi.mock('@/components/auth/AuthShowcasePanel', () => ({ AuthShowcasePanel: () => null }))
vi.mock('@marsidev/react-turnstile', () => ({
  Turnstile: ({ onSuccess, onExpire, onError }) => (
    <div>
      <button type="button" onClick={() => onSuccess('example-token')}>Verify</button>
      <button type="button" onClick={onExpire}>Expire</button>
      <button type="button" onClick={onError}>Fail</button>
    </div>
  ),
}))

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

function form(siteKey) {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', siteKey)
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><LoginPage /></MemoryRouter>)
  fireEvent.change(screen.getByPlaceholderText('Enter your email address'), { target: { value: 'user@example.org' } })
  fireEvent.change(screen.getByPlaceholderText('Enter your password'), { target: { value: 'example' } })
  return document.querySelector('button[type=submit]')
}

it('requires a fresh token for every login, including keyboard submission', async () => {
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('login failed'))
  const submit = form('test-key')
  expect(submit.disabled).toBe(true)
  fireEvent.submit(submit.form)
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Verify'))
  expect(submit.disabled).toBe(false)
  fireEvent.click(screen.getByText('Expire'))
  expect(submit.disabled).toBe(true)
  fireEvent.click(screen.getByText('Verify'))
  fireEvent.click(submit)
  await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/login', expect.objectContaining({ turnstile_token: 'example-token' })))
  await screen.findByText('Login failed')
  expect(submit.disabled).toBe(true)
})

it('keeps login available without a configured site key', () => {
  expect(form('').disabled).toBe(false)
  expect(screen.queryByText('Verify')).toBeNull()
})

it('blocks submission on a widget error and lets the user retry', () => {
  const submit = form('test-key')
  fireEvent.click(screen.getByText('Verify'))
  fireEvent.click(screen.getByText('Fail'))
  expect(submit.disabled).toBe(true)
  fireEvent.click(screen.getByText('Try again'))
  expect(submit.disabled).toBe(true)
  fireEvent.click(screen.getByText('Verify'))
  expect(submit.disabled).toBe(false)
})
