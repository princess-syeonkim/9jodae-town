import type { Record6 } from '../shared/contract'
import { getSignalItems } from '../rescue/signals'
import { validateTeacher } from '../rescue/validator'
import { summarize } from './evidence'

export type Observation = {
  id: string
  fact: string
  why: string
  /** 교사가 고르거나 고칠 수 있는 발문 후보. AI는 자동으로 보내지 않는다. */
  question: string
  /** 눌렀을 때 이동할 차시와 기록 위치 */
  goto: { lesson: number; field: string }
}

const WHY: Record<string, { why: string; goto: Observation['goto'] }> = {
  'criteria-missing': { why: '2차시 성공 기준이 비어 있으면 6차시 자기평가의 기준이 없어요.', goto: { lesson: 2, field: 'criteria' } },
  'unstable-repeat': { why: '같은 불안정 결과가 반복되면 원인을 자료에서 찾지 못했을 수 있어요.', goto: { lesson: 4, field: 'history' } },
  'multi-change': { why: '조건이 여럿 바뀌면 결과 차이의 이유를 하나로 말하기 어려워요.', goto: { lesson: 5, field: 'history' } },
  'no-evidence': { why: 'AI 질문에 대한 판단에 근거 위치나 이유가 없으면 판단을 다시 확인할 수 없어요.', goto: { lesson: 5, field: 'decisions' } },
  'sdg-unlinked': { why: '사회적 타당성을 말하려면 기록의 어느 장면과 이어지는지 필요해요.', goto: { lesson: 6, field: 'justification' } },
}

const hasData = (r: Record6) => summarize(r).count > 0 || (r.decisions ?? []).length > 0 || getSignalItems(r).length > 0

/**
 * 교사용 관찰: 기록이 있을 때만 사실 → 확인이 필요한 이유 → 발문 하나를 만든다.
 * rescue의 getSignalItems와 같은 신호는 한 번만 담고, 학생 능력은 추정하지 않는다.
 */
export function observe(rec: Record6): Observation[] {
  if (!hasData(rec)) return []
  const out: Observation[] = []
  const seen = new Set<string>()
  for (const s of getSignalItems(rec)) {
    if (seen.has(s.id)) continue
    seen.add(s.id)
    const w = WHY[s.id]
    out.push({ id: s.id, fact: s.fact, why: w?.why ?? '기록을 다시 확인할 필요가 있어요.', question: s.question, goto: w?.goto ?? { lesson: 4, field: 'history' } })
  }
  const ev = summarize(rec)
  if (ev.contrast && !seen.has('multi-change')) {
    const c = ev.contrast
    if (!c.comparable) {
      out.push({
        id: 'not-comparable', fact: c.sentence, goto: { lesson: 5, field: 'history' },
        why: '차량이나 모델이 다르면 처짐 크기를 그대로 견줄 수 없어요.',
        question: '두 실험에서 같게 둔 것과 다르게 한 것은 각각 무엇이야?',
      })
    } else if (c.changed.length === 1 && c.direction) {
      out.push({
        id: 'one-change', fact: `바뀐 것은 ${c.changed[0]} 하나예요. ${c.sentence}`, goto: { lesson: 5, field: 'history' },
        why: '조건이 하나만 달라 결과 차이를 그 조건과 연결해 볼 수 있어요.',
        question: '결과가 달라진 것을 바꾼 조건과 연결하려면 그림에서 무엇을 보여 줄래?',
      })
    }
  }
  const last = (rec.decisions ?? []).slice(-1)[0]
  if (last && last.choice === 'hold') {
    out.push({
      id: 'held', fact: `${last.lesson}차시에 AI 질문을 보류했어요. 이유: ${last.reason || '미기록'}`, goto: { lesson: last.lesson, field: 'decisions' },
      why: '보류는 위험 신호가 아니라 더 확인하려는 판단이에요. 무엇을 확인할지 정하면 재탐구로 이어져요.',
      question: '보류한 생각을 확인하려면 원자료에서 무엇을 다시 볼 거야?',
    })
  }
  return out
}

export function checkTeacherQuestion(text: string) {
  return validateTeacher(text)
}
