import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  HeartPulse,
  PlusCircle,
  ShieldAlert,
  Siren,
  Sparkles,
  Stethoscope,
  UserCheck,
} from 'lucide-react'
import api, { getApiData, getApiErrorMessage } from '@/api/client'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { ErrorAlert, LoadingState, StatusBadge, Skeleton, StatCardsSkeleton, CardListSkeleton } from '@/components/ui'
import { cn } from '@/lib/utils'
import carePlanIllustration from '@/assets/jade-care-plan.webp'
import {
  CarePlanAppointments,
  CarePlanMedications,
  CarePlanProgressTracker,
  CarePlanVitalsSnapshot,
} from '@/components/dashboard/patient/CarePathHubComponents'
import { CarePlanPrevention } from '@/components/dashboard/patient/CarePlanPrevention'
import { fetchMyTreatmentPlan } from '@/lib/treatmentPlanStore'
import { TreatmentPlanDetailView } from '@/components/dashboard/treatment/TreatmentPlanDetailView'
import {
  getDaysSinceCheck,
  getLatestFacts,
  getReportedSymptomLabels,
  getUrgencyLabel,
} from '@/components/dashboard/patient/patient-dashboard-utils'

const SAFETY_ITEM_KEYS = [1, 2, 3, 4, 5].map((n) => `patientDashboard.carePlanPage.safety.item${n}`)

const TABS = ['Overview', 'Treatment Plan', 'Medications', 'Appointments']

