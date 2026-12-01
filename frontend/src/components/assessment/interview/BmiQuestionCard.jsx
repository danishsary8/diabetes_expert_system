// The BMI question: pick a range, or calculate it from height and weight.
import { useState } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { optionCardClass } from './QuestionParts'

export function BmiQuestionCard({
  isSplitLayout = false,
  questionNumber = 2,
  theme,
  form,
  qcm,
  isOther = false,
  sex = null,
  onField,
  onPickSegment,
  onSetCustom,
  onCalculateBmi,
  onContinue,
  onBack,
  canBack,
  onSkip,
  continueEnabled,
  analyzing,
  continueLabel,
  onPreviewImage,
  t,
}) {
  const isFemale = sex === 'female' || form?.sex === 'female'
  const isMale = sex === 'male' || form?.sex === 'male'

  const bmiTitle = isOther
    ? (isFemale ? t('assessment.interview.herBmiTitle', "What's her BMI?") : isMale ? t('assessment.interview.hisBmiTitle', "What's his BMI?") : t('assessment.interview.theirBmiTitle', "What's their BMI?"))
    : t('assessment.interview.bodyTitle', "What's your BMI?")

  const bmiSubPrompt = isOther
    ? (isFemale ? t('assessment.interview.herBmiIs', 'Her BMI is...') : isMale ? t('assessment.interview.hisBmiIs', 'His BMI is...') : t('assessment.interview.theirBmiIs', 'Their BMI is...'))
    : t('assessment.interview.myBmiIs', 'My BMI is...')

  const calcSubtitle = isOther
    ? (isFemale ? t('assessment.interview.herBmiTitle', "What's her BMI?") : isMale ? t('assessment.interview.hisBmiTitle', "What's his BMI?") : t('assessment.interview.theirBmiTitle', "What's their BMI?"))
    : t('assessment.interview.whatsMyBmi', "What's my BMI?")

  const weightPlaceholder = isOther
    ? (isFemale ? t('assessment.interview.herWeight', 'Her weight') : isMale ? t('assessment.interview.hisWeight', 'His weight') : t('assessment.interview.weight', 'Weight'))
    : t('assessment.interview.myWeight', 'My weight')

  const heightPlaceholder = isOther
    ? (isFemale ? t('assessment.interview.herHeight', 'Her height') : isMale ? t('assessment.interview.hisHeight', 'His height') : t('assessment.interview.height', 'Height'))
    : t('assessment.interview.myHeight', 'My height')

  const [unit, setUnit] = useState('metric') // 'metric' | 'imperial'
  const [weightLbs, setWeightLbs] = useState(() => (form.weight_kg ? String(Math.round(Number(form.weight_kg) * 2.20462)) : ''))
  const [heightFt, setHeightFt] = useState(() => {
    if (!form.height_cm) return ''
    const totIn = Number(form.height_cm) / 2.54
    return String(Math.floor(totIn / 12))
  })
  const [heightIn, setHeightIn] = useState(() => {
    if (!form.height_cm) return ''
    const totIn = Number(form.height_cm) / 2.54
    return String(Math.round(totIn % 12))
  })
  const [showWaist, setShowWaist] = useState(Boolean(form.waist_circumference))

  const numericBmi = Number(form.bmi)
  const currentBmiStatus = getBmiStatus(form.bmi)

  // Validation checks: strict physiological bounds to prevent dump input
  const numMetricWeight = Number(form.weight_kg)
  const isMetricWeightInvalid = Boolean(String(form.weight_kg || '').trim()) && (Number.isNaN(numMetricWeight) || numMetricWeight < 10 || numMetricWeight > 350)

  const numMetricHeight = Number(form.height_cm)
  const isMetricHeightInvalid = Boolean(String(form.height_cm || '').trim()) && (Number.isNaN(numMetricHeight) || numMetricHeight < 50 || numMetricHeight > 250)

  const numImperialWeight = Number(weightLbs)
  const isImperialWeightInvalid = Boolean(String(weightLbs || '').trim()) && (Number.isNaN(numImperialWeight) || numImperialWeight < 22 || numImperialWeight > 770)

  const imperialTotIn = (Number(heightFt || 0) * 12) + Number(heightIn || 0)
  const hasImperialHeight = Boolean(String(heightFt || '').trim()) || Boolean(String(heightIn || '').trim())
  const isImperialHeightInvalid = hasImperialHeight && (imperialTotIn < 20 || imperialTotIn > 98 || Number(heightFt) < 1 || Number(heightFt) > 8 || Number(heightIn) < 0 || Number(heightIn) > 11)

  const isWeightError = unit === 'metric' ? isMetricWeightInvalid : isImperialWeightInvalid
  const isHeightError = unit === 'metric' ? isMetricHeightInvalid : isImperialHeightInvalid
  const hasBmiInputError = isWeightError || isHeightError

  const bmiOptions = [
    {
      id: 'lower_25',
      label: t('assessment.interview.lowerThan25', 'Lower than 25'),
      sub: 'Normal or lower weight (< 25, or < 23 Asian cutoff)',
      match: (v) => v > 0 && v < 25,
      value: 22.0,
      group: 'normal',
    },
    {
      id: 'between_25_30',
      label: t('assessment.interview.between25and30', 'Between 25 – 30'),
      sub: 'Overweight (25 – 30, or 23 – 27.5 Asian cutoff)',
      match: (v) => v >= 25 && v <= 30,
      value: 27.0,
      group: 'Overweight',
    },
    {
      id: 'higher_30',
      label: t('assessment.interview.higherThan30', 'Higher than 30'),
      sub: 'Obesity (≥ 30, or ≥ 27.5 Asian cutoff)',
      match: (v) => v > 30,
      value: 32.0,
      group: 'obese',
    },
  ]

  const handlePickTier = (opt) => {
    onPickSegment('bmi_group', { id: opt.group, label: opt.label }, 'bmi')
    onField('bmi', String(opt.value))
  }

  const handleMetricWeight = (val) => {
    onField('weight_kg', val)
    const w = Number(val)
    const h = Number(form.height_cm)
    if (val && form.height_cm && !Number.isNaN(w) && w >= 10 && w <= 350 && !Number.isNaN(h) && h >= 50 && h <= 250) {
      onCalculateBmi(val, form.height_cm)
    } else {
      onCalculateBmi('', '')
    }
  }

  const handleMetricHeight = (val) => {
    onField('height_cm', val)
    const w = Number(form.weight_kg)
    const h = Number(val)
    if (form.weight_kg && val && !Number.isNaN(w) && w >= 10 && w <= 350 && !Number.isNaN(h) && h >= 50 && h <= 250) {
      onCalculateBmi(form.weight_kg, val)
    } else {
      onCalculateBmi('', '')
    }
  }

  const handleImperialWeight = (val) => {
    setWeightLbs(val)
    const numLbs = Number(val)
    if (!val || Number.isNaN(numLbs) || numLbs < 22 || numLbs > 770) {
      onField('weight_kg', '')
      onCalculateBmi('', '')
      return
    }
    const kg = (numLbs * 0.453592).toFixed(1)
    onField('weight_kg', kg)
    const totIn = (Number(heightFt || 0) * 12) + Number(heightIn || 0)
    if (totIn >= 20 && totIn <= 98) {
      const cm = (totIn * 2.54).toFixed(1)
      onCalculateBmi(kg, cm)
    } else {
      onCalculateBmi('', '')
    }
  }

  const handleImperialHeightFt = (ft) => {
    setHeightFt(ft)
    const totIn = (Number(ft || 0) * 12) + Number(heightIn || 0)
    if (!totIn || totIn < 20 || totIn > 98 || Number(ft) < 1 || Number(ft) > 8) {
      onField('height_cm', '')
      onCalculateBmi('', '')
      return
    }
    const cm = (totIn * 2.54).toFixed(1)
    onField('height_cm', cm)
    const w = Number(form.weight_kg)
    if (w >= 10 && w <= 350) {
      onCalculateBmi(form.weight_kg, cm)
    } else {
      onCalculateBmi('', '')
    }
  }

  const handleImperialHeightIn = (inch) => {
    setHeightIn(inch)
    const totIn = (Number(heightFt || 0) * 12) + Number(inch || 0)
    if (!totIn || totIn < 20 || totIn > 98 || Number(inch) < 0 || Number(inch) > 11) {
      onField('height_cm', '')
      onCalculateBmi('', '')
      return
    }
    const cm = (totIn * 2.54).toFixed(1)
    onField('height_cm', cm)
    const w = Number(form.weight_kg)
    if (w >= 10 && w <= 350) {
      onCalculateBmi(form.weight_kg, cm)
    } else {
      onCalculateBmi('', '')
    }
  }

  const isContinueReady = !hasBmiInputError && (((numericBmi >= 10 && numericBmi <= 80)) || Boolean(qcm?.bmi_group))

  return (
    <div className="assessment-card-enter w-full flex-1 flex flex-col justify-center min-h-0 h-full relative overflow-hidden">
      {/* Content Container */}
      <main className="w-full lg:w-[64%] xl:w-[60%] flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-6 relative z-20 text-white min-h-[460px] lg:min-h-[520px]">
        <div className="flex items-start gap-5">
          {/* Circular Step Badge */}
          <div className="patient-glass hidden h-12 w-12 sm:flex sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl sm:rounded-3xl text-2xl sm:text-3xl font-bold text-white">
            {questionNumber || 2}
          </div>

          <div className="flex-1 min-w-0">
            <h1 className="text-3xl sm:text-4xl font-bold leading-tight text-white">
              {bmiTitle}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-white/80 leading-relaxed max-w-lg">
              {t(
                'assessment.interview.whatIsBmiDesc',
                'The body-mass index is used to assess whether a person is normal weight or not. The index is calculated by dividing body weight (kg) by the square of body height (m).'
              )}
            </p>

            {/* Answers & Calculator Card Row */}
            <div className="mt-6 sm:mt-8 flex flex-col md:flex-row items-center gap-8 lg:gap-12 relative z-30">
              {/* Left: Section prompt & Radio choices */}
              <div className="w-full md:w-[220px] lg:w-[240px] shrink-0">
                <h2 className="mb-4 text-xl sm:text-2xl font-semibold text-white">
                  {bmiSubPrompt}
                </h2>

                <div className="space-y-4 pt-1">
                  {bmiOptions.map((opt) => {
                    const isSelected = (numericBmi >= 10 && opt.match(numericBmi)) || qcm?.bmi_group === opt.group
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handlePickTier(opt)}
                        role="radio"
                aria-checked={Boolean(isSelected)}
                className={optionCardClass(isSelected)}
                      >
                        <div
                          className={cn(
                            'h-9 w-9 sm:h-10 sm:w-10 rounded-full shrink-0 flex items-center justify-center transition-all duration-200',
                            isSelected
                              ? 'bg-white border-2 border-white shadow-md'
                              : 'bg-white/15 border-2 border-white/50 group-hover:border-white'
                          )}
                        >
                          {isSelected ? (
                            <Check
                              className="h-5 w-5 sm:h-5.5 sm:w-5.5"
                              strokeWidth={3}
                              style={{ color: theme?.buttonText || '#1d4ed8' }}
                            />
                          ) : null}
                        </div>
                        <span
                          className={cn(
                            'text-lg sm:text-xl transition-colors',
                            isSelected ? 'font-bold text-white' : 'font-medium text-white/90 group-hover:text-white'
                          )}
                        >
                          {opt.label}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Right: Compact BMI Calculator Card inside the Answer Row */}
              <div className="w-full max-w-[215px] sm:max-w-[225px] shrink-0 bg-white dark:bg-slate-900 rounded-2xl shadow-2xl overflow-hidden border border-white/50 dark:border-slate-800 transition-all duration-300 self-center">
                <div className="p-3 sm:p-3.5 pb-2 text-center">
                  {/* Subtitle */}
                  <p className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    {calcSubtitle}
                  </p>

                  {/* Title */}
                  <h3 className="text-sm sm:text-base font-black text-navy dark:text-white mt-0.5 tracking-tight">
                    {t('assessment.interview.bmiCalculatorTitle', 'BMI Calculator')}
                  </h3>

                  {/* Unit Toggle */}
                  <div className="mt-2 mx-auto flex w-fit rounded-full bg-slate-100 dark:bg-slate-800 p-0.5">
                    <button
                      type="button"
                      onClick={() => setUnit('imperial')}
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-all cursor-pointer',
                        unit === 'imperial'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      )}
                    >
                      {t('assessment.interview.imperial', 'Imperial')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnit('metric')}
                      className={cn(
                        'rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-all cursor-pointer',
                        unit === 'metric'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      )}
                    >
                      {t('assessment.interview.metric', 'Metric')}
                    </button>
                  </div>

                  {/* Inputs */}
                  <div className="mt-2 space-y-1.5 text-left">
                    {unit === 'metric' ? (
                      <>
                        {/* Weight */}
                        <div className={cn(
                          "flex items-center rounded-lg px-2.5 py-1.5 transition-all",
                          isWeightError
                            ? "border border-rose-400 bg-rose-50/80 dark:bg-rose-950/40 dark:border-rose-500 text-rose-900 dark:text-rose-200 ring-1 ring-rose-400/40"
                            : "bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 focus-within:border-blue-500 focus-within:bg-white dark:focus-within:bg-slate-800 focus-within:ring-2 focus-within:ring-blue-500/20"
                        )}>
                          <input
                            type="number"
                            min={10}
                            max={350}
                            step="0.1"
                            placeholder={weightPlaceholder}
                            value={form.weight_kg || ''}
                            onChange={(e) => handleMetricWeight(e.target.value)}
                            className="w-full bg-transparent text-xs font-semibold text-slate-900 dark:text-white placeholder:text-xs placeholder:text-slate-400 focus:outline-none"
                          />
                          <div className="h-3.5 w-px bg-slate-200 dark:bg-slate-700 mx-1.5" />
                          <span className={cn("text-[11px] font-bold whitespace-nowrap", isWeightError ? "text-rose-600 dark:text-rose-400" : "text-navy dark:text-blue-400")}>kg</span>
                        </div>

                        {/* Height */}
                        <div className={cn(
                          "flex items-center rounded-lg px-2.5 py-1.5 transition-all",
                          isHeightError
                            ? "border border-rose-400 bg-rose-50/80 dark:bg-rose-950/40 dark:border-rose-500 text-rose-900 dark:text-rose-200 ring-1 ring-rose-400/40"
                            : "bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 focus-within:border-blue-500 focus-within:bg-white dark:focus-within:bg-slate-800 focus-within:ring-2 focus-within:ring-blue-500/20"
                        )}>
                          <input
                            type="number"
                            min={50}
                            max={250}
                            step="0.1"
                            placeholder={heightPlaceholder}
                            value={form.height_cm || ''}
                            onChange={(e) => handleMetricHeight(e.target.value)}
                            className="w-full bg-transparent text-xs font-semibold text-slate-900 dark:text-white placeholder:text-xs placeholder:text-slate-400 focus:outline-none"
                          />
                          <div className="h-3.5 w-px bg-slate-200 dark:bg-slate-700 mx-1.5" />
                          <span className={cn("text-[11px] font-bold whitespace-nowrap", isHeightError ? "text-rose-600 dark:text-rose-400" : "text-navy dark:text-blue-400")}>cm</span>
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Weight Imperial */}
                        <div className={cn(
                          "flex items-center rounded-lg px-2.5 py-1.5 transition-all",
                          isWeightError
                            ? "border border-rose-400 bg-rose-50/80 dark:bg-rose-950/40 dark:border-rose-500 text-rose-900 dark:text-rose-200 ring-1 ring-rose-400/40"
                            : "bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 focus-within:border-blue-500 focus-within:bg-white dark:focus-within:bg-slate-800 focus-within:ring-2 focus-within:ring-blue-500/20"
                        )}>
                          <input
                            type="number"
                            min={22}
                            max={770}
                            step="0.5"
                            placeholder={weightPlaceholder}
                            value={weightLbs}
                            onChange={(e) => handleImperialWeight(e.target.value)}
                            className="w-full bg-transparent text-xs font-semibold text-slate-900 dark:text-white placeholder:text-xs placeholder:text-slate-400 focus:outline-none"
                          />
                          <div className="h-3.5 w-px bg-slate-200 dark:bg-slate-700 mx-1.5" />
                          <span className={cn("text-[11px] font-bold whitespace-nowrap", isWeightError ? "text-rose-600 dark:text-rose-400" : "text-navy dark:text-blue-400")}>lbs</span>
                        </div>

                        {/* Height Imperial */}
                        <div className={cn(
                          "flex items-center rounded-lg px-2 py-1 transition-all",
                          isHeightError
                            ? "border border-rose-400 bg-rose-50/80 dark:bg-rose-950/40 dark:border-rose-500 text-rose-900 dark:text-rose-200 ring-1 ring-rose-400/40"
                            : "bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 focus-within:border-blue-500 focus-within:bg-white dark:focus-within:bg-slate-800 focus-within:ring-2 focus-within:ring-blue-500/20"
                        )}>
                          <input
                            type="number"
                            min={1}
                            max={8}
                            placeholder="ft"
                            value={heightFt}
                            onChange={(e) => handleImperialHeightFt(e.target.value)}
                            className="w-8 bg-transparent text-center text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                          />
                          <span className="text-[10px] font-bold text-navy dark:text-blue-400 mr-1">ft</span>
                          <div className="h-3.5 w-px bg-slate-200 dark:bg-slate-700 mr-1" />
                          <input
                            type="number"
                            min={0}
                            max={11}
                            placeholder="in"
                            value={heightIn}
                            onChange={(e) => handleImperialHeightIn(e.target.value)}
                            className="w-8 bg-transparent text-center text-xs font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                          />
                          <span className="text-[10px] font-bold text-navy dark:text-blue-400">in</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Card Footer Banner */}
                <div className={cn(
                  "border-t px-2.5 py-1.5 transition-colors",
                  hasBmiInputError
                    ? "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300"
                    : "bg-slate-100/90 dark:bg-slate-800/90 border-slate-200/70 dark:border-slate-700/70"
                )}>
                  {hasBmiInputError ? (
                    <div className="text-center py-0.5">
                      <p className="text-[10px] font-bold leading-tight flex items-center justify-center gap-1 text-rose-600 dark:text-rose-400">
                        <span className="text-xs">⚠️</span>
                        {isWeightError && isHeightError
                          ? t('assessment.validation.enterRealisticValues', 'Please enter realistic height & weight values')
                          : isWeightError
                            ? t('assessment.validation.weightRangeShort', 'Weight: 10–350 kg (22–770 lbs)')
                            : t('assessment.validation.heightRangeShort', "Height: 50–250 cm (1'8\"–8'2\")")}
                      </p>
                    </div>
                  ) : numericBmi >= 10 && numericBmi <= 80 ? (
                    <div className="text-center">
                      <p className="text-[9px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold">
                        {t('assessment.interview.bmiCalculated', 'Calculated BMI')}
                      </p>
                      <p className="text-xs font-bold text-navy dark:text-blue-300 mt-0.5">
                        <span className="text-blue-600 dark:text-blue-400 text-sm font-black mr-1">{form.bmi}</span> kg/m²
                      </p>
                    </div>
                  ) : (
                    <p className="text-center text-[10px] font-semibold text-navy dark:text-blue-300 leading-tight">
                      {t('assessment.interview.enterHeightWeightToCalc', 'Enter height & weight to calculate BMI')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Navigation Buttons: Below choices and calculator card */}
            <div className="mt-10 flex flex-wrap items-center gap-5 relative z-30">
              <button
                type="button"
                onClick={onBack}
                disabled={!canBack}
                className="rounded-full bg-white/10 px-8 py-3 ring-1 ring-inset ring-white/45 backdrop-blur-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-40 disabled:pointer-events-none cursor-pointer text-sm sm:text-base active:scale-[0.98]"
              >
                {t('assessment.interview.previousQuestion', 'Previous')}
              </button>

              {onSkip ? (
                <button
                  type="button"
                  onClick={onSkip}
                  className="rounded-full px-6 py-3 font-semibold text-white/70 hover:text-white transition cursor-pointer text-sm sm:text-base active:scale-[0.98]"
                >
                  {t('assessment.interview.skip', 'Skip')}
                </button>
              ) : null}

              <button
                type="button"
                onClick={onContinue}
                disabled={!isContinueReady || analyzing}
                className="rounded-full bg-white px-10 py-3 font-semibold transition hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-md text-sm sm:text-base active:scale-[0.98]"
                style={{ color: theme?.buttonText || '#12488F' }}
              >
                {continueLabel || t('assessment.interview.nextQuestion', 'Next question')}
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* Question illustration (sized and faded by .assessment-illustration) */}
      <img
        src="/images/png/bmiscale.webp"
        alt="BMI Scale and Medical Record"
        className="assessment-illustration"
        onError={(e) => {
          // Try the fallback once; never loop if it fails too.
          if (e.currentTarget.dataset.fallbackTried) return
          e.currentTarget.dataset.fallbackTried = '1'
          if (!e.currentTarget.src.endsWith('/images/png/bmiscale.webp')) {
            e.currentTarget.src = '/images/png/bmiscale.webp'
          }
        }}
      />
    </div>
  )
}

