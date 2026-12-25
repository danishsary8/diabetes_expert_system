// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { LanguageProvider, useLanguage } from '@/contexts/LanguageContext'
import { isLanguageLoaded } from '@/lib/i18n'
import en from '@/locales/en.json'
import km from '@/locales/km.json'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function Title() {
  const { t } = useLanguage()
  return <h1>{t('landing.title')}</h1>
}

it.each([['km', km], ['en', en]])('renders %s immediately and loads the full catalog on exit', async (lang, catalog) => {
  if (lang === 'en') localStorage.setItem('app-language', lang)
  const view = render(<LanguageProvider landingOnly><Title /></LanguageProvider>)
  expect(view.getByRole('heading').textContent).toBe(catalog.landing.title)
  expect(isLanguageLoaded(lang)).toBe(false)
  view.rerender(<LanguageProvider><Title /></LanguageProvider>)
  expect((await view.findByRole('heading')).textContent).toBe(catalog.landing.title)
  expect(isLanguageLoaded(lang)).toBe(true)
})
