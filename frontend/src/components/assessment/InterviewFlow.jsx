import { useEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { AppSelect, Skeleton } from '@/components/ui'
import { cn } from '@/lib/utils'
import { useLanguage } from '@/contexts/LanguageContext'
import { getNodeQuestion, getNodeHelper, getNodeMedicalTerm } from './interview-flow'
import { getNodeSymptomMedia } from './symptom-media'
import { BmiQuestionCard } from './interview/BmiQuestionCard'
import { WaistQuestionCard } from './interview/WaistQuestionCard'
import {
  LabsSection, MultiGrid, QuestionCard, YesNoButtons, optionCardClass,
} from './interview/QuestionParts'

export function InterviewFlow(props) {
  const {
    isSplitLayout = false,
    theme,
    questionNumber = 1,
    totalQuestions = 8,
    node, form, qcm, t,
    patients, loadingPatients,
    subjectOptions = [], subjectValue = null, onSelectSubject,
    ageOptions, bmiOptions = [], labOptions, renderBadge,
    extraLabs, onAddExtraLab, onRemoveExtraLab,
    onField, onPickSegment, onSetCustom, onCalculateBmi,
    onYesNo, onChoice, onToggleMulti, onMultiNone,
    onContinue, onSkip, onBack, canBack = false, analyzing, editing,
    doneIds = [], skippedIds = [],
    factsMap = null, fieldGroups = null,
  } = props

  const { language } = useLanguage()
  const [previewMedia, setPreviewMedia] = useState(null)
  const symptomMedia = getNodeSymptomMedia(node, language)

  const inputRef = useRef(null)
  useEffect(() => { if (node?.kind === 'number' && inputRef.current) inputRef.current.focus() }, [node?.id])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape' && previewMedia) {
        setPreviewMedia(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [previewMedia])

  if (!node) return null

  const isOther = subjectValue === 'other' || Boolean(props.needsPatient)
  const sex = form?.sex
  const subjectCtx = { isOther, sex }

  const title = getNodeQuestion(node, factsMap, language, t, subjectCtx)
  const helper = getNodeHelper(node, factsMap, language, t, subjectCtx)
  const medicalTerm = getNodeMedicalTerm(node, factsMap)
  const continueLabel = editing ? t('assessment.interview.doneEditing', 'Done') : t('common.continue', 'Continue')

  /* ── Special Dedicated Layout for BMI: Ada Health inspired ── */
  if (node.kind === 'body') {
    return (
      <BmiQuestionCard
        isSplitLayout={isSplitLayout}
        questionNumber={questionNumber}
        theme={theme}
        form={form}
        qcm={qcm}
        isOther={isOther}
        sex={sex}
        onField={onField}
        onPickSegment={onPickSegment}
        onSetCustom={onSetCustom}
        onCalculateBmi={onCalculateBmi}
        onContinue={onContinue}
        onBack={onBack}
        canBack={canBack}
        onSkip={onSkip}
        continueEnabled={Number(form.bmi) >= 10 || Boolean(qcm?.bmi_group)}
        analyzing={analyzing}
        continueLabel={continueLabel}
        onPreviewImage={setPreviewMedia}
        t={t}
      />
    )
  }

  /* ── Special Dedicated Layout for Waist: Ada Health Question 3 inspired ── */
  if (node.kind === 'waist') {
    return (
      <WaistQuestionCard
        isSplitLayout={isSplitLayout}
        questionNumber={questionNumber}
        theme={theme}
        form={form}
        qcm={qcm}
        isOther={isOther}
        sex={sex}
        onField={onField}
        onPickSegment={onPickSegment}
        onContinue={onContinue}
        onBack={onBack}
        canBack={canBack}
        onSkip={onSkip}
        continueEnabled={Boolean(form.waist_circumference) || Boolean(qcm?.waist_group)}
        analyzing={analyzing}
        continueLabel={continueLabel}
        onPreviewImage={setPreviewMedia}
        t={t}
      />
    )
  }

  let body = null
  let continueEnabled = true

  if (node.kind === 'patient') {
    body = loadingPatients
      ? <Skeleton className="h-11 w-full rounded-xl" />
      : (
        <AppSelect
          value={form.patient_id}
          onValueChange={(v) => { onField('patient_id', v); onContinue() }}
          placeholder={t('assessment.patient.selectPlaceholder', 'Select a patient')}
          includeEmpty
          emptyLabel={patients.length ? t('assessment.patient.selectPlaceholder', 'Select a patient') : t('assessment.patient.noPatients', 'No patients found')}
          options={patients.map((p) => ({ value: String(p.id), label: `${p.full_name} (#${p.id})` }))}
        />
      )
  } else if (node.kind === 'subject') {
    /* Patient accounts: "Myself / Someone else" with Ada radio cards */
    body = (
      <div className="space-y-3 max-w-lg pt-1" role="radiogroup">
        {subjectOptions.map((option) => {
          const active = subjectValue === option.id
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelectSubject(option.id)}
              className={cn(
                'flex w-full items-start gap-4 group cursor-pointer select-none rounded-2xl px-4 py-4 text-left ring-1 ring-inset transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white',
                active
                  ? 'bg-white/25 ring-white/70 shadow-[0_14px_30px_-16px_rgba(0,0,0,0.5)]'
                  : 'bg-white/[0.07] ring-white/20 hover:bg-white/[0.14] hover:ring-white/40'
              )}
            >
              <div
                className={cn(
                  'h-9 w-9 sm:h-10 sm:w-10 rounded-full shrink-0 flex items-center justify-center transition-all duration-200 mt-0.5',
                  active
                    ? 'bg-white border-2 border-white shadow-md'
                    : 'bg-white/15 border-2 border-white/50 group-hover:border-white'
                )}
              >
                {active ? (
                  <Check
                    className="h-5 w-5 sm:h-5.5 sm:w-5.5"
                    strokeWidth={3}
                    style={{ color: theme?.buttonText || '#1d4ed8' }}
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1">
                <span className={cn('block text-lg sm:text-xl transition-colors', active ? 'font-bold text-white' : 'font-medium text-white/90 group-hover:text-white')}>
                  {t(option.labelKey, option.labelFallback)}
                </span>
                <span className="mt-0.5 block text-sm text-white/70">
                  {t(option.descKey, option.descFallback)}
                </span>
              </div>
            </button>
          )
        })}
      </div>
    )
  } else if (node.kind === 'number') {
    const rawVal = String(form[node.field] || '').trim()
    const numVal = Number(rawVal)
    const isAgeField = node.field === 'age'
    const isAgeError = isAgeField && rawVal !== '' && (Number.isNaN(numVal) || numVal < 1 || numVal > 120)
    continueEnabled = rawVal !== '' && !isAgeError
    body = (
      <div className="space-y-6">
        <div>
          <input
            ref={inputRef}
            className={cn(
              'w-48 text-3xl font-bold rounded-2xl px-5 py-3 outline-none transition-all',
              isAgeError
                ? 'bg-rose-500/20 border-2 border-rose-400 text-rose-100 ring-2 ring-rose-400/30 focus:border-rose-400'
                : 'bg-white/15 border-2 border-white/30 text-white placeholder:text-white/40 focus:border-white'
            )}
            type="number"
            min={1}
            max={120}
            inputMode="numeric"
            placeholder={t('assessment.interview.agePlaceholder', 'e.g. 42')}
            value={form[node.field]}
            onChange={(e) => onSetCustom(node.qcm, node.field, e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && continueEnabled) onContinue() }}
          />
          {isAgeError && (
            <p className="mt-3 text-sm font-semibold text-rose-300 flex items-center gap-1.5 animate-fadeIn">
              <span className="text-base">⚠️</span>
              {t('assessment.validation.ageRange', 'Please enter a valid age between 1 and 120.')}
            </p>
          )}
        </div>
        {ageOptions && ageOptions.length > 0 ? (
          <div>
            <span className="block text-sm font-semibold text-white/80 mb-3">
              {t('assessment.interview.orSelectRange', 'Or select age range')}:
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-lg">
              {ageOptions.map((opt) => {
                const active = qcm[node.qcm] === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onPickSegment(node.qcm, opt, node.field)}
                    className={cn(
                      'rounded-full px-5 py-2.5 text-sm font-semibold transition-all cursor-pointer text-center',
                      active
                        ? (theme?.toggleActive ? `${theme.toggleActive} shadow-md` : 'bg-blue-500 text-white shadow-md')
                        : 'bg-white/15 text-white/80 hover:text-white hover:bg-white/25'
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    )
  } else if (node.kind === 'choice') {
    const selectedVal = form[node.field]
    continueEnabled = selectedVal !== null && selectedVal !== undefined && selectedVal !== ''
    // Long lists (e.g. 6 ethnic backgrounds) use two columns on wide screens
    // so the whole question and its Continue button fit one screen.
    const isLongList = node.options.length > 4
    body = (
      <div
        className={cn('pt-1', isLongList ? 'grid max-w-2xl gap-3 lg:grid-cols-2' : 'space-y-3 max-w-md')}
        role="radiogroup"
      >
        {node.options.map((opt) => {
          const isSelected = selectedVal === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChoice(node, opt.value)}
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
                {t(opt.labelKey, opt.labelFallback)}
              </span>
            </button>
          )
        })}
      </div>
    )
  } else if (node.kind === 'yesno') {
    const rawVal = form[node.field]
    const value = node.field === 'has_labs'
      ? (form.has_labs === 'yes' ? true : form.has_labs === 'no' ? false : null)
      : (typeof rawVal === 'boolean' ? rawVal : (rawVal === 'yes' ? true : rawVal === 'no' ? false : null))
    continueEnabled = value !== null && value !== undefined
    body = (
      <YesNoButtons
        value={value}
        theme={theme}
        onPick={(v) => onYesNo(node, v)}
        noLabel={t('assessment.interview.answerNo', 'No')}
        yesLabel={t('assessment.interview.answerYes', 'Yes')}
        t={t}
      />
    )
  } else if (node.kind === 'multi') {
    body = (
      <MultiGrid
        node={node}
        form={form}
        ctx={{ form, doneIds, skippedIds, fieldGroups }}
        t={t}
        factsMap={factsMap}
        language={language}
        onToggle={onToggleMulti}
        onNone={onMultiNone}
        onPreviewImage={setPreviewMedia}
      />
    )
  } else if (node.kind === 'text') {
    body = (
      <textarea
        className="w-full max-w-lg min-h-[110px] resize-y bg-white/15 border-2 border-white/30 text-white placeholder:text-white/40 focus:border-white rounded-2xl p-4 outline-none"
        value={form[node.field]}
        onChange={(e) => onField(node.field, e.target.value)}
        placeholder={t('assessment.extraPlaceholderText', 'e.g. tingling feet, dry mouth...')}
      />
    )
  }

  if (node.kind === 'labs') {
    const fg = String(form.fasting_glucose || '').trim()
    const hb = String(form.hba1c || '').trim()
    const og = String(form.ogtt_2h || '').trim()
    const isFgInvalid = fg !== '' && (Number.isNaN(Number(fg)) || Number(fg) < 40 || Number(fg) > 600)
    const isHbInvalid = hb !== '' && (Number.isNaN(Number(hb)) || Number(hb) < 3 || Number(hb) > 20)
    const isOgInvalid = og !== '' && (Number.isNaN(Number(og)) || Number(og) < 40 || Number(og) > 800)
    if (isFgInvalid || isHbInvalid || isOgInvalid) {
      continueEnabled = false
    }
  }

  const navActions = (
    <div className="mt-10 flex flex-wrap items-center gap-5">
      {onBack && canBack ? (
        <button
          type="button"
          className="rounded-full bg-white/10 px-8 py-3 ring-1 ring-inset ring-white/45 backdrop-blur-sm text-base sm:text-lg font-semibold text-white transition hover:bg-white/10 disabled:opacity-40 disabled:pointer-events-none cursor-pointer active:scale-[0.98]"
          onClick={onBack}
        >
          {t('assessment.interview.previousQuestion', 'Previous')}
        </button>
      ) : null}

      {node.skippable ? (
        <button
          type="button"
          className="rounded-full px-6 py-3 text-base sm:text-lg font-semibold text-white/70 hover:text-white transition cursor-pointer active:scale-[0.98]"
          onClick={onSkip}
        >
          {t('assessment.interview.skip', 'Skip')}
        </button>
      ) : null}

      {node.kind !== 'patient' && node.kind !== 'subject' && node.kind !== 'body' && node.kind !== 'waist' ? (
        <button
          type="button"
          className="rounded-full bg-white px-10 py-3 text-base sm:text-lg font-semibold transition hover:-translate-y-0.5 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer shadow-[0_16px_32px_-14px_rgba(0,0,0,0.55)] active:scale-[0.98] motion-reduce:hover:translate-y-0"
          style={{ color: theme?.buttonText || '#12488F' }}
          disabled={!continueEnabled || analyzing}
          onClick={onContinue}
        >
          {analyzing ? t('assessment.status.analyzing', 'Analyzing...') : (continueLabel || t('assessment.interview.nextQuestion', 'Next question'))}
        </button>
      ) : null}
    </div>
  )

  return (
    <div className="w-full flex-1 flex flex-col min-h-0 h-full overflow-visible">
      <QuestionCard
        isSplitLayout={isSplitLayout}
        node={node}
        questionNumber={questionNumber}
        title={title}
        helper={helper}
        medicalTerm={medicalTerm}
        // The lab form needs the full width more than a photo.
        symptomMedia={node.kind === 'labs' ? null : symptomMedia}
        onPreviewImage={setPreviewMedia}
        actions={navActions}
        t={t}
      >
        {node.kind === 'labs' ? (
          <LabsSection
            form={form} qcm={qcm} t={t}
            labOptions={labOptions} renderBadge={renderBadge}
            extraLabs={extraLabs} onAddExtraLab={onAddExtraLab} onRemoveExtraLab={onRemoveExtraLab}
            onField={onField} onPickSegment={onPickSegment} onSetCustom={onSetCustom}
          />
        ) : body}
      </QuestionCard>

      {/* Lightbox / Zoom Modal for Full-Screen Image Viewing */}
      {previewMedia ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-8 bg-black/90 backdrop-blur-md animate-in fade-in duration-200"
          onClick={() => setPreviewMedia(null)}
        >
          <div
            className="relative max-w-4xl w-full rounded-3xl bg-white dark:bg-slate-900 shadow-2xl border border-white/20 overflow-hidden max-h-[92vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/10] max-h-[68vh] w-full bg-slate-950 flex items-center justify-center overflow-hidden">
              <img
                src={previewMedia.image}
                alt={previewMedia.name}
                className="w-full h-full object-contain"
              />
              <button
                type="button"
                onClick={() => setPreviewMedia(null)}
                aria-label={t('common.close', 'Close')}
                className="absolute top-4 right-4 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 hover:bg-black/95 text-white backdrop-blur-md transition-all shadow-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <h4 className="text-xl font-bold text-slate-900 dark:text-slate-100">{previewMedia.name}</h4>
                {previewMedia.medicalTerm ? (
                  <span className="rounded-md bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-inset ring-blue-600/20 dark:bg-blue-950/60 dark:text-blue-300">
                    {previewMedia.medicalTerm}
                  </span>
                ) : null}
                {previewMedia.badge ? (
                  <span className="rounded-md bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20 dark:bg-amber-950/60 dark:text-amber-300">
                    {previewMedia.badge}
                  </span>
                ) : null}
              </div>
              {previewMedia.caption ? (
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {previewMedia.caption}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
