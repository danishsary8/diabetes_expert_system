import { useEffect, useMemo, useRef, useState } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { Link, useNavigate } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Baby,
  Bandage,
  BatteryLow,
  BookOpen,
  Bug,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Contrast,
  Dna,
  Droplets,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  GlassWater,
  Hand,
  HeartPulse,
  Microscope,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
  TrendingDown,
  X,
} from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { cn } from '@/lib/utils'
import {
  DIABETES_TYPES,
  SYMPTOM_CATEGORIES,
  SYMPTOMS_DIRECTORY,
} from '@/data/diabetes-guide-data'
import './diabetes-guide.css'

const ICON_MAP = {
  Droplets,
  GlassWater,
  Activity,
  TrendingDown,
  BatteryLow,
  Eye,
  Hand,
  Bandage,
  Bug,
  Contrast,
  Baby,
  AlertTriangle,
  FlaskConical,
  HeartPulse,
}

export function DiabetesGuidePage() {
  const { t, tExact, isKhmer } = useLanguage()
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState('types') // 'types' | 'symptoms'
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [activeSymptom, setActiveSymptom] = useState(null)
  const symptomTrigger = useRef(null)
  const searchInput = useRef(null)
  const [imageLoaded, setImageLoaded] = useState(false)
  const [imageError, setImageError] = useState(false)

  // Filter symptoms by category and search text
  const filteredSymptoms = useMemo(() => {
    return SYMPTOMS_DIRECTORY.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const name = (item.name || '').toLowerCase()
        const nameKm = (item.nameKm || '').toLowerCase()
        const med = (item.medicalTerm || '').toLowerCase()
        const summary = (item.shortSummary || '').toLowerCase()
        const summaryKm = (item.shortSummaryKm || '').toLowerCase()
        return (
          name.includes(q) ||
          nameKm.includes(q) ||
          med.includes(q) ||
          summary.includes(q) ||
          summaryKm.includes(q)
        )
      }
      return true
    })
  }, [selectedCategory, searchQuery])

  // Reset image loading and error states when inspecting a different symptom
  useEffect(() => {
    setImageLoaded(false)
    setImageError(false)
  }, [activeSymptom?.key])

  const openSymptomByKey = (key, trigger) => {
    const found = SYMPTOMS_DIRECTORY.find((s) => s.key === key)
    if (found) {
      symptomTrigger.current = trigger
      setActiveSymptom(found)
    }
  }

  return (
    <div className="diabetes-guide">
      <section className="guide-hero" aria-labelledby="guide-title">
        <div className="guide-hero-copy">
          <BookOpen className="guide-hero-icon h-6 w-6" aria-hidden="true" />
          <h1 id="guide-title">{t('diabetesGuide.title', 'Diabetes & Symptoms Guide')}</h1>
          <p>{t('diabetesGuide.subtitle', 'Learn about diabetes types, recognize symptoms, and know when to seek care.')}</p>
          <div role="search" className="guide-search">
            <Search className="h-5 w-5 shrink-0" aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              aria-label={t('diabetesGuide.searchLabel', 'Search symptoms')}
              placeholder={t('diabetesGuide.searchPlaceholder', 'Search symptoms, such as thirst')}
              value={searchQuery}
              onChange={(event) => {
                const query = event.target.value
                setSearchQuery(query)
                if (query.trim() && activeTab === 'types') {
                  setSelectedCategory('all')
                  setActiveTab('symptoms')
                }
              }}
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={t('diabetesGuide.clearSearch', 'Clear search')}
                onClick={() => {
                  setSearchQuery('')
                  searchInput.current?.focus()
                }}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        <img className="guide-hero-art" src="/images/diabetes-guide-editorial.webp" alt="" width="960" height="640" />
      </section>

      <div className="guide-toolbar">
        <div className="guide-switch">
          <button type="button" aria-pressed={activeTab === 'types'} onClick={() => setActiveTab('types')}>
            <Dna className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t('diabetesGuide.tabs.types', 'Types of Diabetes')}
          </button>
          <button type="button" aria-pressed={activeTab === 'symptoms'} onClick={() => setActiveTab('symptoms')}>
            <Activity className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t('diabetesGuide.tabs.symptoms', 'Symptoms Directory')}
          </button>
        </div>
        <Link to="/diagnosis" className="guide-assessment">
          {t('assessment.interview.startSelfCheck', 'Start Assessment')}
          <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
        </Link>
      </div>

      {activeTab === 'types' && (
        <section className="guide-panel" aria-label={t('diabetesGuide.tabs.types', 'Types of Diabetes')}>
          <div className="guide-card-grid">
            {DIABETES_TYPES.map((type) => (
              <article key={type.id} className="guide-type" data-type={type.id}>
                <div className="guide-type-header">
                  <span className="guide-type-code">{type.code}</span>
                  <div className="min-w-0">
                    <p className="guide-type-label">{isKhmer ? type.badgeKm : type.badge}</p>
                    <h2>{isKhmer ? type.nameKm : type.name}</h2>
                  </div>
                </div>

                {/* Description */}
                <p className="guide-type-description">
                  {isKhmer ? type.descriptionKm : type.description}
                </p>

                <details className="guide-type-details">
                  <summary>
                    {t('diabetesGuide.typeDetails', 'Clinical details')}
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  </summary>
                  {/* Onset & Reversibility */}
                  <div className="mt-4 grid gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-xs dark:bg-slate-900/60 border border-slate-100 dark:border-slate-800/80">
                    <div>
                      <strong className="font-bold text-slate-900 dark:text-slate-100">
                        {t('diabetesGuide.card.onset', 'Onset Pattern')}:
                      </strong>{' '}
                      <span className="text-slate-600 dark:text-slate-300">
                        {isKhmer ? type.onsetKm : type.onset}
                      </span>
                    </div>
                    <div>
                      <strong className="font-bold text-slate-900 dark:text-slate-100">
                        {t('diabetesGuide.card.reversibility', 'Clinical Outcome')}:
                      </strong>{' '}
                      <span className="text-slate-600 dark:text-slate-300">
                        {isKhmer ? type.reversibilityKm : type.reversibility}
                      </span>
                    </div>
                  </div>

                  {/* Biomarkers Table */}
                  <div className="mt-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {t('diabetesGuide.card.biomarkers', 'Diagnostic Biomarkers')}
                    </h3>
                    <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100 dark:divide-slate-800 dark:border-slate-800 text-xs">
                      {type.biomarkers.map((bio, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-4 p-2.5">
                          <span className="min-w-0 font-medium text-slate-600 dark:text-slate-400">{tExact(bio.label)}</span>
                          <span className="min-w-0 text-right font-bold text-slate-900 dark:text-slate-200">{tExact(bio.value)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Associated Symptoms Tags */}
                  <div className="mt-4">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {t('diabetesGuide.card.associatedSymptoms', 'Associated Symptoms')}
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {type.associatedSymptoms.map((symKey) => {
                        const sym = SYMPTOMS_DIRECTORY.find((s) => s.key === symKey)
                        if (!sym) return null
                        return (
                          <button
                            key={symKey}
                            type="button"
                            onClick={(event) => openSymptomByKey(symKey, event.currentTarget)}
                            aria-haspopup="dialog"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-primary-400 hover:bg-primary-50 hover:text-primary-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-primary-600 dark:hover:text-primary-300"
                          >
                            <span>{isKhmer ? sym.nameKm : sym.name}</span>
                            <ArrowRight className="h-3 w-3 text-slate-400" />
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Management Strategies */}
                  <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {t('diabetesGuide.card.management', 'Clinical Management')}
                    </h3>
                    <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {(isKhmer ? type.managementKm : type.management).map((item, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </details>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* ──────────────────────────────────────────────────────────
          TAB 2: SYMPTOMS DIRECTORY
         ────────────────────────────────────────────────────────── */}
      {activeTab === 'symptoms' && (
        <section className="guide-panel space-y-5" aria-label={t('diabetesGuide.tabs.symptoms', 'Symptoms Directory')}>
          <div className="guide-symptom-tools">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t(
                'diabetesGuide.symptomsIntro',
                'Explore common and critical signs of hyperglycemia and metabolic distress.'
              )}
            </p>

            {/* Category Filter Chips */}
            <div className="guide-filters">
              {SYMPTOM_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={selectedCategory === cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                >
                  {isKhmer ? cat.labelKm : cat.label}
                </button>
              ))}
            </div>
          </div>

          <p className="guide-results" role="status">
            {t('diabetesGuide.results', '{{count}} symptoms found', { count: filteredSymptoms.length })}
          </p>
          {/* Symptoms Grid */}
          {filteredSymptoms.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300 p-12 text-center dark:border-slate-800">
              <Search className="mx-auto h-8 w-8 text-slate-400" />
              <h3 className="mt-3 text-base font-bold text-slate-900 dark:text-white">
                {t('diabetesGuide.emptySearch', 'No symptoms matched your search.')}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t('common.tryAdjustingFilters', 'Try adjusting your search terms or category filter.')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setSelectedCategory('all')
                  searchInput.current?.focus()
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('diabetesGuide.clearSearch', 'Clear search')}</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredSymptoms.map((symptom) => {
                const IconComponent = ICON_MAP[symptom.iconName] || Activity
                return (
                  <article
                    key={symptom.key}
                    className="guide-symptom group"
                  >
                    <div>
                      {/* Icon & Urgency Badge */}
                      <div className="flex items-start justify-between gap-2">
                        <div className={cn('flex h-10 w-10 items-center justify-center rounded-xl border transition-colors', symptom.accentColor)}>
                          <IconComponent className="h-5 w-5" />
                        </div>

                        <span
                          className={cn(
                            'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                            symptom.urgency === 'urgent'
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : symptom.urgency === 'review'
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          )}
                        >
                          {isKhmer ? symptom.urgencyLabelKm : symptom.urgencyLabel}
                        </span>
                      </div>

                      {/* Title & Medical Term */}
                      <h3 className="mt-4 text-base font-bold text-slate-900 group-hover:text-primary-700 dark:text-white dark:group-hover:text-primary-300 transition-colors">
                        {isKhmer ? symptom.nameKm : symptom.name}
                      </h3>

                      <div className="mt-1 flex items-center gap-1.5 text-xs text-primary-600 dark:text-sky-300 font-semibold">
                        <Sparkles className="h-3 w-3" />
                        <span>{symptom.medicalTerm}</span>
                      </div>

                      {/* Short summary */}
                      <p className="mt-2.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-2">
                        {isKhmer ? symptom.shortSummaryKm : symptom.shortSummary}
                      </p>
                    </div>

                    {/* Footer Link */}
                    <button
                      type="button"
                      className="guide-symptom-action"
                      aria-haspopup="dialog"
                      aria-label={t('diabetesGuide.symptomDetails', 'Read about {{symptom}}', { symptom: isKhmer ? symptom.nameKm : symptom.name })}
                      onClick={(event) => openSymptomByKey(symptom.key, event.currentTarget)}
                    >
                      <span>{t('diabetesGuide.card.clickDetails', 'View full details')}</span>
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </article>
                )
              })}
            </div>
          )}
        </section>
      )}

      {/* ──────────────────────────────────────────────────────────
          INTERACTIVE SYMPTOM DETAIL MODAL (PORTAL)
         ────────────────────────────────────────────────────────── */}
      <Dialog.Root open={Boolean(activeSymptom)} onOpenChange={(open) => !open && setActiveSymptom(null)}>
        {activeSymptom && (
          <Dialog.Portal>
            <Dialog.Overlay className="guide-dialog-overlay" />
            <Dialog.Content
              className="guide-dialog"
              onCloseAutoFocus={(event) => {
                event.preventDefault()
                symptomTrigger.current?.focus()
              }}
            >
              {/* Top Accent Header */}
              <div className="border-b border-slate-100 bg-slate-50/70 px-4 py-4 sm:px-6 dark:border-slate-800/80 dark:bg-slate-900/40">
                {/* Meta Row: Badges & Close Button */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Category badge */}
                    {(() => {
                      const catObj = SYMPTOM_CATEGORIES.find((c) => c.id === activeSymptom.category)
                      const catLabel = isKhmer ? catObj?.labelKm : catObj?.label
                      return (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 shadow-2xs">
                          <span className="h-1.5 w-1.5 rounded-full bg-primary-500" />
                          <span>{catLabel || activeSymptom.category}</span>
                        </span>
                      )
                    })()}

                    {/* Medical / Scientific Term */}
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary-100 px-3 py-1 text-xs font-bold text-primary-700 dark:bg-primary-950/70 dark:text-primary-300">
                      <Sparkles className="h-3 w-3" />
                      <span>{activeSymptom.medicalTerm}</span>
                    </span>

                    {/* Urgency Badge */}
                    <span
                      className={cn(
                        'rounded-full px-3 py-1 text-xs font-bold',
                        activeSymptom.urgency === 'urgent'
                          ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                          : activeSymptom.urgency === 'review'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      )}
                    >
                      {isKhmer ? activeSymptom.urgencyLabelKm : activeSymptom.urgencyLabel}
                    </span>
                  </div>

                  {/* Accessible Circular Close Button */}
                  <button
                    type="button"
                    onClick={() => setActiveSymptom(null)}
                    aria-label={t('common.close', 'Close')}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-2xs transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Symptom Title & Icon Row */}
                <div className="mt-4 flex items-start gap-4">
                  <div
                    className={cn(
                      'flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border shadow-xs',
                      activeSymptom.accentColor
                    )}
                  >
                    {(() => {
                      const IconComp = ICON_MAP[activeSymptom.iconName] || Activity
                      return <IconComp className="h-7 w-7" />
                    })()}
                  </div>

                  <div className="min-w-0 flex-1">
                    <Dialog.Title className="text-xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                      {isKhmer ? activeSymptom.nameKm : activeSymptom.name}
                    </Dialog.Title>
                    <Dialog.Description className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                      {isKhmer ? activeSymptom.shortSummaryKm : activeSymptom.shortSummary}
                    </Dialog.Description>
                  </div>
                </div>
              </div>

              {/* Scrollable Body Content (Clean linear layout) */}
              <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-5 text-sm">
              {/* Optional Top Hero Image Banner (Optimized: On-demand, Lazy, Shimmer Skeleton) */}
              {activeSymptom.image && !imageError && (
                <div className="relative h-44 sm:h-52 w-full overflow-hidden rounded-2xl bg-slate-900">
                  {/* Shimmer skeleton placeholder */}
                  {!imageLoaded && (
                    <div className="absolute inset-0 animate-pulse bg-gradient-to-r from-slate-800 via-slate-700 to-slate-800" />
                  )}

                  <img
                    src={activeSymptom.image}
                    alt={isKhmer ? activeSymptom.nameKm : activeSymptom.name}
                    loading="lazy"
                    decoding="async"
                    onLoad={() => setImageLoaded(true)}
                    onError={() => setImageError(true)}
                    className={cn(
                      'h-full w-full object-cover transition-opacity duration-300',
                      imageLoaded ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                </div>
              )}


                {/* Biological Mechanism Box */}
                <div className="rounded-2xl border border-primary-200/70 bg-gradient-to-br from-primary-50/70 to-sky-50/50 p-5 dark:border-primary-900/50 dark:bg-primary-950/30">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary-800 dark:text-primary-300">
                    <Dna className="h-4 w-4 text-primary-600 dark:text-primary-400" />
                    <span>{t('diabetesGuide.modal.whyItHappens', 'Why It Happens (Biological Mechanism)')}</span>
                  </div>
                  <p className="mt-2.5 leading-relaxed text-slate-700 dark:text-slate-200">
                    {isKhmer ? activeSymptom.physiologyKm : activeSymptom.physiology}
                  </p>
                </div>

                {/* Associated Types */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {t('diabetesGuide.modal.associatedTypes', 'Associated Diabetes Types')}
                  </h4>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {activeSymptom.types.map((typeLabel, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-200"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 text-primary-500" />
                        <span>{tExact(typeLabel)}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Self-Care & Prevention Tips */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {t('diabetesGuide.modal.careTips', 'Self-Care & Prevention Advice')}
                  </h4>
                  <ul className="mt-2 space-y-2">
                    {(isKhmer ? activeSymptom.careTipsKm : activeSymptom.careTips).map((tip, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-slate-700 dark:text-slate-300">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                          {idx + 1}
                        </span>
                        <span className="leading-snug">{tip}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Red Flag Warning Alert */}
                <div className="rounded-2xl border border-rose-200 bg-rose-50/80 p-4 dark:border-rose-900/60 dark:bg-rose-950/30">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                    <ShieldAlert className="h-4 w-4" />
                    <span>{t('diabetesGuide.modal.redFlags', 'When to Seek Immediate Care')}</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-rose-900 dark:text-rose-200">
                    {isKhmer ? activeSymptom.redFlagsKm : activeSymptom.redFlags}
                  </p>
                </div>
              </div>

              {/* Modal Footer CTA */}
              <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-4 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900/80">
                <button
                  type="button"
                  onClick={() => setActiveSymptom(null)}
                  className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {t('diabetesGuide.modal.close', 'Close')}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveSymptom(null)
                    navigate('/diagnosis')
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary-600 px-6 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition hover:bg-primary-700 active:scale-[0.99]"
                >
                  <Microscope className="h-4 w-4" />
                  <span>{t('diabetesGuide.modal.takeAssessment', 'Check Your Symptoms in Assessment')}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </Dialog.Root>
    </div>
  )
}
