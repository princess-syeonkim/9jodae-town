import type { Decision, Lesson } from '../shared/contract.ts'

export type DecisionDraft = Partial<Decision> & { lesson: Lesson }

// 수용·보류·거부 모두 핵심 판단의 이유를 받는다. 거부라도 근거를 쓰면 경고하지 않는다.
export function finalizeDecision(d: DecisionDraft): { ok: true; decision: Decision } | { ok: false; missing: string[] } {
  const t = (s?: string) => (s ?? '').trim()
  const missing: string[] = []
  if (!d.choice) missing.push('choice')
  if (!t(d.evidence)) missing.push('evidence')
  if (!t(d.reason)) missing.push('reason')
  if (missing.length) return { ok: false, missing }
  return {
    ok: true,
    decision: {
      lesson: d.lesson,
      student: t(d.student),
      question: t(d.question),
      evidence: t(d.evidence),
      choice: d.choice!,
      reason: t(d.reason),
      change: t(d.change),
      source: d.source === 'live' ? 'live' : 'card',
    },
  }
}

// onDecision이 같은 질문에 대해 한 번만 호출되도록 보장한다.
export function onceDecision(emit: (d: Decision) => void) {
  let done = false
  return (d: Decision) => {
    if (done) return false
    done = true
    emit(d)
    return true
  }
}
