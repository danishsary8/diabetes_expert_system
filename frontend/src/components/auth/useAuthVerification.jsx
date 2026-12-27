import { useEffect, useRef, useState } from 'react'
import { Turnstile } from '@marsidev/react-turnstile'
import { useLanguage } from '@/contexts/LanguageContext'

function VerificationWidget({ siteKey, onToken, reset }) {
  const { t } = useLanguage()
  const container = useRef(null)
  const [compact, setCompact] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [failure, setFailure] = useState(null)

  useEffect(() => {
    if (loaded || failure) return
    const timer = setTimeout(() => setFailure('script'), 15000)
    return () => clearTimeout(timer)
  }, [loaded, failure])

  useEffect(() => {
    const element = container.current
    if (!element || !window.ResizeObserver) return
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      if (width && (width < 300) !== compact) {
        onToken(null)
        setCompact(width < 300)
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [compact, onToken])

  function fail(reason) {
    onToken(null)
    setFailure(reason)
  }

  if (failure) {
    return (
      <div role="alert" className="text-sm text-red-700 dark:text-red-300">
        {t('auth.verificationFailed', 'Verification could not load. Allow Cloudflare and try again.')}
        <button type="button" className="ms-2 font-semibold underline"
          onClick={failure === 'script' ? () => window.location.reload() : reset}>
          {t('auth.verificationRetry', 'Try again')}
        </button>
      </div>
    )
  }

  return (
    <div ref={container} className="flex w-full min-w-0 justify-center">
      <Turnstile
        siteKey={siteKey}
        options={{ action: 'auth', size: compact ? 'compact' : 'flexible', theme: 'auto', responseField: false, retry: 'never' }}
        scriptOptions={{ onError: () => fail('script') }}
        onWidgetLoad={() => setLoaded(true)}
        onSuccess={token => { setLoaded(true); onToken(token) }}
        onExpire={() => onToken(null)}
        onTimeout={() => fail('challenge')}
        onUnsupported={() => fail('challenge')}
        onError={() => { fail('challenge'); return true }}
      />
    </div>
  )
}

export function useAuthVerification() {
  const { t } = useLanguage()
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim()
  const [token, setToken] = useState(null)
  const [attempt, setAttempt] = useState(0)

  function reset() {
    setToken(null)
    setAttempt(n => n + 1)
  }

  function onFailure(error) {
    if (siteKey) reset()
    const code = error?.response?.data?.error?.code
    if (code === 'turnstile_unavailable') {
      return t('auth.verificationUnavailable', 'Verification is temporarily unavailable. Please try again.')
    }
    if (code === 'turnstile_required' || code === 'turnstile_invalid') {
      return t('auth.verificationInvalid', 'Please complete verification again.')
    }
    return null
  }

  return {
    ready: !siteKey || Boolean(token),
    fields: siteKey ? { turnstile_token: token } : {},
    onFailure,
    reset,
    widget: siteKey ? <VerificationWidget key={attempt} siteKey={siteKey} onToken={setToken} reset={reset} /> : null,
  }
}
