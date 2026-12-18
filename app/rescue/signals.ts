import type { Design, Record6, Run } from '../shared/contract.ts'

export type SignalItem = { id: string; fact: string; question: string }

const has = (s?: string | null) => typeof s === 'string' && s.trim().length > 0
const ids = (d?: Design) => (d?.nodes ? d.nodes.map((n) => n.id).sort().join(',') : '')
const edges = (d?: Design) =>
  d?.edges ? d.edges.map((e) => [e.a, e.b].sort().join('-')).sort().join(',') : ''

function changedFactors(a: Run, b: Run): string[] {
  const out: string[] = []
  if (a.vehicle !== b.vehicle) out.push('차량')
  if (a.model !== b.model) out.push('모델')
  if ((a.design?.color ?? '') !== (b.design?.color ?? '')) out.push('색')
  if ([...(a.design?.ties ?? [])].sort().join() !== [...(b.design?.ties ?? [])].sort().join()) out.push('연결 선택')
  if (ids(a.design) !== ids(b.design) || edges(a.design) !== edges(b.design)) out.push('구조')
  return out
}

// 실제 기록이 있을 때만 신호를 만든다. 기록이 없거나 차시 전이면 판단 보류(빈 배열).
export function getSignalItems(r: Record6): SignalItem[] {
  const out: SignalItem[] = []
  const completed = r.completed ?? []

  if (completed.includes(2) && (r.criteria ?? []).filter(has).length === 0) {
    out.push({
      id: 'criteria-missing',
      fact: '2차시를 마쳤지만 적힌 성공 기준이 아직 없어요.',
      question: '이 다리가 잘 만들어졌다고 말하려면 무엇을 보면 될까?',
    })
  }

  const history = r.history ?? []
  const unstable = history.filter((h) => h.outcome === 'unstable').length
  if (unstable >= 2) {
    out.push({
      id: 'unstable-repeat',
      fact: `불안정으로 기록된 실험이 ${unstable}번 있어요.`,
      question: '불안정했던 실험들에서 같았던 부분은 어디였을까?',
    })
  }

  for (let i = 1; i < history.length; i++) {
    const f = changedFactors(history[i - 1], history[i])
    if (f.length >= 2) {
      out.push({
        id: 'multi-change',
        fact: `${i}번째와 ${i + 1}번째 실험 사이에 ${f.join('·')}이(가) 함께 달라졌어요.`,
        question: '결과가 달라진 이유를 보려면 무엇 하나만 바꿔 보면 좋을까?',
      })
      break
    }
  }

  const ungrounded = (r.decisions ?? []).filter((d) => !has(d.evidence) || !has(d.reason)).length
  if (ungrounded > 0) {
    out.push({
      id: 'no-evidence',
      fact: `AI 질문에 대한 판단 ${ungrounded}건에 근거 위치나 이유가 비어 있어요.`,
      question: '그렇게 판단한 근거는 자료의 어디에서 볼 수 있을까?',
    })
  }

  if (has(r.sdg) && !has(r.justification)) {
    out.push({
      id: 'sdg-unlinked',
      fact: 'SDG는 적었지만 이를 뒷받침하는 판단 근거가 비어 있어요.',
      question: 'SDG 11의 어떤 부분이 우리 기록의 어떤 장면과 이어질까?',
    })
  }
  return out
}

export function getSignals(r: Record6): string[] {
  return getSignalItems(r).map((s) => `관찰: ${s.fact} / 질문: ${s.question}`)
}
