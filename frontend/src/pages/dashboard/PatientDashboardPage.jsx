import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, AlertCircle, ArrowRight, Armchair, CalendarDays, CheckCircle2, Cigarette, ClipboardList, Droplets, FileText, GraduationCap, HeartPulse, RefreshCw, Scale, UserRound, Users } from 'lucide-react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import api, { getApiData, STARTUP_READ_MS } from '@/api/client'
import { useAuth } from '@/contexts/AuthContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { CAMBODIA_TIME_ZONE, formatDateTime, getDateTimeTimestamp } from '@/lib/datetime'
import heartIllustration from '@/assets/jade-heart.webp'
import './patient-home.css'

const READ_DEADLINE = 75000
const sources = {
  assessments: { url: '/diagnosis/mine', params: { limit: 20 }, valid: Array.isArray },
  profile: { url: '/patients/mine', valid: value => Boolean(value && typeof value === 'object' && !Array.isArray(value)) },
  carePlan: {
    url: '/treatment-plans/mine',
    // The API's success envelope uses an empty object when no plan exists.
    normalize: value => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0
      ? null
      : value,
    valid: value => value === null || Boolean(value?.id),
  },
}

function usePatientRead(source, userId) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState(null)
  const read = result?.userId === userId && result?.attempt === attempt ? result : { status: 'loading' }

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const update = (status, data, diagnostic) => setResult({ status, data, diagnostic, userId, attempt })
    const slow = setTimeout(() => update('slow'), 4000)
    const deadline = setTimeout(() => {
      controller.abort()
      update('timeout')
    }, READ_DEADLINE)

    function clearTimers() {
      clearTimeout(slow)
      clearTimeout(deadline)
    }

    api.get(source.url, {
      ...(source.params && { params: source.params }),
      timeout: STARTUP_READ_MS,
      retryDashboardRead: true,
      signal,
    }).then(response => {
      if (signal.aborted) return
      const payload = getApiData(response)
      const data = source.normalize ? source.normalize(payload) : payload
      if (response.data?.success === false || !source.valid(data)) update('failed', undefined, 'invalid')
      else update('ready', data)
    }).catch(error => {
      const status = error?.response?.status
      if (!signal.aborted) update('failed', undefined, Number.isInteger(status) ? status : 'network')
    }).finally(clearTimers)

    return () => {
      clearTimers()
      controller.abort()
    }
  }, [attempt, source, userId])

  return { ...read, retry: () => setAttempt(value => value + 1) }
}

const glucoseKeys = ['fasting_glucose', 'fasting_plasma_glucose']
const factors = [
  ['family_history', 'familyHistory', 'Family history of diabetes', Users],
  ['hypertension', 'hypertension', 'High blood pressure', HeartPulse],
  ['high_cholesterol', 'highCholesterol', 'High cholesterol', Droplets],
  ['smoking', 'smoking', 'Smoking', Cigarette],
  ['sedentary_lifestyle', 'sedentaryLifestyle', 'Mostly inactive days', Armchair],
]

