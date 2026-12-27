import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import api, { getApiData, getApiErrorMessage, setAuthTokens } from '../api/client'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { LanguageSwitcher } from '@/components/auth/LanguageSwitcher'
import './login.css'
import { useAuthVerification } from '@/components/auth/useAuthVerification'
import { GoogleAuthButton, GoogleIcon } from '@/components/auth/GoogleAuthButton'

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID
const demoMode = ['1', 'true', 'yes', 'on'].includes(
  String(import.meta.env.VITE_DEMO_MODE || '').trim().toLowerCase()
)

export function LoginPage() {
  const { setUser, loginWithGoogle } = useAuth()
  const { language, t } = useLanguage()
  const [help, setHelp] = useState(false)
  const [savedEmail] = useState(() => {
    try { return localStorage.getItem('remembered-email') || '' } catch { return '' }
  })
  const navigate = useNavigate()
  const verification = useAuthVerification()

  const [formData, setFormData] = useState({
    email: savedEmail || (demoMode ? 'doctor@example.com' : ''),
    password: demoMode ? 'doctor123' : '',
    rememberMe: Boolean(savedEmail),
  })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [step, setStep] = useState('email')
  const emailInput = useRef(null)
  const passwordInput = useRef(null)
  const googleHeading = useRef(null)
  const movingFocus = useRef(false)
  const flowVersion = useRef(0)
  const currentVersion = flowVersion.current

  useEffect(() => {
    if (!movingFocus.current) return
    movingFocus.current = false
    const target = { email: emailInput, password: passwordInput, google: googleHeading }[step]
    target.current?.focus()
  }, [step])

  function goTo(nextStep) {
    flowVersion.current += 1
    verification.reset()
    setError('')
    setHelp(false)
    setShowPassword(false)
    if (nextStep === 'email') setFormData(current => ({ ...current, password: '' }))
    movingFocus.current = true
    setStep(nextStep)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (loading) return
    if (step === 'email') {
      if (emailInput.current?.reportValidity()) goTo('password')
      return
    }
    if (step !== 'password' || !verification.ready || !formData.password) return

    setLoading(true)
    setError('')

    try {
      const response = await api.post('/auth/login', {
        email: formData.email,
        password: formData.password,
        ...verification.fields,
      })
      const data = getApiData(response)
      setAuthTokens(data.access_token || data.token, data.refresh_token)
      try {
        if (formData.rememberMe) localStorage.setItem('remembered-email', formData.email)
        else localStorage.removeItem('remembered-email')
      } catch { /* Storage is optional. */ }
      setUser(data.user)
      navigate('/dashboard')
    } catch (err) {
      setError(verification.onFailure(err) || getApiErrorMessage(err, t('auth.errorLoginFailed', 'Login failed')))
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogleSuccess(tokenOrCredential) {
    const token = tokenOrCredential?.access_token || tokenOrCredential?.credential || tokenOrCredential
    if (flowVersion.current !== currentVersion || !token || !verification.ready || loading) return
    setLoading(true)
    setError('')
    try {
      const user = await loginWithGoogle(token, verification.fields)
      if (user?.role === 'patient' && !user?.profile_completed) {
        navigate('/profile-setup')
      } else {
        navigate('/dashboard')
      }
    } catch (err) {
      setError(verification.onFailure(err) || getApiErrorMessage(err, t('auth.errorGoogleLoginFailed', 'Google sign-in failed. Please try again.')))
    } finally {
      setLoading(false)
    }
  }

  function handleGoogleError(err) {
    if (flowVersion.current !== currentVersion) return
    console.error('Google login error:', err)
    setError(t('auth.errorGoogleLoginFailed', 'Google sign-in failed. Please try again.'))
  }

  return (
    <main className="login-scene" lang={language}>
      <header>
        <div className="login-brand">
          <svg viewBox="0 0 48 64" aria-hidden="true">
            <path fill="#1054ed" d="M24 1C15 15 1 30 1 41a23 23 0 0 0 46 0C47 30 33 15 24 1Z"/>
            <path stroke="white" strokeWidth="7" d="M24 29v23M13 40.5h22"/>
          </svg>
          <div><strong>Diabetes Expert System</strong>{t('auth.clinicalSubtitle', 'Clinical decision support')}</div>
        </div>
        <LanguageSwitcher className="login-language" />
      </header>
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-heading">
          <h1 ref={googleHeading} tabIndex={step === 'google' ? -1 : undefined}>
            {step === 'password' ? t('auth.enterPassword', 'Enter your password')
              : step === 'google' ? t('auth.signinWithGoogle', 'Sign in with Google')
              : t('auth.welcomeHeading', 'Welcome back')}
          </h1>
          {step === 'email' && t('auth.emailStepSubtitle', 'Enter your email to continue')}
        </div>

        {step === 'email' && <>
          <div>
            <label htmlFor="login-email">{t('auth.emailLabel', 'Email address')}</label>
            <div className="login-field">
              <Mail aria-hidden="true" />
              <input ref={emailInput} id="login-email" name="username" type="email" autoComplete="username" required
                placeholder={t('auth.enterEmail', 'Enter your email address')} value={formData.email}
                onChange={e => setFormData({...formData, email: e.target.value})} />
            </div>
          </div>
          <button className="login-submit" type="submit" disabled={!formData.email.trim() || loading}>
            {t('auth.continueLogin', 'Continue')}
          </button>
          {googleClientId && <>
            <div className="login-divider">{t('auth.orDivider', 'or')}</div>
            {verification.widget ? (
              <button type="button" className="login-google login-google-entry" disabled={loading} onClick={() => goTo('google')}>
                <GoogleIcon /> {t('auth.signinWithGoogle', 'Sign in with Google')}
              </button>
            ) : (
              <GoogleAuthButton className="login-google" mode="signin" onSuccess={handleGoogleSuccess}
                onError={handleGoogleError} disabled={loading} />
            )}
          </>}
          <p className="text-center">{t('auth.noAccount', "Don't have an account?")}{' '}
            <Link to="/sign-up" state={{ authTransition: 'to-register' }}>{t('auth.createAction', 'Create account')}</Link>
          </p>
        </>}

        {step === 'password' && <>
          <div className="login-identity">
            <UserRound aria-hidden="true" />
            <span>{formData.email}</span>
            <button type="button" disabled={loading} onClick={() => goTo('email')}>{t('auth.changeEmail', 'Change')}</button>
          </div>
          <input type="text" name="username" autoComplete="username" value={formData.email} readOnly hidden />
          <div>
            <label htmlFor="login-password">{t('auth.passwordLabel', 'Password')}</label>
            <div className="login-field">
              <LockKeyhole aria-hidden="true" />
              <input ref={passwordInput} id="login-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required
                placeholder={t('auth.enterPassword', 'Enter your password')} value={formData.password}
                onChange={e => setFormData({...formData, password: e.target.value})} />
              <button type="button" aria-label={showPassword ? t('auth.concealPassword', 'Hide password') : t('auth.revealPassword', 'Show password')}
                onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff /> : <Eye />}</button>
            </div>
          </div>
          <div className="login-options">
            <label><input type="checkbox" checked={formData.rememberMe}
              onChange={e => setFormData({...formData, rememberMe: e.target.checked})} />
              {t('auth.rememberMe', 'Remember me')}
            </label>
            <button type="button" aria-expanded={help} onClick={() => setHelp(!help)}>
              {t('auth.passwordHelp', 'Forgot password?')}
            </button>
          </div>
          {help && <p>{t('auth.passwordAdvice', 'Contact your account administrator for help recovering access.')}</p>}
        </>}

        {step !== 'email' && verification.widget && (
          <div><strong>{t('auth.challengeTitle', 'Security check')}</strong>{verification.widget}</div>
        )}
        {error && <p role="alert" className="text-red-700">{error}</p>}

        {step === 'password' && (
          <button className="login-submit" type="submit" disabled={!formData.password || loading || !verification.ready}>
            {loading ? t('auth.signingIn', 'Signing in...') : t('auth.signInAction', 'Sign in')}
          </button>
        )}
        {step === 'google' && <>
          <GoogleAuthButton className="login-google" mode="signin" onSuccess={handleGoogleSuccess}
            onError={handleGoogleError} disabled={loading || !verification.ready} />
          <button className="login-back" type="button" disabled={loading} onClick={() => goTo('email')}>
            {t('auth.backToEmail', 'Back to email sign-in')}
          </button>
        </>}
      </form>
    </main>
  )
}
