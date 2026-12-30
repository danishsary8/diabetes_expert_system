import { useState } from 'react'
import {
  Calendar,
  Check,
  ChevronRight,
  Clock,
  Droplets,
  Pill,
  Sparkles,
} from 'lucide-react'
import { todayInCambodia } from '@/lib/datetime'
import { cn } from '@/lib/utils'
import { useLanguage } from '@/contexts/LanguageContext'
import { getLocaleForLanguage } from '@/lib/i18n'
import { RANGE_PRESETS, RangeRibbon, getRangeSegment } from '@/components/patient/RangeRibbon'

const CARD = 'patient-card flex flex-col p-5'

function CardHeader({ title, subtitle, aside, as: Heading = 'h2' }) {
  return (
    <div className="flex flex-col gap-2 border-b border-slate-100 pb-3.5 sm:flex-row sm:items-start sm:justify-between dark:border-night-border">
      <div className="min-w-0">
        <Heading className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">{title}</Heading>
        {subtitle ? <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p> : null}
      </div>
      {aside}
    </div>
  )
}

function EmptyNote({ icon: Icon, children }) {
  return (
    <div className="mt-4 flex items-start gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-sm leading-relaxed text-slate-600 dark:border-night-border dark:bg-night-elevated/50 dark:text-slate-300">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
      <p>{children}</p>
    </div>
  )
}

function formatPlanDate(value, locale) {
  if (!value) return null
  const date = new Date(`${value}T00:00:00`)
  if (Number.isNaN(date.getTime())) return null
  return {
    month: date.toLocaleDateString(locale, { month: 'short' }),
    day: date.toLocaleDateString(locale, { day: '2-digit' }),
  }
}

