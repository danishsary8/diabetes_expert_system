// Building blocks shared by the health check questions: the question
// layout, answer cards, yes/no buttons, symptom grid and lab form.
import { Activity, Check, ClipboardList, Eye, Plus, TestTube2, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { getFactLabel, nodeFields } from '../interview-flow'
import { getFieldSymptomMedia } from '../symptom-media'
import { NODE_ICONS, FIELD_ICONS } from './question-icons'

export function optionCardClass(isSelected) {
  return cn(
    'flex w-full items-center gap-4 group cursor-pointer select-none rounded-2xl px-4 py-3 text-left ring-1 ring-inset transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
    isSelected
      ? 'bg-white/25 ring-white/70 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.5)]'
      : 'bg-white/[0.07] ring-white/20 hover:bg-white/[0.14] hover:ring-white/40'
  )
}

export function QuestionCard({
  node,
  questionNumber,
  title,
  helper,
  medicalTerm,
  symptomMedia,
  onPreviewImage,
  actions,
  t,
  children,
}) {
  const Icon = NODE_ICONS[node?.icon] || ClipboardList
  const displayMedia = symptomMedia

  return (
    <div className="assessment-card-enter relative w-full flex-1 flex flex-col justify-center min-h-0 h-full">
      {/* Left Content */}
      {/* Without an illustration the question takes the full width, so long
          checklists and lab forms fit on one screen. */}
      <section
        aria-labelledby="health-check-question"
        data-wide={displayMedia ? undefined : ''}
        className={cn(
          'assessment-question w-full flex flex-col justify-between px-6 sm:px-12 lg:px-16 py-6 relative z-20 text-white min-h-[460px] lg:min-h-[520px]',
          displayMedia ? 'lg:w-[58%]' : 'lg:max-w-6xl'
        )}
      >
        <div className="flex items-start gap-5">
          {/* Question Number Badge */}
          <div className="patient-glass hidden h-12 w-12 sm:flex sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl sm:rounded-3xl text-2xl sm:text-3xl font-bold text-white">
            {questionNumber || 1}
          </div>

          <div className="flex-1 min-w-0">
            <h1 id="health-check-question" className="text-3xl sm:text-4xl font-bold leading-tight text-white">
              {title}
            </h1>

            {helper ? (
              <p className="mt-4 text-base sm:text-lg text-white/80 max-w-xl">
                {helper}
              </p>
            ) : null}

            {/* Mobile Image Banner */}
            {displayMedia ? (
              <div className="lg:hidden w-full h-48 sm:h-56 my-5 rounded-2xl overflow-hidden flex items-center justify-center bg-white/10 p-2">
                <img
                  src={displayMedia.image}
                  alt={displayMedia.name || title}
                  className="h-full w-auto max-w-full object-contain"
                />
              </div>
            ) : null}

            <div className="mt-8">{children}</div>

            {/* Buttons */}
            {actions ? (
              <div className="mt-10 relative z-30">
                {actions}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      {/* Question illustration (sized and faded by .assessment-illustration) */}
      {displayMedia ? (
        <img
          src={displayMedia.image}
          alt={displayMedia.name || title}
          className="assessment-illustration"
          loading="eager"
          onError={(e) => {
            // `src` is absolute and fallbackImage is relative: compare the
            // path, and only try the fallback once.
            const current = e.currentTarget.src
            if (e.currentTarget.dataset.fallbackTried) return
            e.currentTarget.dataset.fallbackTried = '1'
            if (displayMedia?.fallbackImage && !current.endsWith(displayMedia.fallbackImage)) {
              e.currentTarget.src = displayMedia.fallbackImage
            }
          }}
        />
      ) : null}
    </div>
  )
}

export function YesNoButtons({ value, onPick, noLabel, yesLabel, theme, t }) {
  const options = [
    { v: true, label: yesLabel || t('assessment.interview.answerYes', 'Yes') },
    { v: false, label: noLabel || t('assessment.interview.answerNo', 'No') },
  ]
  return (
    <div className="space-y-3 max-w-md pt-1" role="radiogroup">
      {options.map((opt) => {
        const isSelected = value === opt.v
        return (
          <button
            key={String(opt.v)}
            type="button"
            role="radio"
            aria-checked={isSelected}
            onClick={() => onPick(opt.v)}
            className={cn(
              'flex w-full items-center gap-4 group cursor-pointer select-none rounded-2xl px-4 py-3.5 text-left ring-1 ring-inset transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
              isSelected
                ? 'bg-white/25 ring-white/70 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.5)]'
                : 'bg-white/[0.07] ring-white/20 hover:bg-white/[0.14] hover:ring-white/40'
            )}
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
  )
}

export function MultiGrid({ node, form, ctx, t, factsMap, language, onToggle, onNone, onPreviewImage }) {
  /* ctx carries the settled probe ids so the shrink filter can't mistake a
     just-tapped choice for "already asked" — choices must stay visible. */
  const fields = nodeFields(node, ctx || { form })
  const selectedCount = fields.filter((f) => form[f]).length
  return (
    <div>
      <div className="multi-grid grid gap-3 sm:grid-cols-2">
        {fields.map((key) => {
          const FIcon = FIELD_ICONS[key] || Activity
          const active = Boolean(form[key])
          const fact = factsMap?.get(key)
          const label = getFactLabel(key, factsMap, language, t)
          const media = getFieldSymptomMedia(key, language)

          if (media) {
            return (
              <div
                key={key}
                onClick={() => onToggle(node, key, !active)}
                className={cn(
                  'assessment-card-enter relative flex items-center gap-3.5 rounded-2xl border-2 p-2.5 text-left transition-all duration-200 group cursor-pointer overflow-hidden',
                  active
                    ? 'border-2 border-white bg-white/30 text-white font-bold ring-2 ring-white/50'
                    : 'border border-white/20 bg-white/10 hover:bg-white/20 text-white',
                )}
                role="checkbox"
                aria-checked={active}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault()
                    onToggle(node, key, !active)
                  }
                }}
              >
                {/* Visual Thumbnail */}
                <div
                  className="relative h-14 w-14 sm:h-16 sm:w-16 shrink-0 overflow-hidden rounded-xl bg-white/10 border border-white/20"
                  onClick={(e) => {
                    if (onPreviewImage) {
                      e.stopPropagation()
                      onPreviewImage(media)
                    }
                  }}
                  title={t?.('assessment.interview.enlargePhoto', 'Click to enlarge photo')}
                >
                  <img
                    src={media.image}
                    alt={label}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/40 to-transparent" />
                  <span className="absolute bottom-1 right-1 flex h-4 w-4 items-center justify-center rounded-sm bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                    <Eye className="h-2.5 w-2.5" />
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <span
                    className={cn(
                      'block leading-snug transition-colors text-sm',
                      active ? 'text-white font-bold' : 'text-white/90 font-medium',
                    )}
                  >
                    {label}
                  </span>
                  {media.medicalTerm ? (
                    <span className="mt-0.5 inline-block text-[11px] text-white/70 font-medium">
                      {media.medicalTerm}
                    </span>
                  ) : null}
                </div>

                <span
                  className={cn(
                    'mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all',
                    active
                      ? 'border-white bg-white text-blue-600 shadow-xs'
                      : 'border-white/40 bg-white/10 text-transparent',
                  )}
                >
                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                </span>
              </div>
            )
          }

          return (
            <button
              key={key}
              type="button"
              onClick={() => onToggle(node, key, !active)}
              title={fact?.question || undefined}
              className={cn(
                'flex items-center gap-3 rounded-2xl p-3 text-left transition-all duration-200 cursor-pointer',
                active
                  ? 'border-2 border-white bg-white/30 text-white font-bold ring-2 ring-white/50'
                  : 'border border-white/20 bg-white/10 hover:bg-white/20 text-white',
              )}
            >
              <FIcon
                className={cn(
                  'h-4 w-4 shrink-0 transition-colors',
                  active ? 'text-white' : 'text-white/70',
                )}
                strokeWidth={2}
              />
              <span className="flex-1 min-w-0">
                <span
                  className={cn(
                    'block leading-snug transition-colors text-[0.95rem]',
                    active ? 'font-bold text-white' : 'font-medium text-white/90',
                  )}
                >
                  {label}
                </span>
              </span>
              <span className={cn('flex h-5 w-5 items-center justify-center rounded-full border', active ? 'border-white bg-white text-blue-600' : 'border-white/40')}>
                {active ? <Check className="h-3 w-3 stroke-[3]" /> : null}
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onNone(node)}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/25 transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" /> {t('assessment.interview.noneOfThese', 'None of these')}
        </button>
        <span className="text-xs font-medium text-white/80">
          {selectedCount ? t('assessment.interview.selectedCount', `${selectedCount} selected`) : ''}
        </span>
      </div>
    </div>
  )
}

export function SegmentButtons({ options, value, onChange }) {
  return (
    <div className="segment-group">
      {options.map((opt) => (
        <button key={opt.id} type="button" aria-pressed={value === opt.id} className={cn('segment-btn', value === opt.id && 'active')} onClick={() => onChange(opt)}>
          <div className="text-sm font-semibold">{opt.label}</div>
          {opt.sub ? <div className="mt-0.5 text-[11px] opacity-70">{opt.sub}</div> : null}
        </button>
      ))}
    </div>
  )
}

export function LabsSection({ form, qcm, t, labOptions, renderBadge, extraLabs, onAddExtraLab, onRemoveExtraLab, onField, onPickSegment, onSetCustom }) {
  const fg = String(form.fasting_glucose || '').trim()
  const hb = String(form.hba1c || '').trim()
  const og = String(form.ogtt_2h || '').trim()
  const isFgInvalid = fg !== '' && (Number.isNaN(Number(fg)) || Number(fg) < 40 || Number(fg) > 600)
  const isHbInvalid = hb !== '' && (Number.isNaN(Number(hb)) || Number(hb) < 3 || Number(hb) > 20)
  const isOgInvalid = og !== '' && (Number.isNaN(Number(og)) || Number(og) < 40 || Number(og) > 800)

  return (
    <div className="labs-grid space-y-4">
      <div className="q-section">
        <div className="q-section-title"><TestTube2 className="h-5 w-5 text-slate-500" /> {t('assessment.labs.fastingTitle', 'Fasting Blood Glucose')}</div>
        <p className="q-section-sub">{t('assessment.labs.fastingHelper', 'mg/dL — after 8+ hours of fasting')}</p>
        <div className="mt-3">
          <SegmentButtons options={labOptions.fasting} value={qcm.fasting_group} onChange={(opt) => onPickSegment('fasting_group', opt, 'fasting_glucose')} />
          <label className="mt-3 block">
            <span className="label-text">{t('assessment.exactValueMgDl', 'Exact value (mg/dL)')} {renderBadge(form.fasting_glucose, { critical: 200, diabetes: 126, prediabetes: 100 })}</span>
            <input
              className={cn("input-base", isFgInvalid && "border-rose-400 bg-rose-50/50 dark:bg-rose-950/30 ring-1 ring-rose-400")}
              type="number"
              aria-invalid={isFgInvalid}
              min={40}
              max={600}
              placeholder="e.g. 115"
              value={form.fasting_glucose}
              onChange={(e) => onSetCustom('fasting_group', 'fasting_glucose', e.target.value)}
            />
            {isFgInvalid && (
              <p className="mt-1 text-xs font-semibold text-rose-500 flex items-center gap-1">
                <span>⚠️</span> {t('assessment.validation.fastingRange', 'Fasting glucose must be 40–600 mg/dL.')}
              </p>
            )}
          </label>
        </div>
      </div>

      <div className="q-section">
        <div className="q-section-title"><Activity className="h-5 w-5 text-slate-500" /> {t('assessment.labs.hba1cTitle', 'HbA1c (Glycated Hemoglobin)')}</div>
        <p className="q-section-sub">{t('assessment.labs.hba1cHelper', 'Percentage — reflects 2–3 month average blood sugar')}</p>
        <div className="mt-3">
          <SegmentButtons options={labOptions.hba1c} value={qcm.hba1c_group} onChange={(opt) => onPickSegment('hba1c_group', opt, 'hba1c')} />
          <label className="mt-3 block">
            <span className="label-text">{t('assessment.exactValuePercent', 'Exact value (%)')} {renderBadge(form.hba1c, { critical: 10, diabetes: 6.5, prediabetes: 5.7 })}</span>
            <input
              className={cn("input-base", isHbInvalid && "border-rose-400 bg-rose-50/50 dark:bg-rose-950/30 ring-1 ring-rose-400")}
              type="number"
              aria-invalid={isHbInvalid}
              step="0.1"
              min={3}
              max={20}
              placeholder="e.g. 6.1"
              value={form.hba1c}
              onChange={(e) => onSetCustom('hba1c_group', 'hba1c', e.target.value)}
            />
            {isHbInvalid && (
              <p className="mt-1 text-xs font-semibold text-rose-500 flex items-center gap-1">
                <span>⚠️</span> {t('assessment.validation.hba1cRange', 'HbA1c must be 3–20%.')}
              </p>
            )}
          </label>
        </div>
      </div>

      <div className="q-section">
        <div className="q-section-title"><TestTube2 className="h-5 w-5 text-slate-500" /> {t('assessment.labs.ogttTitle', '2-Hour OGTT (optional)')}</div>
        <div className="mt-3">
          <SegmentButtons options={labOptions.ogtt} value={qcm.ogtt_group} onChange={(opt) => onPickSegment('ogtt_group', opt, 'ogtt_2h')} />
          <label className="mt-3 block">
            <span className="label-text">{t('assessment.exactValueMgDl', 'Exact value (mg/dL)')}</span>
            <input
              className={cn("input-base", isOgInvalid && "border-rose-400 bg-rose-50/50 dark:bg-rose-950/30 ring-1 ring-rose-400")}
              type="number"
              aria-invalid={isOgInvalid}
              min={40}
              max={800}
              placeholder="e.g. 165"
              value={form.ogtt_2h}
              onChange={(e) => onSetCustom('ogtt_group', 'ogtt_2h', e.target.value)}
            />
            {isOgInvalid && (
              <p className="mt-1 text-xs font-semibold text-rose-500 flex items-center gap-1">
                <span>⚠️</span> {t('assessment.validation.ogttRange', '2-hour OGTT must be 40–800 mg/dL.')}
              </p>
            )}
          </label>
        </div>
      </div>

      <div className="q-section">
        <div className="q-section-title"><Plus className="h-5 w-5 text-slate-500" /> {t('assessment.additionalLabTests', 'Additional lab tests (optional)')}</div>
        <div className="mt-3 grid gap-3 md:grid-cols-[1.2fr_1fr_auto]">
          <input className="input-base" aria-label={t('assessment.testName', 'Test name')} placeholder={t('assessment.testName', 'Test name')} value={form.extra_lab_name} onChange={(e) => onField('extra_lab_name', e.target.value)} />
          <input className="input-base" aria-label={t('assessment.value', 'Value')} placeholder={t('assessment.value', 'Value')} type="number" step="0.01" value={form.extra_lab_value} onChange={(e) => onField('extra_lab_value', e.target.value)} />
          <button type="button" className="btn-secondary gap-1.5" onClick={onAddExtraLab}><Plus className="h-4 w-4" /> {t('assessment.add', 'Add')}</button>
        </div>
        {extraLabs.length ? (
          <ul className="mt-3 space-y-2">
            {extraLabs.map((lab, i) => (
              <li key={i} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-800">
                <span>{lab.test_name}: <strong>{lab.test_value}</strong></span>
                <button type="button" className="btn-secondary gap-1 px-2.5 py-1.5 text-xs" onClick={() => onRemoveExtraLab(i)}><Trash2 className="h-3.5 w-3.5" /> {t('assessment.remove', 'Remove')}</button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  )
}
