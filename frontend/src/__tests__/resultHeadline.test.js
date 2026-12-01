import { describe, expect, it } from 'vitest'
import { getPrimaryHeadline, getRiskCategory } from '@/components/diagnosis/result/result-helpers'

// Every diagnosis the rule engine can produce (backend inference_engine.py).
// `percent` is how sure the engine is of that diagnosis, so a confident
// "normal" result (85%) must still read as reassuring.
const CASES = [
  ['Diabetes Mellitus (Confirmed)', 98, 'Diabetes Confirmed by Lab Results', 'diabetes'],
  ['Likely Diabetes Mellitus', 82, 'Diabetes Likely', 'diabetes'],
  ['Possible Signs of Diabetes', 60, 'Possible Early Signs of Diabetes', 'prediabetes'],
  ['Prediabetes (Impaired Glucose Regulation)', 94, 'Prediabetes Risk Pattern', 'prediabetes'],
  ['Prediabetes — Act Early to Prevent Type 2', 90, 'Prediabetes Risk Pattern', 'prediabetes'],
  ['Suspected Diabetes (Classic Symptoms)', 75, 'Classic Diabetes Symptoms', null],
  ['Possible Early Signs of Diabetes', 60, 'Possible Early Signs of Diabetes', 'prediabetes'],
  ['Possible Nerve Signs (Diabetic Neuropathy)', 85, 'Possible Nerve Signs (Diabetic Neuropathy)', 'prediabetes'],
  ['Metabolic Syndrome Pattern — Heart Check Advised', 85, 'Metabolic Syndrome Pattern — Heart Check Advised', 'prediabetes'],
  ['Elevated Type 2 Diabetes Risk — Preventive Action Recommended', 70, 'Elevated Diabetes Risk', 'prediabetes'],
  ['Routine Diabetes Screening Recommended', 63, 'Routine Diabetes Screening Recommended', 'normal'],
  ['Pattern Consistent with Type 1 Diabetes — Urgent Specialist Referral', 90, 'Urgent Diabetes Evaluation — Seek Care Now', 'urgent'],
  ['Pattern Consistent with Type 2 Diabetes', 88, 'Pattern Consistent with Type 2 Diabetes', 'diabetes'],
  ['Possible Diabetes in Pregnancy (Gestational Pattern)', 90, 'Gestational Diabetes Screening', 'diabetes'],
  ['Normal Glucose Regulation — No Diabetes Indication', 85, 'Low Risk of Diabetes', 'normal'],
]

describe('result headline and risk colour', () => {
  it.each(CASES)('%s', (diagnosis, percent, headline, risk) => {
    expect(getPrimaryHeadline({ diagnosis }, percent)).toBe(headline)
    if (risk) expect(getRiskCategory(diagnosis, percent)).toBe(risk)
  })

  it('never calls a normal result a diabetes signal, however confident', () => {
    for (const percent of [55, 85, 99]) {
      expect(getPrimaryHeadline({ diagnosis: 'Normal Glucose Regulation — No Diabetes Indication' }, percent)).toBe('Low Risk of Diabetes')
    }
  })
})

describe('free-text diagnoses typed by clinicians', () => {
  it('does not read "abnormal" as a normal result', () => {
    expect(getPrimaryHeadline({ diagnosis: 'Abnormal glucose tolerance' }, 80)).toBe('Abnormal glucose tolerance')
    expect(getRiskCategory('Abnormal glucose tolerance', 80)).not.toBe('normal')
    expect(getRiskCategory('Fasting glucose not normal', 60)).not.toBe('normal')
  })
})
