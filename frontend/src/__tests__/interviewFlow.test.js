import { describe, expect, it } from 'vitest'
import {
  INTERVIEW_NODES,
  adaptSubjectGrammar,
  applicableNodes,
  buildFactsFromAnswers,
  firstOpenNode,
  hasEmergencySigns,
  interviewProgress,
} from '@/components/assessment/interview-flow'

const ids = (ctx) => applicableNodes(INTERVIEW_NODES, ctx).map((n) => n.id)

describe('health check question flow', () => {
  it('only asks about pregnancy when the person is female', () => {
    expect(ids({ form: { sex: 'male', age: 30 }, needsPatient: false })).not.toContain('currently_pregnant')
    expect(ids({ form: { sex: 'female', age: 30 }, needsPatient: false })).toContain('currently_pregnant')
  })

  it('asks clinicians to pick a patient, and patients who it is for', () => {
    expect(ids({ form: {}, needsPatient: true })).toContain('patient')
    expect(ids({ form: {}, needsPatient: false })).not.toContain('patient')
  })

  it('moves on to the next unanswered question and counts progress', () => {
    const ctx = { form: { sex: 'male', age: 40 }, needsPatient: false }
    const first = firstOpenNode(INTERVIEW_NODES, ctx, [], [])
    expect(first).toBeTruthy()
    expect(firstOpenNode(INTERVIEW_NODES, ctx, [first], [])).not.toBe(first)
    expect(interviewProgress(INTERVIEW_NODES, ctx, [], [])).toBeLessThan(interviewProgress(INTERVIEW_NODES, ctx, [first], []))
  })

  it('flags emergency signs: vomiting with belly pain, or a crisis answer', () => {
    expect(hasEmergencySigns({ vomiting: true, abdominal_pain: true })).toBe(true)
    expect(hasEmergencySigns({ crisis: true })).toBe(true)
    expect(hasEmergencySigns({ vomiting: true })).toBe(false)
    expect(hasEmergencySigns({})).toBe(false)
  })

  it('turns answers into facts without dropping any', () => {
    expect(buildFactsFromAnswers({ thirst: 'yes', smoking: 'no', age: 52, note: '', missing: null })).toEqual({
      thirst: true,
      smoking: false,
      age: 52,
    })
  })
})

describe('questions about someone else', () => {
  it('uses the right possessive, not "Did her" for a man', () => {
    const q = 'Did your symptoms appear rapidly over days to weeks?'
    expect(adaptSubjectGrammar(q, true, 'male')).toBe('Did his symptoms appear rapidly over days to weeks?')
    expect(adaptSubjectGrammar(q, true, 'female')).toBe('Did her symptoms appear rapidly over days to weeks?')
    expect(adaptSubjectGrammar(q, true, null)).toBe('Did their symptoms appear rapidly over days to weeks?')
  })

  it('keeps a mid-sentence verb lower-case', () => {
    expect(adaptSubjectGrammar('Which sensations do you experience during those spells?', true, 'male'))
      .toBe('Which sensations does he experience during those spells?')
  })

  it('leaves questions for yourself unchanged', () => {
    expect(adaptSubjectGrammar('Did you lose weight?', false, 'male')).toBe('Did you lose weight?')
  })
})
