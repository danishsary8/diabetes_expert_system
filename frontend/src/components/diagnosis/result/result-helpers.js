// Pure helpers for the assessment result page: confidence, lab status,
// risk category, headline and gauge scale. No React, easy to test.
import { getApiErrorMessage } from '@/api/client'
import { bilingualField } from '@/lib/i18n'
import { cleanRuleName } from '@/lib/utils'

export { cleanRuleName }

export function toCertaintyPercent(certainty) {
  const numeric = Number(certainty)
  if (Number.isNaN(numeric)) return 0
  const raw = numeric <= 1 ? numeric * 100 : numeric
  return Math.max(0, Math.min(100, Math.round(raw)))
}

export function toReadableLabel(value) {
  const text = String(value || '').trim()
  if (!text) return 'N/A'
  return text
    .replaceAll('_', ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

export function normalizeSnapshot(payload) {
  if (!payload || typeof payload !== 'object') return null
  if (!payload.result || typeof payload.result !== 'object') return null
  return {
    result: payload.result,
    context: payload.context && typeof payload.context === 'object' ? payload.context : {},
    savedAt: payload.savedAt || null,
  }
}

export function getDownloadFilename(headerValue, fallbackName) {
  if (!headerValue) return fallbackName

  const utf8Match = headerValue.match(/filename\\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1])
  }

  const basicMatch = headerValue.match(/filename=\"?([^\";]+)\"?/i)
  if (basicMatch?.[1]) {
    return basicMatch[1]
  }

  return fallbackName
}

export async function getDownloadErrorMessage(error, fallbackMessage) {
  const blobData = error?.response?.data
  if (blobData instanceof Blob) {
    try {
      const text = await blobData.text()
      const parsed = JSON.parse(text)
      const serverMessage = parsed?.error?.message
      if (serverMessage) return serverMessage
    } catch {
      return fallbackMessage
    }
  }

  return getApiErrorMessage(error, fallbackMessage)
}

export function getConfidenceMeta(result, percent, t, tExact) {
  const getKey = (pct) => pct >= 85 ? 'veryHigh' : pct >= 70 ? 'high' : pct >= 45 ? 'moderate' : 'low'
  const key = getKey(percent)

  const fallbackTitle = percent >= 85 ? 'Very high confidence' : percent >= 70 ? 'High confidence' : percent >= 45 ? 'Moderate confidence' : 'Low confidence'
  const fallbackDesc = percent >= 85
    ? 'Multiple strong indicators align — lab values and symptoms both point toward diabetes.'
    : percent >= 70
      ? 'Most evidence points in the same direction. A clinical follow-up can confirm.'
      : percent >= 45
        ? 'Some warning signs are present. Additional lab work would sharpen this assessment.'
        : 'Limited evidence available — the data does not strongly point toward diabetes at this time.'

  const fallback = {
    title: t ? t(`diagnosisResult.confidenceMeta.${key}.title`, fallbackTitle) : fallbackTitle,
    description: t ? t(`diagnosisResult.confidenceMeta.${key}.description`, fallbackDesc) : fallbackDesc,
  }

  if (!result?.confidence_level || typeof result.confidence_level !== 'object') return fallback
  return {
    title: result.confidence_level.title
      ? (tExact ? tExact(bilingualField(result.confidence_level.title, result.confidence_level.title_km)) : result.confidence_level.title)
      : fallback.title,
    description: result.confidence_level.description
      ? (tExact ? tExact(bilingualField(result.confidence_level.description, result.confidence_level.description_km)) : result.confidence_level.description)
      : fallback.description,
  }
}

export function getLabStatus(labKey, rawValue) {
  const numeric = Number(rawValue)
  if (Number.isNaN(numeric)) return { label: 'Unknown', tone: 'neutral' }

  if (labKey === 'hba1c') {
    if (numeric >= 6.5) return { label: 'High', tone: 'danger' }
    if (numeric >= 5.7) return { label: 'Elevated', tone: 'warning' }
    return { label: 'Normal', tone: 'success' }
  }

  if (numeric >= 126) return { label: 'High', tone: 'danger' }
  if (numeric >= 100) return { label: 'Elevated', tone: 'warning' }
  return { label: 'Normal', tone: 'success' }
}

export function formatLabValue(labKey, rawValue) {
  const numeric = Number(rawValue)
  if (Number.isNaN(numeric)) return 'N/A'
  if (labKey === 'hba1c') return `${numeric.toFixed(1)}%`
  return `${numeric.toFixed(1)} mg/dL`
}

export function getTypeLabelKey(type) {
  if (type === 'Type 1') return 'type1'
  if (type === 'Type 2') return 'type2'
  if (type === 'Gestational') return 'gestational'
  if (type === 'Mixed features') return 'mixed'
  return 'undetermined'
}

/** "Normal" / "no diabetes" results — but never "abnormal" or "not normal"
    (clinicians can type their own diagnosis). */
export function isReassuring(text) {
  const d = String(text || '').toLowerCase()
  if (/\babnormal|\bnot normal/.test(d)) return false
  return /\bnormal\b/.test(d) || d.includes('no diabetes')
}

export function getRiskCategory(diagnosis, percent) {
  const d = String(diagnosis || '').toLowerCase()
  if (
    d.includes('no strong') ||
    d.includes('healthy') ||
    isReassuring(d) ||
    d.includes('low risk') ||
    d.includes('insufficient') ||
    d.includes('negative') ||
    d.includes('no diabetes') ||
    d.includes('routine')
  ) {
    return 'normal'
  }
  if (d.includes('prediabetes') || d.includes('early')) {
    return 'prediabetes'
  }
  if (d.includes('elevated') && d.includes('risk')) {
    return 'prediabetes'
  }
  if (d.includes('urgent') || d.includes('emergency')) {
    return 'urgent'
  }
  if (d.includes('type 1') || d.includes('type 2') || d.includes('likely') || d.includes('gestational') || d.includes('confirmed') || d.includes('pregnancy') || d.includes('mellitus')) {
    return 'diabetes'
  }
  // Follow-up findings that aren't diabetes itself.
  if (d.includes('neuropathy') || d.includes('nerve') || d.includes('metabolic')) {
    return 'prediabetes'
  }
  const p = Number(percent) || 0
  if (p >= 80) return 'urgent'
  if (p >= 50) return 'prediabetes'
  return 'normal'
}

export function getGaugeColor(score, diagnosis) {
  const category = getRiskCategory(diagnosis, score)
  if (category === 'normal') {
    return { light: 'stroke-emerald-600', dark: 'stroke-emerald-400' }
  }
  if (category === 'prediabetes') {
    return { light: 'stroke-amber-600', dark: 'stroke-amber-400' }
  }
  if (category === 'urgent') {
    return { light: 'stroke-red-600', dark: 'stroke-red-400' }
  }
  return { light: 'stroke-rose-600', dark: 'stroke-rose-400' }
}

export function formatCertaintyContribution(rule) {
  return Number(rule?.effective_certainty ?? rule?.certainty_factor ?? 0).toFixed(2)
}

export function getPrimaryHeadline(result, percent, t, tExact) {
  const diagnosis = String(result?.diagnosis || '').toLowerCase()
  const typeLabel = result?.suspected_type?.type || ''

  const translateKey = (k, fb) => t ? t(`diagnosisResult.headlines.${k}`, fb) : fb

  // Reassuring results first: "normal" must never fall through to the
  // certainty-based wording below (85% sure it's normal is not an 85% signal).
  if (isReassuring(diagnosis)) return translateKey('lowRisk', 'Low Risk of Diabetes')
  if (diagnosis.includes('emergency') || diagnosis.includes('urgent')) return translateKey('urgent', 'Urgent Diabetes Evaluation — Seek Care Now')
  if (diagnosis.includes('confirmed')) return translateKey('diabetesConfirmed', 'Diabetes Confirmed by Lab Results')
  if (diagnosis.includes('highly likely') || (diagnosis.includes('likely') && percent >= 80)) return translateKey('diabetesLikely', 'Diabetes Likely')
  if (diagnosis.includes('likely diabetes') || diagnosis.includes('likely')) return translateKey('diabetesLikely', 'Diabetes Likely')
  if (diagnosis.includes('suspected') && diagnosis.includes('classic')) return translateKey('classicSymptoms', 'Classic Diabetes Symptoms')
  if (diagnosis.includes('prediabetes')) return translateKey('prediabetes', 'Prediabetes Risk Pattern')
  if (diagnosis.includes('possible early') || diagnosis.includes('possible signs')) return translateKey('earlySigns', 'Possible Early Signs of Diabetes')
  if (diagnosis.includes('pregnancy') || diagnosis.includes('gestational')) return translateKey('gestational', 'Gestational Diabetes Screening')
  if (diagnosis.includes('elevated') && diagnosis.includes('risk')) return translateKey('elevatedRisk', 'Elevated Diabetes Risk')
  if (diagnosis.includes('no strong') || diagnosis.includes('insufficient')) return translateKey('noStrongIndication', 'No Strong Diabetes Indication')

  if (typeLabel === 'Type 1') return translateKey('type1Detected', 'Type 1 Diabetes Pattern Detected')
  if (typeLabel === 'Gestational') return translateKey('gestational', 'Gestational Diabetes Screening')

  // Any other result (nerve signs, metabolic syndrome, routine screening…)
  // already has a clear name: show it. `percent` is how sure the engine is of
  // that result, not how likely diabetes is, so it can't pick the wording.
  if (result?.diagnosis) return tExact ? tExact(result.diagnosis) : result.diagnosis

  if (percent >= 70) return translateKey('highSignal', 'High Diabetes Signal')
  if (percent >= 45) return translateKey('moderateSignal', 'Moderate Diabetes Signal Detected')
  if (percent <= 20) return translateKey('lowRisk', 'Low Risk of Diabetes')
  return translateKey('complete', 'Diabetes Assessment Complete')
}

export function getScalePercent(labKey, rawValue) {
  const value = Number(rawValue)
  if (Number.isNaN(value)) return null

  if (labKey === 'hba1c') {
    if (value < 5.7) {
      const min = 4
      const max = 5.7
      const zone = Math.max(0, Math.min(1, (value - min) / (max - min)))
      return zone * 33.3333
    }

    if (value <= 6.4) {
      const min = 5.7
      const max = 6.4
      const zone = Math.max(0, Math.min(1, (value - min) / (max - min)))
      return 33.3333 + zone * 33.3333
    }

    const min = 6.5
    const max = 10
    const zone = Math.max(0, Math.min(1, (value - min) / (max - min)))
    return 66.6666 + zone * 33.3334
  }

  if (value < 100) {
    const min = 70
    const max = 100
    const zone = Math.max(0, Math.min(1, (value - min) / (max - min)))
    return zone * 33.3333
  }

  if (value <= 125) {
    const min = 100
    const max = 125
    const zone = Math.max(0, Math.min(1, (value - min) / (max - min)))
    return 33.3333 + zone * 33.3333
  }

  const min = 126
  const max = 220
  const zone = Math.max(0, Math.min(1, (value - min) / (max - min)))
  return 66.6666 + zone * 33.3334
}