function positiveNumber(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

function measurement(results, keys) {
  for (const result of results) {
    for (const key of keys) {
      const value = positiveNumber(result?.facts?.[key])
      if (value !== null) return { value, date: result.created_at }
    }
  }
  return null
}

function ReadStatus({ read, t, collapseDiagnostic = false }) {
  if (read.status === 'ready') return null
  if (read.status === 'failed' || read.status === 'timeout') {
    const diagnostic = typeof read.diagnostic === 'number' ? `HTTP ${read.diagnostic}`
      : read.diagnostic === 'invalid' ? t('patientHome.overview.invalidResponse', 'The API returned an unexpected response.')
        : t('patientHome.overview.noResponse', 'No usable response from the API.')
    return (
      <div className="ph-read-error">
        <p role="alert"><AlertCircle size={18} aria-hidden="true" />{read.status === 'timeout'
          ? t('patientHome.overview.timeout', 'The server did not respond in time.')
          : t('patientHome.overview.unavailable', 'This information could not load.')}</p>
        {read.diagnostic && (collapseDiagnostic
          ? <details className="ph-error-details">
              <summary>{t('patientHome.overview.errorDetails', 'Technical details')}</summary>
              <p className="ph-diagnostic">{diagnostic}</p>
            </details>
          : <p className="ph-diagnostic">{diagnostic}</p>)}
        <button type="button" className="ph-retry" onClick={read.retry}><RefreshCw size={16} aria-hidden="true" />{t('patientHome.overview.retry', 'Try again')}</button>
      </div>
    )
  }
  return <p className="ph-read-status" role="status">{read.status === 'slow'
    ? t('patientHome.overview.slow', 'This is taking longer than usual.')
    : t('patientHome.overview.loading', 'Loading…')}</p>
}

function Panel({ title, icon: Icon, children, className = '', heading: Heading = 'h2' }) {
  return (
    <section className={`ph-panel ${className}`}>
      <Heading><span className="ph-icon"><Icon size={19} aria-hidden="true" /></span>{title}</Heading>
      {children}
    </section>
  )
}

function Action({ to, children, className = 'ph-link' }) {
  return <Link className={className} to={to}>{children}<ArrowRight size={16} aria-hidden="true" /></Link>
}

export function PatientDashboardPage() {
  const { user } = useAuth()
  const { t, tExact, language } = useLanguage()
  const tr = (key, fallback) => t(`patientHome.overview.${key}`, fallback)
  const assessments = usePatientRead(sources.assessments, user?.id)
  const profile = usePatientRead(sources.profile, user?.id)
  const carePlan = usePatientRead(sources.carePlan, user?.id)
  const results = assessments.data ?? []
  const latest = results[0]
  const report = latest?.id ? `/diagnosis/result?diagnosis_result_id=${latest.id}` : '/my-results'
  const dateLabel = value => formatDateTime(value, '', language)
  const height = positiveNumber(profile.data?.height_cm)
  const weight = positiveNumber(profile.data?.weight_kg)
  const bmi = measurement(results, ['bmi']) ?? (height && weight
    ? { value: weight / ((height / 100) ** 2), date: null, profile: true }
    : null)
  const fasting = measurement(results, glucoseKeys)
  const metrics = [
    [tr('a1c', 'HbA1c'), Activity, measurement(results, ['hba1c']), '%', 'violet'],
    [tr('fasting', 'Fasting glucose'), Droplets, fasting, 'mg/dL', 'teal'],
    [tr('bmi', 'Body mass index'), Scale, bmi, 'kg/m²', 'amber'],
  ]
  const trend = results.flatMap(result => {
    const reading = measurement([result], glucoseKeys)
    const time = getDateTimeTimestamp(reading?.date)
    return reading && Number.isFinite(time) ? [{ time, glucose: reading.value }] : []
  }).sort((a, b) => a.time - b.time)
  const ready = assessments.status === 'ready'
  const format = new Intl.NumberFormat(language === 'km' ? 'km-KH' : 'en-US', { maximumFractionDigits: 1 })

  const locale = language === 'km' ? 'km-KH' : 'en-US'
  const now = new Date()
  const day = new Intl.DateTimeFormat(locale, {
    weekday: 'long', month: 'short', day: 'numeric', timeZone: CAMBODIA_TIME_ZONE,
  }).format(now)
  const firstName = user?.name?.trim().split(/\s+/)[0]
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: CAMBODIA_TIME_ZONE }).format(now)
  const procedures = carePlan.data?.procedures
  const appointments = Array.isArray(procedures) ? procedures.filter(item =>
    item?.status === 'Scheduled' && typeof item.scheduledDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(item.scheduledDate) && item.scheduledDate >= today &&
    Number.isFinite(getDateTimeTimestamp(item.scheduledDate)) && item.title
  ).sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)).slice(0, 3) : []
  const appointmentDate = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: CAMBODIA_TIME_ZONE })

  return (
    <div className="ph-home">
      <section className="patient-hero ph-hero">
        <div className="ph-welcome">
          <p className="ph-hero-date"><CalendarDays size={16} aria-hidden="true" />{day}</p>
          <p className="ph-greeting">{firstName
            ? t('patientHome.overview.welcomeName', 'Welcome back, {{name}}', { name: firstName })
            : tr('welcome', 'Welcome back')}</p>
          <h1>{latest ? tr('reviewYourScreening', 'Review your screening') : tr('checkYourRisk', 'Check your diabetes risk')}</h1>
          <p>{latest ? tr('returning', 'Review your latest assessment and saved measurements.')
            : ready ? tr('startWithoutLabs', 'Answer questions about your health and symptoms. No lab results needed to start.')
              : tr('next', 'Start a health assessment or check your saved results.')}</p>
          <div className="ph-hero-actions">
            {latest?.id ? (
              <>
                <Action className="ph-primary" to={report}>{tr('viewAssessment', 'View latest assessment')}</Action>
                <Action className="ph-secondary" to="/diagnosis">{t('patientHome.cta.newAssessment', 'Start a new assessment')}</Action>
              </>
            ) : (
              <>
                <Action className="ph-primary" to="/diagnosis">{tr('start', 'Start assessment')}</Action>
                <Action className="ph-secondary" to="/my-results">{t('patientHome.cta.myResults', 'My results')}</Action>
              </>
            )}
          </div>
        </div>
        <img className="ph-hero-art" src={heartIllustration} alt="" width="960" height="640" />
      </section>

      {ready && !latest && (
        <section aria-labelledby="ph-how-it-works">
          <h2 id="ph-how-it-works">{tr('howItWorks', 'How the health check works')}</h2>
          <div className="ph-steps">
            <Panel heading="h3" className="ph-step ph-step--mint" title={tr('answerQuestions', 'Answer a few questions')} icon={ClipboardList}>
              <p>{tr('answerQuestionsHelp', 'Tell us about your health and symptoms.')}</p>
            </Panel>
            <Panel heading="h3" className="ph-step ph-step--amber" title={tr('understandResult', 'Understand your result')} icon={FileText}>
              <p>{tr('understandResultHelp', 'See which answers shaped your screening.')}</p>
            </Panel>
            <Panel heading="h3" className="ph-step ph-step--violet" title={tr('nextStep', 'Know your next step')} icon={ArrowRight}>
              <p>{tr('nextStepHelp', 'Find out whether to seek follow-up.')}</p>
            </Panel>
          </div>
        </section>
      )}

      <div className="ph-overview-grid">
        <Panel className="ph-latest" title={tr('latest', 'Latest assessment')} icon={FileText}>
          {ready ? <div className="ph-empty">
            <strong>{latest?.diagnosis ? (tExact ? tExact(latest.diagnosis) : latest.diagnosis) : latest ? tr('pending', 'Result pending') : tr('noAssessment', 'No assessment yet')}</strong>
            {latest?.created_at && <p>{dateLabel(latest.created_at)}</p>}
            {latest?.is_urgent && <p className="ph-urgent">{tr('urgent', 'Marked urgent')}</p>}
          </div> : <p>{tr('assessmentUnavailable', 'Assessment results will appear here when available.')}</p>}
          <Action to={report}>{latest ? tr('report', 'Read the full report') : tr('viewResults', 'View results')}</Action>
        </Panel>
        <Panel className="ph-care" title={tr('carePlan', 'Care plan')} icon={ClipboardList}>
          {carePlan.status === 'ready'
            ? <div className="ph-care-state">
                <strong>
                  {carePlan.data && <CheckCircle2 size={18} aria-hidden="true" />}
                  {carePlan.data ? tr('planAvailable', 'Your care plan is available') : tr('noPlan', 'No care plan yet')}
                </strong>
                {carePlan.data
                  ? carePlan.data.updatedAt && <p>{tr('updated', 'Updated')} {dateLabel(carePlan.data.updatedAt)}</p>
                  : <p>{tr('noPlanHelp', 'When your care team shares a plan, it will appear here.')}</p>}
              </div>
            : <ReadStatus read={carePlan} t={t} collapseDiagnostic />}
          {appointments.length > 0 && (
            <div className="ph-appointments">
              <h3>{t('carePlanCards.apptsTitle', 'Upcoming Appointments')}</h3>
              <ul>
                {appointments.map((item, index) => (
                  <li key={item.id ?? index}>
                    <time dateTime={item.scheduledDate}>{appointmentDate.format(new Date(item.scheduledDate))}</time>
                    <strong>{item.title}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Action to="/care-plan" className="ph-care-action">{tr('viewPlan', 'View care plan')}</Action>
        </Panel>

        {(trend.length > 0 || fasting || !ready) && <Panel className="ph-trend" title={tr('trend', 'Glucose trend')} icon={Activity}>
          {ready ? trend.length ? (
            <>
              <p className="ph-chart-description">{tr('chartDescription', 'Fasting glucose recorded in your assessments (mg/dL).')}</p>
              {trend.length > 1 && <div className="ph-chart" aria-hidden="true">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trend} margin={{ top: 8, right: 12, bottom: 4, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="currentColor" opacity={0.13} />
                    <XAxis dataKey="time" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={value => new Intl.DateTimeFormat(language === 'km' ? 'km-KH' : 'en', { month: 'short', day: 'numeric', timeZone: 'Asia/Phnom_Penh' }).format(value)} minTickGap={30} />
                    <YAxis width={46} domain={['auto', 'auto']} />
                    <Tooltip labelFormatter={value => dateLabel(new Date(value))} formatter={value => [`${value} mg/dL`, tr('fasting', 'Fasting glucose')]} />
                    <Line dataKey="glucose" stroke="#138579" strokeWidth={2.5} dot isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>}
              <details className="ph-readings" open={trend.length === 1 || undefined}>
                <summary>{tr('recordedReadings', 'Recorded readings')}</summary>
                <ul>{trend.map(({ time, glucose }, index) => <li key={`${time}-${index}`}><time dateTime={new Date(time).toISOString()}>{dateLabel(new Date(time))}</time><strong>{format.format(glucose)} mg/dL</strong></li>)}</ul>
              </details>
            </>
          ) : <div className="ph-empty"><strong>{fasting ? tr('noDatedGlucose', 'No dated glucose readings yet') : tr('noGlucose', 'No glucose readings yet')}</strong><p>{tr('glucoseHelp', 'Readings from your assessments will appear here.')}</p></div>
            : <ReadStatus read={assessments} t={t} />}
        </Panel>}

        <Panel className="ph-risk" title={t('patientHome.risk.title', 'What shapes your risk')} icon={HeartPulse}>
          <p>{tr('riskHelp', 'Review these details in your health profile.')}</p>
          {profile.status === 'ready' ? (
            <dl className="ph-factors">
              {factors.map(([key, label, fallback, Icon]) => {
                const value = profile.data.profile_completed === true ? profile.data[key] : null
                return <div key={key}><dt><Icon size={17} aria-hidden="true" />{tr(label, fallback)}</dt><dd>{value === true ? tr('yes', 'Yes') : value === false ? tr('no', 'No') : tr('notRecorded', 'Not recorded')}</dd></div>
              })}
            </dl>
          ) : <ReadStatus read={profile} t={t} />}
        </Panel>
      </div>

      {metrics.some(([, , reading]) => reading) && (
      <section aria-labelledby="ph-measurements">
        <h2 id="ph-measurements">{tr('measurements', 'Health measurements')}</h2>
        <div className="ph-metrics">
          {metrics.filter(([, , reading]) => reading).map(([label, icon, reading, unit, tone]) => (
            <Panel key={label} title={label} icon={icon} heading="h3" className={`ph-metric ph-metric--${tone}`}>
              <div className="ph-value">{reading ? <>{format.format(reading.value)} <small>{unit}</small></> : '—'}</div>
              <p>{reading
                ? reading.profile ? tr('fromProfile', 'From your health profile') : dateLabel(reading.date) || tr('recorded', 'Recorded measurement')
                : !ready || (unit === 'kg/m²' && profile.status !== 'ready')
                  ? tr('notAvailable', 'Reading unavailable') : tr('noMeasurement', 'No measurement yet')}</p>
            </Panel>
          ))}
        </div>
      </section>
      )}

      <div className="ph-columns ph-shortcuts">
        <Panel className="ph-guide" title={t('nav.diabetesGuide', 'Diabetes Guide')} icon={GraduationCap}>
          <p>{tr('guideHelp', 'Learn about diabetes, risk factors, and everyday care.')}</p>
          <Action to="/guide">{tr('openGuide', 'Open guide')}</Action>
        </Panel>
        <Panel title={tr('healthProfile', 'Health profile')} icon={UserRound}>
          <p>{tr('profileHelp', 'Review your recorded health details.')}</p>
          <Action to="/profile">{tr('viewProfile', 'View profile')}</Action>
        </Panel>
      </div>
    </div>
  )
}