// ============================================================================
// 2. MEDICATIONS — from the patient's treatment plan
// ============================================================================
export function CarePlanMedications({ plan, t }) {
  const planMeds = plan?.medications || []
  const [taken, setTaken] = useState({})

  return (
    <section className={CARD}>
      <CardHeader
        title={t('carePlanCards.medsTitle', 'Prescribed Medications')}
        subtitle={plan?.doctorName
          ? t('carePlanCards.medsFrom', 'From the plan written by {{doctor}}', { doctor: plan.doctorName })
          : t('carePlanCards.medsSubtitle', 'Active pharmacotherapy regimen and dosing schedule')}
      />

      {planMeds.length === 0 ? (
        <EmptyNote icon={Pill}>
          {t('carePlanCards.medsEmpty', 'No medicines are on file for you yet. When your doctor adds a treatment plan, your medicines and how to take them will appear here.')}
        </EmptyNote>
      ) : (
        <ul className="mt-1 divide-y divide-slate-100 dark:divide-night-border">
          {planMeds.map((med) => {
            const isTaken = Boolean(taken[med.name])
            return (
              <li key={med.name} className="flex items-center gap-3 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {med.name}
                    <span className="ml-2 font-semibold text-slate-500 dark:text-slate-400">{med.dosage}</span>
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Clock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                    <span>{med.frequency}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTaken((prev) => ({ ...prev, [med.name]: !prev[med.name] }))}
                  aria-pressed={isTaken}
                  aria-label={isTaken
                    ? t('carePlanCards.medUntake', 'Mark {{name}} as not taken today', { name: med.name })
                    : t('carePlanCards.medTake', 'Mark {{name}} as taken today', { name: med.name })}
                  className={cn(
                    'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500',
                    isTaken
                      ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500'
                      : 'border-slate-300 text-transparent hover:border-emerald-500 dark:border-slate-600'
                  )}
                >
                  <Check className="h-4 w-4 stroke-[3]" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ============================================================================
// 3. APPOINTMENTS — scheduled items from the treatment plan
// ============================================================================
export function CarePlanAppointments({ plan, t }) {
  const { language } = useLanguage()
  const locale = getLocaleForLanguage(language)
  const today = todayInCambodia()
  const scheduled = (plan?.procedures || [])
    .filter((item) => item.status === 'Scheduled' && item.scheduledDate >= today)
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))

  return (
    <section className={CARD}>
      <CardHeader
        as="h3"
        title={t('carePlanCards.apptsTitle', 'Upcoming Appointments')}
        subtitle={t('carePlanCards.apptsSubtitle', 'Scheduled consultations and lab work orders')}
        aside={scheduled.length ? (
          <span className="shrink-0 self-start whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-night-elevated dark:text-slate-300">
            {t('carePlanCards.apptsCount', '{{count}} scheduled', { count: scheduled.length })}
          </span>
        ) : null}
      />

      {scheduled.length === 0 ? (
        <EmptyNote icon={Calendar}>
          {t('carePlanCards.apptsEmpty', 'Nothing is booked yet. Your clinic will add check-ups and lab tests here. To book or change a visit, contact your clinic directly.')}
        </EmptyNote>
      ) : (
        <ul className="mt-1 divide-y divide-slate-100 dark:divide-night-border">
          {scheduled.map((item) => {
            const date = formatPlanDate(item.scheduledDate, locale)
            return (
              <li key={item.id} className="flex items-start gap-3.5 py-3">
                <div className="flex min-w-[46px] flex-col items-center justify-center rounded-xl bg-slate-50 px-2.5 py-1.5 dark:bg-night-elevated">
                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">{date?.month || '—'}</span>
                  <span className="text-base font-extrabold leading-tight text-slate-900 dark:text-slate-100">{date?.day || ''}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="text-sm font-bold leading-snug text-slate-900 dark:text-slate-100">{item.title}</h4>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.category}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// ============================================================================
// 4. PROGRESS — milestones from the treatment plan
// ============================================================================
export function CarePlanProgressTracker({ plan, t }) {
  const milestones = plan?.milestones || []
  const doneCount = milestones.filter((step) => step.completed).length
  const activeIndex = milestones.findIndex((step) => !step.completed)

  return (
    <section className={CARD}>
      <CardHeader
        as="h3"
        title={t('carePlanCards.progressTitle', 'Care Plan Progress')}
        subtitle={plan?.protocolName || null}
        aside={plan?.phase ? (
          <span className="self-start rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
            {plan.phase}
          </span>
        ) : null}
      />

      {milestones.length === 0 ? (
        <EmptyNote icon={Sparkles}>
          {t('carePlanCards.progressEmpty', 'Your progress appears here once your doctor starts a treatment plan with you.')}
        </EmptyNote>
      ) : (
        <ol className="mt-4 space-y-3">
          <li aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-night-border">
            <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((doneCount / milestones.length) * 100)}%` }} />
          </li>
          {milestones.map((step, idx) => {
            const isActive = idx === activeIndex
            return (
              <li key={step.title} className="flex items-start gap-3">
                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
                    step.completed && 'border-emerald-500 bg-emerald-500 text-white',
                    isActive && 'border-emerald-500 bg-white ring-4 ring-emerald-100 dark:bg-night-surface dark:ring-emerald-950/80',
                    !step.completed && !isActive && 'border-slate-300 bg-slate-100 dark:border-slate-600 dark:bg-night-elevated'
                  )}
                >
                  {step.completed && <Check className="h-3 w-3 stroke-[3]" />}
                </span>
                <div className="min-w-0">
                  <p className={cn('text-sm font-semibold leading-snug', step.completed || isActive ? 'text-slate-900 dark:text-slate-100' : 'text-slate-500 dark:text-slate-400')}>
                    {step.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {step.date}
                    {isActive ? ` · ${t('carePlanCards.progressNow', 'You are here')}` : ''}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

// ============================================================================
// 5. LATEST FASTING GLUCOSE — only a real reading, shown against its range
// ============================================================================
export function CarePlanVitalsSnapshot({ results = [], t }) {
  const facts = results[0]?.facts || {}
  const raw = Number(facts.fasting_glucose ?? facts.fasting_plasma_glucose)
  const glucose = Number.isFinite(raw) && raw > 0 ? Math.round(raw) : null
  const segment = glucose === null ? null : getRangeSegment(RANGE_PRESETS.fastingGlucose, glucose)

  return (
    <section className={CARD}>
      <CardHeader as="h3" title={t('carePlanCards.vitalsTitle', 'Vitals Trend')} />
      {glucose === null ? (
        <EmptyNote icon={Droplets}>
          {t('carePlanCards.vitalsEmpty', 'No fasting glucose reading yet. Add one in your next health check to see it here against the healthy range.')}
        </EmptyNote>
      ) : (
        <>
          <div className="mt-3 flex items-baseline justify-between gap-3">
            <p>
              <span className="font-display text-3xl font-bold text-slate-900 dark:text-white">{glucose}</span>
              <span className="ml-1 text-xs text-slate-500">mg/dL</span>
            </p>
            {segment ? (
              <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {t(`patientHome.range.${segment.label}`, segment.label)}
              </span>
            ) : null}
          </div>
          <RangeRibbon preset={RANGE_PRESETS.fastingGlucose} value={glucose} className="mt-3" />
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            {t('patientHome.vitals.glucoseTarget', 'Normal is 70–99 mg/dL')}
          </p>
        </>
      )}
    </section>
  )
}