function getBmiStatus(bmi) {
  const num = Number(bmi)
  if (!num || num < 10 || num > 80) return null
  if (num < 18.5) {
    return {
      id: 'underweight',
      labelKey: 'assessment.options.bmi.underweight',
      defaultLabel: 'Underweight',
      range: '< 18.5',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
      activeRing: 'ring-sky-500 border-sky-500 bg-sky-50/80 dark:bg-sky-950/40',
      dotClass: 'bg-sky-500',
    }
  }
  if (num < 23.0) {
    return {
      id: 'normal',
      labelKey: 'assessment.options.bmi.normal',
      defaultLabel: 'Normal weight',
      range: '18.5 – 22.9',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      activeRing: 'ring-emerald-500 border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/40',
      dotClass: 'bg-emerald-500',
    }
  }
  if (num < 27.5) {
    return {
      id: 'Overweight',
      labelKey: 'assessment.options.bmi.overweight',
      defaultLabel: 'Overweight',
      range: '23.0 – 27.4',
      badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      activeRing: 'ring-amber-500 border-amber-500 bg-amber-50/80 dark:bg-amber-950/40',
      dotClass: 'bg-amber-500',
    }
  }
  return {
    id: 'obese',
    labelKey: 'assessment.options.bmi.obese',
    defaultLabel: 'Obese',
    range: '≥ 27.5',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
    activeRing: 'ring-rose-500 border-rose-500 bg-rose-50/80 dark:bg-rose-950/40',
    dotClass: 'bg-rose-500',
  }
}
