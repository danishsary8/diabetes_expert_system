import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { DEFAULT_LANGUAGE, LANGUAGE_STORAGE_KEY, isLanguageLoaded, loadLanguage, normalizeLanguage, translate, translateExact } from '@/lib/i18n'

const LanguageContext = createContext(null)

export function getStoredLanguage() {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE
  try {
    return normalizeLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY))
  } catch {
    return DEFAULT_LANGUAGE
  }
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(getStoredLanguage)
  // Strings are loaded per language; render once the active one is ready so
  // the first paint is already translated (main.jsx starts the download early).
  const [ready, setReady] = useState(() => isLanguageLoaded(getStoredLanguage()))

  useEffect(() => {
    if (ready) return undefined
    let cancelled = false
    loadLanguage(language)
      .catch((error) => console.error('Could not load translations', error))
      .finally(() => { if (!cancelled) setReady(true) })
    return () => { cancelled = true }
  }, [language, ready])

  useEffect(() => {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
    document.documentElement.lang = language
    document.documentElement.dataset.language = language
  }, [language])

  const value = useMemo(() => ({
    language,
    isKhmer: language === 'km',
    // Switch only after the new language's strings arrive, so the page
    // never shows raw keys in between.
    setLanguage: (nextLanguage) => {
      const next = normalizeLanguage(nextLanguage)
      loadLanguage(next)
        .catch((error) => console.error('Could not load translations', error))
        .finally(() => setLanguage(next))
    },
    t: (key, valuesOrFallback, maybeValues) => translate(language, key, valuesOrFallback, maybeValues),
    tExact: (text) => translateExact(language, text),
  }), [language])

  return <LanguageContext.Provider value={value}>{ready ? children : null}</LanguageContext.Provider>
}

export function useLanguage() {
  const context = useContext(LanguageContext)

  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider')
  }

  return context
}
