// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import api from '@/api/client'
import { LoginPage } from '@/pages/LoginPage'
import { SignUpPage } from '@/pages/SignUpPage'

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
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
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

it('validates email locally and clears password and verification when changing it', () => {
  const post = vi.spyOn(api, 'post')
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'test-key')
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><LoginPage /></MemoryRouter>)
  const email = screen.getByRole('textbox', { name: 'Email address' })
  fireEvent.change(email, { target: { value: 'invalid' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.queryByLabelText('Password')).toBeNull()
  fireEvent.change(email, { target: { value: 'user@example.org' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'example' } })
  fireEvent.click(screen.getByText('Verify'))
  fireEvent.click(screen.getByRole('button', { name: 'Change' }))
  expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'Email address' }))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByLabelText('Password').value).toBe('')
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'example' } })
  expect(screen.getByRole('button', { name: 'Sign in' }).disabled).toBe(true)
  expect(post).not.toHaveBeenCalled()
})

it('requires matching passwords, explicit consent, and verification for registration', async () => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'test-key')
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('registration failed'))
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><SignUpPage /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'new@example.org' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Test Patient' } })
  fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'test-password' } })
  const confirm = screen.getByLabelText('Confirm password')
  fireEvent.change(confirm, { target: { value: 'mismatch' } })
  const submit = screen.getByRole('button', { name: 'Create account' })
  expect(submit.disabled).toBe(true)
  fireEvent.submit(submit.form)
  fireEvent.click(screen.getByText('Verify'))
  fireEvent.submit(submit.form)
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(submit)
  expect(screen.getByRole('alert').textContent).toBe('Passwords must match.')
  expect(post).not.toHaveBeenCalled()
  fireEvent.change(confirm, { target: { value: 'test-password' } })
  fireEvent.click(submit)
  await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/register', {
    name: 'Test Patient', email: 'new@example.org', password: 'test-password', turnstile_token: 'example-token',
  }))
  await screen.findByText('Registration failed')
  expect(submit.disabled).toBe(true)
})

it('shows verification on the email screen and carries it to password submission', async () => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'test-key')
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('login failed'))
  render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><LoginPage /></MemoryRouter>)
  const verify = screen.getByRole('button', { name: 'Verify' })
  fireEvent.click(verify)
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'user@example.org' } })
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  expect(screen.getByRole('button', { name: 'Verify' })).toBe(verify)
  fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'example' } })
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  await waitFor(() => expect(post).toHaveBeenCalledWith('/auth/login', expect.objectContaining({
    turnstile_token: 'example-token',
  })))
  await screen.findByText('Login failed')
})
