// The waist question, with sex-specific ranges and an exact-value field.
import { useState } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'
import { optionCardClass } from './QuestionParts'

export function WaistQuestionCard({
  isSplitLayout = false,
  questionNumber,
  theme,
  form,
  qcm,
  isOther = false,
  sex = null,
  onField,
  onPickSegment,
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
  const [unit, setUnit] = useState('metric') // 'metric' | 'imperial'
  const [customVal, setCustomVal] = useState(() => {
    if (!form.waist_circumference) return ''
    if (unit === 'imperial') {
      return String(Math.round(Number(form.waist_circumference) / 2.54))
    }
    return String(form.waist_circumference)
  })

  const currentWaistCm = Number(form.waist_circumference) || null
  const selectedGroup = qcm?.waist_group

  const menOptions = [
    {
      id: 'men_low',
      label: unit === 'metric' ? t('assessment.interview.waistMenLow', '< 94cm') : t('assessment.interview.waistMenLowImperial', '< 37 in'),
      desc: 'Normal / low risk',
      cmValue: 88,
      group: 'men_low',
      match: (cm) => cm > 0 && cm < 94,
    },
    {
      id: 'men_mid',
      label: unit === 'metric' ? t('assessment.interview.waistMenMid', '94 - 102cm') : t('assessment.interview.waistMenMidImperial', '37 - 40 in'),
      desc: 'Increased metabolic risk',
      cmValue: 98,
      group: 'men_mid',
      match: (cm) => cm >= 94 && cm <= 102,
    },
    {
      id: 'men_high',
      label: unit === 'metric' ? t('assessment.interview.waistMenHigh', '> 102cm') : t('assessment.interview.waistMenHighImperial', '> 40 in'),
      desc: 'Substantially increased risk',
      cmValue: 106,
      group: 'men_high',
      match: (cm) => cm > 102,
    },
  ]

  const womenOptions = [
    {
      id: 'women_low',
      label: unit === 'metric' ? t('assessment.interview.waistWomenLow', '< 80cm') : t('assessment.interview.waistWomenLowImperial', '< 31.5 in'),
      desc: 'Normal / low risk',
      cmValue: 75,
      group: 'women_low',
      match: (cm) => cm > 0 && cm < 80,
    },
    {
      id: 'women_mid',
      label: unit === 'metric' ? t('assessment.interview.waistWomenMid', '80 - 88cm') : t('assessment.interview.waistWomenMidImperial', '31.5 - 35 in'),
      desc: 'Increased metabolic risk',
      cmValue: 84,
      group: 'women_mid',
      match: (cm) => cm >= 80 && cm <= 88,
    },
    {
      id: 'women_high',
      label: unit === 'metric' ? t('assessment.interview.waistWomenHigh', '> 88cm') : t('assessment.interview.waistWomenHighImperial', '> 35 in'),
      desc: 'Substantially increased risk',
      cmValue: 92,
      group: 'women_high',
      match: (cm) => cm > 88,
    },
  ]

  const handleSelectOption = (opt) => {
    onPickSegment('waist_group', { id: opt.group, label: opt.label }, 'waist_circumference')
    onField('waist_circumference', String(opt.cmValue))
    if (unit === 'imperial') {
      setCustomVal(String(Math.round(opt.cmValue / 2.54)))
    } else {
      setCustomVal(String(opt.cmValue))
    }
  }

  const handleCustomChange = (raw) => {
    setCustomVal(raw)
    const num = Number(raw)
    if (!raw.trim() || Number.isNaN(num) || num <= 0) {
      onField('waist_circumference', '')
      return
    }
    const isOut = unit === 'metric' ? (num < 40 || num > 220) : (num < 16 || num > 86)
    if (isOut) {
      onField('waist_circumference', '')
      return
    }
    const cm = unit === 'imperial' ? (num * 2.54).toFixed(1) : String(num)
    onField('waist_circumference', cm)

    const list = form.sex === 'female' ? womenOptions : menOptions
    const matched = list.find((o) => o.match(Number(cm)))
    if (matched) {
      onPickSegment('waist_group', { id: matched.group, label: matched.label }, 'waist_circumference')
    }
  }

  const numCustom = Number(customVal)
  const isWaistError = Boolean(String(customVal || '').trim()) && (
    Number.isNaN(numCustom) ||
    (unit === 'metric' ? (numCustom < 40 || numCustom > 220) : (numCustom < 16 || numCustom > 86))
  )

  const isContinueReady = !isWaistError && (Boolean(form.waist_circumference) || Boolean(qcm?.waist_group))
  const isFemale = form.sex === 'female'
  const currentOptions = isFemale ? womenOptions : menOptions
  const categoryTitle = isFemale ? t('assessment.interview.women', 'Women') : t('assessment.interview.men', 'Men')

  const waistTitle = isOther
    ? (form?.sex === 'female' || sex === 'female'
        ? t('assessment.interview.herWaistTitle', "What's her waist circumference?")
        : form?.sex === 'male' || sex === 'male'
          ? t('assessment.interview.hisWaistTitle', "What's his waist circumference?")
          : t('assessment.interview.theirWaistTitle', "What's their waist circumference?"))
    : t('assessment.interview.waistQuestionTitle', "What's your waist circumference?")

  return (
    <div className="assessment-card-enter relative w-full flex-1 flex flex-col justify-center min-h-0 h-full">
      {/* Left Content */}
      <main className="w-full lg:w-[58%] flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-6 relative z-20 text-white">
        <div className="flex items-start gap-5">
          {/* Question Number */}
          <div className="patient-glass hidden h-12 w-12 sm:flex sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl sm:rounded-3xl text-2xl sm:text-3xl font-bold text-white">
            {questionNumber || 3}
          </div>

          <div className="flex-1 min-w-0">
            <h1 className="text-3xl sm:text-4xl font-bold leading-tight text-white">
              {waistTitle}
            </h1>

            <p className="mt-4 text-base sm:text-lg text-white/80">
              {t('assessment.interview.waistQuestionHelper', 'Measured below the ribs, usually at the level of the navel')}
            </p>

        {/* Unit Toggle */}
        <div className="mb-8 flex w-fit rounded-full bg-white/20 p-1">
          <button
            id="imperial"
            type="button"
            onClick={() => {
              setUnit('imperial')
              if (form.waist_circumference) {
                setCustomVal(String(Math.round(Number(form.waist_circumference) / 2.54)))
              }
            }}
            className={cn(
              'rounded-full px-6 py-2 text-sm sm:text-base font-semibold transition-all cursor-pointer',
              unit === 'imperial' ? (theme?.toggleActive ? `${theme.toggleActive} shadow-xs` : 'bg-blue-500 text-white shadow-xs') : 'text-white/70 hover:text-white'
            )}
          >
            {t('assessment.interview.imperial', 'Imperial')}
          </button>

          <button
            id="metric"
            type="button"
            onClick={() => {
              setUnit('metric')
              if (form.waist_circumference) {
                setCustomVal(String(form.waist_circumference))
              }
            }}
            className={cn(
              'rounded-full px-6 py-2 text-sm sm:text-base font-semibold transition-all cursor-pointer',
              unit === 'metric' ? (theme?.toggleActive ? `${theme.toggleActive} shadow-xs` : 'bg-blue-500 text-white shadow-xs') : 'text-white/70 hover:text-white'
            )}
          >
            {t('assessment.interview.metric', 'Metric')}
          </button>
        </div>

        {/* Options: show only the relevant sex options */}
        <div className="max-w-md text-white">
          <h2 className="mb-5 text-2xl font-semibold">
            {categoryTitle}
          </h2>

          <div className="space-y-4 pt-1">
            {currentOptions.map((opt) => {
              const isSelected = selectedGroup === opt.group || (currentWaistCm && opt.match(currentWaistCm))
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectOption(opt)}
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

        {/* Optional Direct Entry */}
        <div className="mt-8 flex flex-col items-start gap-1.5">
          <div className="flex items-center gap-3">
            <span className="text-sm text-white/70">
              {t('assessment.interview.orEnterExactWaist', 'Or enter exact waist')}:
            </span>
            <div className={cn(
              "flex items-center rounded-full px-4 py-1.5 border transition-all",
              isWaistError
                ? "bg-rose-500/20 border-rose-400 text-rose-100 ring-2 ring-rose-400/40"
                : "bg-white/15 border-white/30 focus-within:border-white"
            )}>
              <input
                type="number"
                min={unit === 'metric' ? 40 : 16}
                max={unit === 'metric' ? 220 : 86}
                step="0.5"
                placeholder={unit === 'metric' ? 'e.g. 92' : 'e.g. 36'}
                value={customVal}
                onChange={(e) => handleCustomChange(e.target.value)}
                className="w-20 bg-transparent text-sm font-semibold text-white placeholder:text-white/40 focus:outline-none"
              />
              <span className="text-xs font-bold text-white/80 ml-1.5">
                {unit === 'metric' ? 'cm' : 'in'}
              </span>
            </div>
          </div>
          {isWaistError && (
            <p className="text-xs font-semibold text-rose-300 flex items-center gap-1 pl-1 animate-fadeIn">
              <span>⚠️</span>
              {t('assessment.validation.waistRange', 'Waist must be between 40 and 220 cm (16–86 in).')}
            </p>
          )}
        </div>

        {/* Buttons */}
        <div className="mt-10 flex flex-wrap items-center gap-5 relative z-30">
          <button
            type="button"
            onClick={onBack}
            disabled={!canBack}
            className="rounded-full bg-white/10 px-8 py-3 ring-1 ring-inset ring-white/45 backdrop-blur-sm font-semibold text-white transition hover:bg-white/10 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
          >
            {t('assessment.interview.previousQuestion', 'Previous')}
          </button>

          {onSkip ? (
            <button
              type="button"
              onClick={onSkip}
              className="rounded-full px-6 py-3 font-semibold text-white/70 hover:text-white transition cursor-pointer"
            >
              {t('assessment.interview.skip', 'Skip')}
            </button>
          ) : null}

          <button
            type="button"
            onClick={onContinue}
            disabled={!isContinueReady || analyzing}
            className="rounded-full bg-white px-10 py-3 font-semibold transition hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-md"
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
        src={
          form?.sex === 'female'
            ? '/images/png/waist-measurement-female.webp'
            : form?.sex === 'male'
              ? '/images/png/waist-measurement-male.webp'
              : '/images/png/waist-measurement.webp'
        }
        alt="Person measuring waist"
        className="assessment-illustration assessment-illustration--bleed"
        onError={(e) => {
          // Try the generic photo once; never loop if it fails too.
          if (e.currentTarget.dataset.fallbackTried) return
          e.currentTarget.dataset.fallbackTried = '1'
          if (!e.currentTarget.src.endsWith('/images/png/waist-measurement.webp')) {
            e.currentTarget.src = '/images/png/waist-measurement.webp'
          }
        }}
      />
    </div>
  )
}

/** Glass option card used by every single-choice answer list. */
