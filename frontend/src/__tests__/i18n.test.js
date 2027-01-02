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

  it('renders Khmer question progress with both numbers and keeps distinct lab thresholds', async () => {
    await loadLanguage('km')
    expect(translate('km', 'assessment.interview.questionProgress', { current: 2, total: 27 }))
      .toBe('សំណួរទី 2 ក្នុងចំណោម 27')
    expect(translate('km', 'assessment.labs.fastingNormal')).toContain('< 100')
    expect(translate('km', 'assessment.labs.hba1cNormal')).toContain('< 5.7%')
    expect(translate('km', 'assessment.labs.ogttNormal')).toContain('< 140')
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
