import type { Record6, Run } from '../shared/contract'
import { MATERIAL_LIMIT_M } from '../shared/config'
import { VEHICLE_NAME, type L4Step, type L5Step } from './flow'
import { fmtM } from './format'
import { diffDesign, readPlan4, readPlan5, readReason, STATE_INFO, stateOf, targetOf, type Edit } from './model'

/** 화면 아래 안내 줄에 쓰는 글과 수준. React 없이 테스트한다. */
export type Message = { text: string; level: Edit['level'] }

/** 다시 들어오면 기록으로 짐작한 단계에서 이어 한다(교사 신호가 다른 묶음이면 신호가 우선). */
export function resumeL4(r: Pick<Record6, 'plan' | 'interpretation' | 'labRun' | 'lab'>): L4Step {
  const plan = readPlan4(r.plan)
  if (plan.where.trim() || plan.effect.trim()) return 'plan'
  if (r.interpretation.trim()) return 'interpret'
  if (r.labRun) return 'test'
  if (r.lab) return 'design'
  return 'intro'
}

/** 5차시 재진입: 가장 많이 나아간 기록의 단계에서 이어 한다. 처음 들어오면(작업본·주행 기록 없음) 복원·목표부터. */
export function resumeL5(r: Pick<Record6, 'draft' | 'history' | 'last' | 'drivePrediction' | 'driveInterpretation' | 'notes' | 'justification'>): L5Step {
  const history = r.history ?? []
  if (!r.draft && !history.length) return 'prep'
  if (readReason(r).trim()) return 'compare'
  const plan = readPlan5(r)
  if (r.last || plan.where.trim() || plan.effect.trim()) return 'improve'
  if ((r.driveInterpretation ?? '').trim()) return 'interpret'
  if (history.length || (r.drivePrediction ?? '').trim()) return 'drive'
  return 'draw'
}

/** 실험 결과 안내. 계산할 수 없거나 재료를 넘겨도 제출할 수 있다고 함께 알린다. */
export function runMessage(run: Run): Message {
  switch (stateOf(run)) {
    case 'normal': return { text: `계산 완료 · 실험 ${run.id}. 주행을 보고 해석하러 가요.`, level: 'ok' }
    case 'unstable': return { text: '모형 한계 초과 · 이 구조는 계산할 수 없어요. 빨간 부재 근처에 삼각형을 더해 보세요. 이대로 제출해도 돼요.', level: 'warn' }
    case 'limit': return { text: `재료 한도 초과 · ${fmtM(run.material - MATERIAL_LIMIT_M)} 줄이면 비교할 수 있어요. 이대로 제출해도 돼요.`, level: 'warn' }
    case 'input': return { text: '입력 오류 · 떠 있는 점이나 끊긴 부재가 있어 계산할 수 없어요. 설계 확인을 봐 주세요.', level: 'warn' }
    default: return { text: '실험 결과를 확인해요.', level: 'info' }
  }
}

/**
 * 5차시 주행 결과 안내. before는 기록하기 전의 기록, saved는 recordDrive가 만든 패치.
 * 목표 차량이 아닌 주행은 탐색으로 알리고, 최초 정상 계산·재실험은 어디에 저장했는지 실험 ID와 함께 알린다.
 */
export function driveMessage(run: Run, before: Pick<Record6, 'first' | 'vehicle'>, saved: Partial<Pick<Record6, 'first' | 'last'>>): Message {
  const target = targetOf(before)
  const name = VEHICLE_NAME[run.vehicle]
  const state = STATE_INFO[stateOf(run)].label
  if (target === null) return { text: `${name} 주행 · ${state}(실험 ${run.id}). 목표 차량이 정해지지 않아 전후 비교에는 넣지 않아요.`, level: 'info' }
  if (run.vehicle !== target) {
    return { text: `${name} 탐색 · ${state}(실험 ${run.id}). 목표 차량(${VEHICLE_NAME[target]})이 아니라서 전후 비교에는 넣지 않아요.`, level: 'info' }
  }
  if (saved.first) return { text: `최초 정상 계산으로 저장했어요(실험 ${run.id}). 바뀌지 않는 비교의 시작점이에요. 해석하러 가요.`, level: 'ok' }
  if (saved.last) {
    const first = before.first
    if (first && diffDesign(first.design, run.design).count === 0) {
      return { text: `재실험(${run.id})의 구조가 최초 정상 계산(${first.id})과 같아요. 색만 바꾼 것은 개선으로 세지 않아요. 부재나 가로 연결을 바꿔 보세요.`, level: 'warn' }
    }
    return { text: `재실험 결과로 저장했어요(실험 ${run.id}). 최초 정상 계산${first ? `(${first.id})` : ''}은 그대로 두고 비교해요.`, level: 'ok' }
  }
  return runMessage(run)
}
