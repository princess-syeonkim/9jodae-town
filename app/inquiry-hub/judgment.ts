import type { Decision, Lesson, Record6 } from '../shared/contract'
import { finalizeDecision } from '../rescue/decision'
import { sanitize } from '../rescue/sanitize'
import { experimentsOf } from './evidence'

export type JudgmentInput = {
  lesson: Lesson
  student: string
  question: string
  source: 'live' | 'card'
  choice: Decision['choice'] | null
  evidence: string
  reason: string
  change?: string
  record: Record6
}

export type JudgmentResult =
  | { ok: true; decision: Decision; experimentId: string | null }
  | { ok: false; reason: 'missing' | 'duplicate'; missing?: string[] }

/** 판단·근거·현재 실험 ID를 하나의 기록으로 묶는다. 같은 질문·근거·이유는 두 번 저장하지 않는다. */
export function makeJudgment(i: JudgmentInput): JudgmentResult {
  const ex = experimentsOf(i.record)
  const experimentId = ex.length ? ex[ex.length - 1].id : null
  const ev = sanitize(i.evidence, 200)
  const evidence = experimentId && ev ? `${ev} (실험 ${experimentId})` : ev
  const f = finalizeDecision({
    lesson: i.lesson, student: sanitize(i.student, 200), question: i.question, evidence, choice: i.choice ?? undefined,
    reason: sanitize(i.reason, 200), change: sanitize(i.change ?? '', 200), source: i.source,
  })
  if (!f.ok) return { ok: false, reason: 'missing', missing: f.missing }
  const dup = (i.record.decisions ?? []).some((d) => d.lesson === f.decision.lesson && d.question === f.decision.question && d.evidence === f.decision.evidence && d.reason === f.decision.reason && d.choice === f.decision.choice)
  if (dup) return { ok: false, reason: 'duplicate' }
  return { ok: true, decision: f.decision, experimentId }
}
