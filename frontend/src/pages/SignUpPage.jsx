import { useEffect, useRef, useState } from 'react'
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import api, { getApiData, getApiErrorMessage, setAuthTokens } from '../api/client'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { AuthSceneHeader } from '@/components/auth/AuthSceneHeader'
import './login.css'
import { useAuthVerification } from '@/components/auth/useAuthVerification'
import { GoogleAuthButton, GoogleIcon } from '@/components/auth/GoogleAuthButton'

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

export function SignUpPage() {
  const { setUser, loginWithGoogle } = useAuth()
  const { language, t } = useLanguage()
  const navigate = useNavigate()
  const verification = useAuthVerification()

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    agreeToTerms: false,
  })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [step, setStep] = useState('email')
  const emailInput = useRef(null)
  const stepHeading = useRef(null)
  const flowVersion = useRef(0)
  const currentVersion = flowVersion.current
  const passwordsMatch = formData.password === formData.confirmPassword

  useEffect(() => {
    if (!flowVersion.current) return
    if (step === 'email') emailInput.current?.focus()
    else stepHeading.current?.focus()
  }, [step])

  function changeField(event) {
    const { name, type, value, checked } = event.target
    setFormData(current => ({ ...current, [name]: type === 'checkbox' ? checked : value }))
  }

  function goTo(nextStep) {
    flowVersion.current += 1
    if (nextStep === 'email') verification.reset()
    setError('')
    setShowPassword(false)
    setStep(nextStep)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (loading) return
    if (step === 'email') {
      if (emailInput.current?.reportValidity()) goTo('details')
      return
    }
    if (step !== 'details' || !verification.ready || !formData.agreeToTerms) return
    if (!formData.name.trim() || formData.password.length < 6) return
    if (!passwordsMatch) {
      setError(t('auth.passwordsMustMatch', 'Passwords must match.'))
      return
    }

    setLoading(true)
    setError('')

    try {
      const response = await api.post('/auth/register', {
        name: formData.name.trim(),
        email: formData.email,
        password: formData.password,
        ...verification.fields,
      })
      const data = getApiData(response)
      setAuthTokens(data.access_token || data.token, data.refresh_token)
      setUser(data.user)
      navigate('/profile-setup')
    } catch (err) {
      setError(verification.onFailure(err) || getApiErrorMessage(err, t('auth.errorRegistrationFailed', 'Registration failed')))
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogleSuccess(tokenOrCredential) {
    const token = tokenOrCredential?.access_token || tokenOrCredential?.credential || tokenOrCredential
    if (currentVersion !== flowVersion.current || !token || !verification.ready || loading) return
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
    if (currentVersion !== flowVersion.current) return
    console.error('Google signup error:', err)
    setError(t('auth.errorGoogleLoginFailed', 'Google sign-in failed. Please try again.'))
  }

  return (
    <main className="login-scene signup-scene" lang={language}>
      <AuthSceneHeader />
      <form className="login-card" onSubmit={handleSubmit}>
        <div className="login-heading">
          <h1 ref={stepHeading} tabIndex={-1}>
            {step === 'details' ? t('auth.finishRegistration', 'Finish setting up your account')
              : step === 'google' ? t('auth.signupWithGoogle', 'Sign up with Google')
              : t('auth.createAction', 'Create account')}
          </h1>
          {step === 'email' && t('auth.emailStepSubtitle', 'Enter your email to continue')}
        </div>

        {step === 'email' && <>
          <div>
            <label htmlFor="signup-email">{t('auth.emailLabel', 'Email address')}</label>
            <div className="login-field">
              <Mail aria-hidden="true" />
              <input ref={emailInput} id="signup-email" name="email" type="email" autoComplete="email" required
                placeholder={t('auth.enterEmail', 'Enter your email address')} value={formData.email} onChange={changeField} />
            </div>
          </div>
        </>}

        {step === 'details' && <>
          <div className="login-identity">
            <Mail aria-hidden="true" />
            <span>{formData.email}</span>
            <button type="button" disabled={loading} onClick={() => goTo('email')}>
              {t('auth.changeEmail', 'Change')}
            </button>
          </div>
          <input name="username" autoComplete="username" value={formData.email} readOnly hidden />
          <div>
            <label htmlFor="signup-name">{t('auth.fullNameLabel', 'Full name')}</label>
            <div className="login-field">
              <UserRound aria-hidden="true" />
              <input id="signup-name" name="name" autoComplete="name" required value={formData.name} onChange={changeField} />
            </div>
          </div>
          <div>
            <label htmlFor="signup-password">{t('auth.passwordLabel', 'Password')}</label>
            <div className="login-field">
              <LockKeyhole aria-hidden="true" />
              <input id="signup-password" name="password" type={showPassword ? 'text' : 'password'}
                autoComplete="new-password" required minLength={6} value={formData.password} onChange={changeField}
                aria-describedby="signup-password-hint" />
              <button type="button" onClick={() => setShowPassword(value => !value)}
                aria-label={showPassword ? t('auth.concealPassword', 'Hide password') : t('auth.revealPassword', 'Show password')}>
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <p className="signup-hint" id="signup-password-hint">{t('auth.passwordMinPlaceholder', 'Min 6 chars')}</p>
          </div>
          <div>
            <label htmlFor="signup-confirm">{t('auth.confirmPasswordLabel', 'Confirm password')}</label>
            <div className="login-field">
              <LockKeyhole aria-hidden="true" />
              <input id="signup-confirm" name="confirmPassword" type={showPassword ? 'text' : 'password'}
                autoComplete="new-password" required value={formData.confirmPassword} onChange={changeField} />
            </div>
          </div>
          <div className="login-options">
            <label htmlFor="signup-terms">
              <input id="signup-terms" name="agreeToTerms" type="checkbox" required checked={formData.agreeToTerms} onChange={changeField} />
              {t('auth.agreeTerms', 'I agree to the')}
            </label>
            <Link to="/terms" target="_blank" rel="noopener">{t('auth.termsAndConditions', 'Terms and Conditions')}</Link>
          </div>
        </>}

        {verification.widget && (
          <div className="login-security"><strong>{t('auth.challengeTitle', 'Security check')}</strong>{verification.widget}</div>
        )}
        {error && <p role="alert" className="text-red-700">{error}</p>}

        {step === 'email' && <>
          <button className="login-submit" type="submit" disabled={!formData.email.trim() || loading}>
            {t('auth.continueLogin', 'Continue')}
          </button>
          {googleClientId && <>
            <div className="login-divider">{t('auth.orDivider', 'or')}</div>
            {verification.widget ? (
              <button className="login-google login-google-entry" type="button" onClick={() => goTo('google')} disabled={loading}>
                <GoogleIcon /> {t('auth.signupWithGoogle', 'Sign up with Google')}
              </button>
            ) : (
              <GoogleAuthButton className="login-google" mode="signup" onSuccess={handleGoogleSuccess}
                onError={handleGoogleError} disabled={loading} />
            )}
          </>}
          <p className="text-center">{t('auth.alreadyHaveAccount', 'Already have an account?')}{' '}
            <Link to="/login">{t('auth.signInAction', 'Sign in')}</Link>
          </p>
        </>}
        {step === 'details' && (
          <button className="login-submit" type="submit" disabled={loading || !verification.ready}>
            {loading ? t('auth.creatingAccount', 'Creating account...') : t('auth.createAction', 'Create account')}
          </button>
        )}
        {step === 'google' && <>
          <GoogleAuthButton className="login-google" mode="signup" onSuccess={handleGoogleSuccess}
            onError={handleGoogleError} disabled={loading || !verification.ready} />
          <button className="login-back" type="button" onClick={() => goTo('email')} disabled={loading}>
            {t('auth.backToRegistration', 'Back to email sign-up')}
          </button>
        </>}
      </form>
    </main>
  )
}
