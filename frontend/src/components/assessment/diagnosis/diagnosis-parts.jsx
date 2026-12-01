// Health check page building blocks: form defaults, draft storage key,
// and small form pieces (question section, step dot).
import { Check, UserRound, Users } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { cn } from '@/lib/utils'

/* ── Constants ────────────────────────── */
/* v4: staff drafts may hold a silently auto-picked patient — discard them so
   the "Which patient?" question is asked explicitly again. */
export const DIAGNOSIS_DRAFT_VERSION = 4
export const TOTAL_STEPS = 2
export const REVIEW_STEP = 2

export const DEFAULT_FORM = {
  patient_id: '',
  age: '', bmi: '', waist_circumference: '', ethnicity: '',
  fasting_glucose: '', hba1c: '', random_plasma_glucose: '', ogtt_2h: '',
  no_labs_available: false,
  frequent_urination: false, excessive_thirst: false, excessive_hunger: false, fatigue: false,
  blurred_vision: false, weight_loss: false, slow_healing: false,
  sweating: false, shaking: false, dizziness: false,
  vomiting: false, abdominal_pain: false, nausea: false,
  rapid_breathing: false, unable_to_keep_fluids: false, crisis: false,
  hypo_confusion: false, hypo_palpitations: false, hypo_improves_with_sugar: false,
  hypo_gate: null, emergency_gate: null,
  nocturia_count: null, water_intake_liters: null, fatigue_severity_scale: null, unexplained_weight_loss_kg: null,
  tingling_hands_feet: false, frequent_infections: false, acanthosis_nigricans: false,
  burning_sensation: false, numbness: false, recurrent_uti_yeast: false, itchy_skin: false, bed_wetting: false,
  extra_symptoms: '',
  sex: '', currently_pregnant: false, pregnancy_stage: '', has_labs: '',
  family_history: false, obesity: false, hypertension: false,
  sedentary_lifestyle: false, gestational_history: false, smoking: false,
  high_cholesterol: false, pcos_history: false, ethnicity_high_risk: false,
  systolic_bp: '', diastolic_bp: '',
  dyslipidemia_low_hdl: false, dyslipidemia_high_tg: false,
  cardiovascular_disease: false, macrosomia_history: false,
  physical_activity_minutes_week: null, sugary_diet_frequency: '',
  sleep_hours_night: null, sleep_apnea_history: false, alcohol_drinks_week: null, alcohol_frequent: false,
  extra_lab_name: '', extra_lab_value: '',
  show_bmi_calculator: false, weight_kg: '', height_cm: '',
}

export const NON_BOOLEAN_FACT_KEYS = new Set([
  'fasting_glucose', 'fasting_plasma_glucose', 'hba1c', 'random_plasma_glucose',
  'ogtt_2h', '2h_ogtt_75g', 'blood_glucose', 'age', 'bmi', 'waist_circumference', 'ethnicity',
  'weight_kg', 'height_cm', 'sex', 'pregnancy_stage', 'extra_symptoms', 'extra_lab_name', 'extra_lab_value',
  'nocturia_count', 'water_intake_liters', 'fatigue_severity_scale', 'unexplained_weight_loss_kg',
  'systolic_bp', 'diastolic_bp', 'physical_activity_minutes_week', 'sugary_diet_frequency',
  'sleep_hours_night', 'alcohol_drinks_week',
])

export const DEFAULT_QCM = { age_group: '', bmi_group: '', fasting_group: '', hba1c_group: '', ogtt_group: '' }

/* Patient accounts choose the assessment subject. "self" pre-fills from the
   saved health profile; "other" asks every question about that person. */
export const SUBJECT_OPTIONS = [
  {
    id: 'self',
    icon: UserRound,
    labelKey: 'assessment.subject.self', labelFallback: 'Myself',
    descKey: 'assessment.subject.selfDesc', descFallback: 'Pre-fill my details from my saved health profile',
  },
  {
    id: 'other',
    icon: Users,
    labelKey: 'assessment.subject.other', labelFallback: 'Someone else',
    descKey: 'assessment.subject.otherDesc', descFallback: 'Ask me everything — age, weight and health of that person',
  },
]

/* DOB → age in years, or null when the DOB is missing/invalid/implausible. */
export function yearsFromDob(dob) {
  if (!dob) return null
  const birth = new Date(dob)
  if (Number.isNaN(birth.getTime())) return null
  const now = new Date()
  let ageYears = now.getFullYear() - birth.getFullYear()
  const monthDiff = now.getMonth() - birth.getMonth()
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < birth.getDate())) ageYears -= 1
  return ageYears >= 1 && ageYears < 130 ? ageYears : null
}

export function getDraftKey(user) {
  const k = user?.id || user?.sub || user?.email || 'guest'
  return `diagnosis-assessment-draft:v${DIAGNOSIS_DRAFT_VERSION}:${String(k)}`
}

/* ================================================================
   REUSABLE COMPONENTS
   ================================================================ */
export function QSection({ icon, title, sub, children, className }) {
  return (
    <div className={cn('q-section assessment-card-enter', className)}>
      <div className="q-section-title">
        {icon ? <span className="text-lg">{icon}</span> : null}
        {title}
      </div>
      {sub ? <p className="q-section-sub">{sub}</p> : null}
      <div className="mt-4">{children}</div>
    </div>
  )
}

export function StepDot({ item, status, onClick, locked }) {
  const { t } = useLanguage()
  const Icon = item.icon
  return (
    <li className="relative z-10 min-w-[9rem] flex-1">
      <button
        type="button"
        onClick={onClick}
        disabled={locked}
        className={cn('w-full transition', locked && 'cursor-not-allowed')}
      >
        <div className="relative flex w-full items-center justify-center">
          <span className={cn(
            'relative z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border-2 shadow-sm transition-all duration-300',
            status === 'done' ? 'border-cyan-500 bg-cyan-500 text-white' :
              status === 'active' ? 'border-cyan-500 bg-white text-cyan-600 assessment-step-dot-active dark:bg-night-surface' :
                'border-slate-300 bg-slate-50 text-slate-400 dark:border-slate-600 dark:bg-night-surface dark:text-slate-500',
          )}>
            {status === 'done' ? <Check className="h-5 w-5" strokeWidth={2.5} /> : <Icon className="h-5 w-5" strokeWidth={2.25} />}
          </span>
        </div>
        <div className="mt-2 text-center">
          <h6 className={cn(
            'text-sm font-semibold',
            status === 'done' ? 'text-cyan-700 dark:text-cyan-400' :
              status === 'active' ? 'text-slate-900 dark:text-slate-100' :
                'text-slate-500 dark:text-slate-400',
          )}>{t(`assessment.steps.${item.id === 1 ? 'interview' : 'review'}.title`, item.title)}</h6>
          <p className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500 hidden sm:block">{t(`assessment.steps.${item.id === 1 ? 'interview' : 'review'}.description`, item.description)}</p>
        </div>
      </button>
    </li>
  )
}
