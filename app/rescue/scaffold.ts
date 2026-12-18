import type { Decision, Lesson, Record6, Run } from '../shared/contract.ts'
import { VEHICLE_LABEL } from '../shared/config.ts'
import { RESIDENT_INFO, RESIDENTS } from './content.ts'
import { getSignalItems } from './signals.ts'

export type SupportLevel = 1 | 2 | 3

// 기존 HELP_CHOICES 세 문구를 학습 지원 단계로 쓴다.
// 1 비교 단서(비계 설정) · 2 짧은 질문(메타인지) · 3 스스로 판단(학습자 주도성)
export const LEVEL_INFO: Record<SupportLevel, { choice: string; label: string; purpose: string }> = {
  1: { choice: '같이 찾아줘', label: '비교 단서', purpose: '우리 기록에서 비교할 곳을 함께 짚어요.' },
  2: { choice: '힌트만 줘', label: '짧은 질문', purpose: '질문 하나만 받고 스스로 생각해요.' },
  3: { choice: '내가 해볼게', label: '스스로 판단', purpose: '내 판단과 근거를 먼저 쓰고 확인 질문을 받아요.' },
}

const grounded = (d: Decision) => d.evidence.trim().length > 0 && d.reason.trim().length > 0

/** 차시의 가장 최근 실험 시도. 4차시는 실패를 포함한 labTry, 5차시는 history의 마지막. */
export function latestRun(r: Record6, lesson: Lesson): Run | undefined {
  if (lesson === 4) return r.labTry ?? r.labRun
  if (lesson === 5) return r.history?.[r.history.length - 1] ?? r.last ?? r.first
  return undefined
}

/**
 * 규칙 기반 페이딩: 이 차시에서 근거를 갖춘 판단이 쌓일수록 지원을 줄이고,
 * 최근 실험이 계산 불가이거나 근거 없는 판단·반복 불안정 신호가 있으면 한 단계 다시 늘린다.
 * 추천일 뿐이며 학생이 다른 단계를 직접 고를 수 있다.
 */
export function supportLevel(r: Record6, lesson: Lesson): { level: SupportLevel; reason: string } {
  const done = r.decisions.filter((d) => d.lesson === lesson && grounded(d)).length
  const base: SupportLevel = done >= 2 ? 3 : done === 1 ? 2 : 1
  const run = latestRun(r, lesson)
  const failed = !!run && (run.outcome === 'unstable' || run.outcome === 'invalid')
  const stuck = getSignalItems(r).some((s) => s.id === 'no-evidence' || s.id === 'unstable-repeat')
  if (base > 1 && (failed || stuck)) {
    return {
      level: (base - 1) as SupportLevel,
      reason: failed ? '최근 실험이 계산되지 않았어요. 단서를 조금 더 줄게요.' : '근거가 비어 있는 판단이 있어요. 단서를 조금 더 줄게요.',
    }
  }
  if (base === 3) return { level: 3, reason: '근거를 갖춘 판단이 두 번 쌓였어요. 이번엔 스스로 먼저 판단해 봐요.' }
  if (base === 2) return { level: 2, reason: '근거를 갖춘 판단이 한 번 있어요. 이번엔 짧은 질문만 줄게요.' }
  return { level: 1, reason: '이 차시의 첫 질문이에요. 우리 기록에서 비교 단서부터 함께 봐요.' }
}

const where = (x: number) => (x <= 2 ? '왼쪽 끝 쪽' : x <= 5 ? '왼쪽' : x <= 7 ? '가운데' : x <= 9 ? '오른쪽' : '오른쪽 끝 쪽')

export function describeRun(label: string, run: Run): string {
  const head = `${label}: ${VEHICLE_LABEL[run.vehicle]}`
  if (run.peak === null || run.location === null) {
    return `${head} · 계산 불가(${run.outcome === 'unstable' ? '연결이 흔들리는 구조' : '도면 확인 필요'}) · 재료 ${run.material.toFixed(1)}m`
  }
  return `${head} · 가장 많이 처진 곳 ${where(run.location)}(x=${run.location}) · 상대 처짐 ${run.peak.toFixed(2)} · 재료 ${run.material.toFixed(1)}m`
}

/** 1단계 비교 단서: 학생 모둠 기록에서 다시 볼 사실만 모은다. 새 정보나 정답은 넣지 않는다. */
export function cueLines(r: Record6, lesson: Lesson): string[] {
  const out: string[] = []
  if (lesson === 2 || lesson === 6) {
    const counts = RESIDENTS.map((id) => [id, r.interviews.filter((v) => v.resident === id).length] as const).filter(([, n]) => n > 0)
    out.push(counts.length ? `인터뷰: ${counts.map(([id, n]) => `${RESIDENT_INFO[id].name} ${n}회`).join(' · ')}` : '아직 주민 인터뷰 기록이 없어요.')
    if (r.problem.trim()) out.push(`우리 문제: ${r.problem.trim()}`)
  }
  if (lesson === 3) {
    out.push(`그려 둔 대안 ${r.ideas.length}개${r.ideas.length ? ' · 맨 앞이 고른 대안' : ''}`)
    if (r.prediction.trim()) out.push(`우리 예상: ${r.prediction.trim()}`)
  }
  if (lesson === 4) {
    const t = r.labTry
    if (t) out.push(describeRun('최근 시도', t))
    if (r.labRun && r.labRun.id !== t?.id) out.push(describeRun('정상 계산된 공통 실험', r.labRun))
    if (!t && !r.labRun) out.push('아직 실험 기록이 없어요. 먼저 공통 실험을 돌려 봐요.')
  }
  if (lesson === 5 || lesson === 6) {
    const latest = latestRun(r, 5)
    if (r.first) out.push(describeRun('5차시 최초 실험', r.first))
    if (latest && latest.id !== r.first?.id) out.push(describeRun('5차시 최근 실험', latest))
    if (lesson === 5 && !r.first) out.push('아직 최초 실험이 없어요. 예측을 쓰고 주행해 봐요.')
    else if (lesson === 5 && (!latest || latest.id === r.first?.id)) out.push('같은 차량으로 다시 실험하면 두 결과를 나란히 볼 수 있어요.')
  }
  if (lesson >= 2) out.push(r.criteria.length ? `성공 기준: ${r.criteria.join(' / ')}` : '성공 기준이 아직 비어 있어요.')
  return out
}
