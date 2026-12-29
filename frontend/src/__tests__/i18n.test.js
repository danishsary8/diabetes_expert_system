import { describe, expect, it, vi } from 'vitest'
import { exactTextMap, isLanguageLoaded, loadLanguage, translate } from '@/lib/i18n'

describe('translations load per language', () => {
  it('loads a language only when asked, then translates with it', async () => {
    expect(isLanguageLoaded('en')).toBe(false)
    await loadLanguage('en')
    expect(isLanguageLoaded('en')).toBe(true)
    expect(translate('en', 'nav.dashboard')).toBe('Dashboard')
  })

  it('loads Khmer with its exact-text map', async () => {
    await loadLanguage('km')
    expect(translate('km', 'nav.dashboard')).not.toBe('Dashboard')
    expect(translate('km', 'patientHome.overview.carePlan')).toBe('ផែនការថែទាំ')
    expect(translate('km', 'patientHome.overview.noPlan')).toBe('មិនទាន់មានផែនការថែទាំ')
    expect(Object.keys(exactTextMap).length).toBeGreaterThan(100)
  })

  it('fills in values and falls back to the given text for unknown keys', async () => {
    await loadLanguage('en')
    expect(translate('en', 'no.such.key', 'Hello {{name}}', { name: 'Lina' })).toBe('Hello Lina')
    expect(translate('en', 'no.such.key')).toBe('no.such.key')
  })

  it('shares one download when asked twice before it finishes', async () => {
    vi.resetModules()
    const fresh = await import('@/lib/i18n')
    const first = fresh.loadLanguage('km')
    expect(fresh.loadLanguage('km')).toBe(first)
    await first
    expect(fresh.isLanguageLoaded('km')).toBe(true)
  })
})