function DoctorNoteCard({ latestResult, t }) {
  const { isKhmer } = useLanguage()
  const isUrgent = Boolean(latestResult?.is_urgent)
  const reviewer = latestResult?.reviewed_by_user
  const reviewerName = reviewer?.name ? (reviewer.name.startsWith('Dr.') ? reviewer.name : `Dr. ${reviewer.name}`) : null

  return (
    <section className="patient-card min-w-0 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-md shadow-emerald-500/30">
            <Stethoscope className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-slate-100">
              {t('patientDashboard.carePlanPage.doctorNote.title', "Doctor's Clinical Note")}
            </h2>
            {reviewerName && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('patientDashboard.carePlanPage.doctorNote.reviewedBy', 'Reviewed by {{doctor}}', { doctor: reviewerName })}
              </p>
            )}
          </div>
        </div>

        {latestResult.review_note ? (
          <StatusBadge tone="success" size="sm" className="gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{t('patientDashboard.carePlanPage.doctorNote.officialBadge', 'Verified Clinical Review')}</span>
          </StatusBadge>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/80 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            <span>{t('patientDashboard.carePlanPage.doctorNote.awaitingTitle', 'Awaiting Clinical Review')}</span>
          </span>
        )}
      </div>

      {latestResult.review_note ? (
        <div className="mt-4 rounded-2xl border border-primary-200/70 bg-gradient-to-br from-primary-50/30 to-sky-50/20 p-5 text-sm leading-7 text-slate-800 dark:border-primary-900/60 dark:from-primary-950/30 dark:to-slate-900/40 dark:text-slate-200">
          <div className="flex items-start gap-3">
            <UserCheck className="mt-1 h-5 w-5 shrink-0 text-primary-600 dark:text-primary-400" />
            <div className="min-w-0 flex-1">
              <p className="font-serif italic text-slate-800 dark:text-slate-200">
                &ldquo;{latestResult.review_note}&rdquo;
              </p>
              {latestResult.reviewed_at && (
                <p className="mt-2 text-right text-[11px] font-sans font-medium text-slate-400 dark:text-slate-500">
                  {new Date(latestResult.reviewed_at).toLocaleDateString()}
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-4 text-xs leading-6 text-slate-500 dark:border-slate-800 dark:bg-slate-900/30 dark:text-slate-400">
          {t('patientDashboard.carePlanPage.doctorNote.awaitingDescription', 'Your assessment is currently logged in the clinic review queue. When your physician reviews your case, their official notes, lab interpretations, and personalized guidance will appear here.')}
        </div>
      )}

      {/* Priority guidance box */}
      {isUrgent && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-rose-200/80 bg-rose-50/60 p-4 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-rose-900 dark:text-rose-100">
              {t('patientDashboard.carePlan.currentPriority', 'Current priority: Urgent Action')}
            </h3>
            <p className="mt-1 text-sm leading-6 text-rose-800 dark:text-rose-300">
              {t('patientDashboard.carePlan.urgentPriorityText')}
            </p>
            {latestResult.urgent_reason ? (
              <p className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                {t('patientDashboard.situation.urgentReason', 'Reason: {{reason}}', {
                  reason: isKhmer ? (latestResult.urgent_reason_km || latestResult.urgent_reason) : latestResult.urgent_reason,
                })}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  )
}

function SafetyCard({ t }) {
  return (
    <section className="min-w-0 rounded-2xl border border-rose-200/80 bg-rose-50/50 p-5 shadow-[0_2px_12px_rgba(0,0,0,0.02)] dark:border-rose-900/50 dark:bg-rose-950/20">
      <div className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600 dark:bg-rose-900/50 dark:text-rose-300">
          <Siren className="h-4 w-4" aria-hidden />
        </span>
        <h3 className="text-sm font-bold text-rose-900 dark:text-rose-200">
          {t('patientDashboard.carePlanPage.safety.title', 'Seek care urgently if')}
        </h3>
      </div>
      <ul className="mt-3.5 space-y-2.5">
        {SAFETY_ITEM_KEYS.map((key) => (
          <li key={key} className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
            <span className="text-xs leading-5 text-rose-900/90 dark:text-rose-200/90">{t(key)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-rose-200/70 pt-3 text-[11px] leading-4 text-rose-700/80 dark:border-rose-900/50 dark:text-rose-300/80">
        {t('patientDashboard.carePlanPage.safety.footnote', "This list doesn't replace medical advice. In an emergency, call your local emergency number.")}
      </p>
    </section>
  )
}

export function CarePlanPage() {
  const { user } = useAuth()
  const { t } = useLanguage()
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState('Overview')

  const [planRead, setPlanRead] = useState(null)
  const [planAttempt, setPlanAttempt] = useState(0)
  const ownPlan = planRead?.userId === user?.id && planRead?.attempt === planAttempt ? planRead : null
  const patientPlan = ownPlan?.plan ?? null

  useEffect(() => {
    let cancelled = false
    fetchMyTreatmentPlan()
      .then((plan) => { if (!cancelled) setPlanRead({ userId: user?.id, attempt: planAttempt, plan }) })
      .catch(() => { if (!cancelled) setPlanRead({ userId: user?.id, attempt: planAttempt, failed: true }) })
    return () => { cancelled = true }
  }, [user?.id, planAttempt])

  useEffect(() => {
    let cancelled = false

    async function loadResults() {
      setLoading(true)
      setError('')
      try {
        const response = await api.get('/diagnosis/mine')
        if (!cancelled) {
          setResults(getApiData(response) || [])
        }
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, t('patientDashboard.carePlanPage.loadFailed')))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadResults()
    return () => {
      cancelled = true
    }
  }, [t])

  if (loading) {
    return (
      <div className="space-y-6 pb-12 animate-in fade-in duration-150">
        <div className="patient-card space-y-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 w-full max-w-sm space-y-2">
              <Skeleton className="h-8 w-full max-w-64" />
              <Skeleton className="h-4 w-full" />
            </div>
            <Skeleton className="h-10 w-32 rounded-xl" />
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Skeleton className="h-8 w-24 rounded-lg" />
            <Skeleton className="h-8 w-28 rounded-lg" />
            <Skeleton className="h-8 w-24 rounded-lg" />
          </div>
        </div>
        <StatCardsSkeleton count={4} />
        <CardListSkeleton count={3} />
      </div>
    )
  }

  const latestResult = results[0]

  return (
    <div className="space-y-6 pb-12">
      <ErrorAlert message={error} />
      {ownPlan?.failed && (
        <div className="experience-retry">
          <ErrorAlert message={t('patientHome.overview.unavailable', 'This information could not load.')} />
          <button type="button" onClick={() => setPlanAttempt(attempt => attempt + 1)}>
            {t('patientHome.overview.retry', 'Try again')}
          </button>
        </div>
      )}

      {/* ==================================================================== */}
      {/* 1. HERO — matches the pine "today" panel on the patient home page    */}
      {/* ==================================================================== */}
      <section className="patient-hero experience-plan-hero rounded-[28px] p-5 sm:p-8 lg:p-10">
        <svg viewBox="0 0 1200 160" preserveAspectRatio="none" aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-32 w-full text-white/15">
          <path d="M0 120 C 120 120, 160 60, 260 70 S 400 140, 520 110 S 680 30, 800 60 S 980 130, 1080 100 S 1160 80, 1200 84" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>

        <img src={carePlanIllustration} alt="" width="960" height="640" className="experience-plan-illustration" />
        <div className="relative experience-plan-copy">
          <h1 className="font-display text-[2.1rem] font-bold leading-[1.05] text-white sm:text-5xl">
            {patientPlan ? t('carePlanHero.followUpPlan', 'Your follow-up plan') : t('patientHome.overview.carePlan', 'Care plan')}
          </h1>

          <p className="mt-4 max-w-2xl text-base leading-relaxed text-primary-50/85">
            {patientPlan
              ? t('carePlanHero.sharedBy', 'Shared by {{name}}', { name: patientPlan.doctorName })
              : ownPlan && !ownPlan.failed
                ? t('patientHome.overview.noPlanHelp', 'When your care team shares a plan, it will appear here.')
                : t('carePlanHero.planDescription', 'Review instructions shared by your care team.')}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('Treatment Plan')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-amber-300 px-5 py-3 sm:w-auto text-sm font-bold text-navy-deep shadow-[0_8px_24px_-10px_rgba(247,165,62,0.9)] transition-transform hover:-translate-y-0.5 hover:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-200"
              >
                <Stethoscope className="h-4.5 w-4.5" />
                {t('carePlanHero.treatmentPlan', 'See my doctor’s plan')}
              </button>
              <Link
                to={latestResult?.id ? `/diagnosis/result?diagnosis_result_id=${latestResult.id}` : '/my-results'}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white ring-1 sm:w-auto ring-inset ring-white/25 transition-colors hover:bg-white/10"
              >
                <FileText className="h-4 w-4" />
                {t('carePlanHero.report', 'Open my report')}
              </Link>
              <Link
                to="/diagnosis"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white/85 sm:w-auto transition-colors hover:bg-white/10 hover:text-white"
              >
                <PlusCircle className="h-4 w-4" />
                {t('carePlanHero.newCheck', 'New health check')}
              </Link>
            </div>

          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* 2. NAVIGATION PILLS & PHASE SELECTOR BAR                             */}
      {/* ==================================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-0.5">
        {/* Navigation Tab Pills styled like Dashboard */}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {TABS.map((tab) => {
            const isActive = activeTab === tab
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveTab(tab)}
                className={cn(
                  'min-h-11 max-w-full rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-colors',
                  isActive
                    ? 'bg-primary-800 text-white shadow-sm dark:bg-primary-400 dark:text-navy-deep'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                )}
              >
                {t(`carePlanCards.tabs.${tab.replace(/\s+/g, '')}`, tab)}
              </button>
            )
          })}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* 3. Two-column layout: daily care on the left, progress on the right */}
      {/* ==================================================================== */}
      {activeTab === 'Overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* ================================================================ */}
          {/* LEFT COLUMN (8 cols / ~67%): Main Protocol & Regimen Actions     */}
          {/* ================================================================ */}
          <div className="xl:col-span-8 space-y-6 min-w-0">
            <section className="patient-card p-5">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {t('patientHome.overview.nextStep', 'Know your next step')}
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {latestResult?.id && (
                  <Link className="btn-secondary gap-2" to={`/diagnosis/result?diagnosis_result_id=${latestResult.id}`}>
                    <FileText size={16} aria-hidden="true" />
                    {t('carePlanHero.report', 'Open my report')}
                  </Link>
                )}
                {patientPlan && (
                  <button type="button" className="btn-secondary gap-2" onClick={() => setActiveTab('Treatment Plan')}>
                    <Stethoscope size={16} aria-hidden="true" />
                    {t('carePlanHero.treatmentPlan', 'See my doctor’s plan')}
                  </button>
                )}
                {!latestResult && !patientPlan && (
                  <Link className="btn-secondary gap-2" to="/diagnosis">
                    <PlusCircle size={16} aria-hidden="true" />
                    {t('carePlanHero.newCheck', 'New health check')}
                  </Link>
                )}
              </div>
            </section>

            {/* 2. Prescribed Medications Table */}
            <CarePlanMedications plan={patientPlan} t={t} />

            {/* 3. Prevention & Lifestyle Strategy */}
            {latestResult && <CarePlanPrevention latestResult={latestResult} t={t} />}

            {/* 4. Doctor's Official Clinical Note */}
            {latestResult && <DoctorNoteCard latestResult={latestResult} t={t} />}
          </div>

          {/* ================================================================ */}
          {/* RIGHT COLUMN (4 cols / ~33%): Milestones, Visits, Biometrics     */}
          {/* ================================================================ */}
          <div className="xl:col-span-4 space-y-6 min-w-0">
            {/* 1. Care Plan Progress Tracker (Milestone Stepper) */}
            <CarePlanProgressTracker plan={patientPlan} t={t} />

            {/* 2. Upcoming Appointments & Lab Orders */}
            <CarePlanAppointments plan={patientPlan} t={t} />

            {/* 3. Latest fasting glucose against its range */}
            <CarePlanVitalsSnapshot results={results} t={t} />

            {/* 4. Emergency Red Flags & Safety */}
            <SafetyCard t={t} />
          </div>
        </div>
      )}

      {/* Tab: Treatment Plan (Official Doctor Plan matching Screenshot 2) */}
      {activeTab === 'Treatment Plan' && (
        <div className="space-y-6">
          {!ownPlan ? (
            <p role="status">{t('patientHome.overview.loading', 'Loading…')}</p>
          ) : ownPlan.failed ? null : patientPlan ? (
            <TreatmentPlanDetailView
              plan={patientPlan}
              onBack={() => setActiveTab('Overview')}
              isDoctor={false}
              t={t}
            />
          ) : (
            <section className="max-w-2xl rounded-2xl border border-dashed border-primary-300 bg-primary-50/60 p-6 dark:border-primary-800 dark:bg-primary-950/30">
              <Stethoscope className="h-6 w-6 text-primary-700 dark:text-primary-300" aria-hidden="true" />
              <h2 className="mt-3 text-xl font-bold text-slate-900 dark:text-slate-50">
                {t('carePlanCards.noPlanTitle', 'No treatment plan yet')}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {t('carePlanCards.noPlanBody', 'Your doctor writes your treatment plan after reviewing your health check. Once it is ready, your medicines, check-ups and goals will appear here.')}
              </p>
            </section>
          )}
        </div>
      )}

      {/* Tab: Medications */}
      {activeTab === 'Medications' && (
        <div className="space-y-6">
          <CarePlanMedications plan={patientPlan} t={t} />
          {latestResult && <CarePlanPrevention latestResult={latestResult} t={t} />}
        </div>
      )}

      {/* Tab: Appointments — the scheduled items from the patient's plan */}
      {activeTab === 'Appointments' && (
        <div className="max-w-3xl space-y-6">
          <CarePlanAppointments plan={patientPlan} t={t} />
        </div>
      )}
    </div>
  )
}
