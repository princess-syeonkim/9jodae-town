import type { Design, Record6, Run, Vehicle } from '../shared/contract'
import { comparable, designHash, run as engineRun } from '../shared/engine'
import { VEHICLE_LABEL } from '../shared/config'

/** 학생 기록에 붙은 실험 한 건. 값은 모두 공통 엔진(app/shared/engine.ts)이 계산한 것이다. */
export type Experiment = {
  id: string
  stage: 'lab' | 'first' | 'retest' | 'trial'
  lessonLabel: string
  run: Run
  vehicleLabel: string
  /** 처짐이 가장 큰 위치를 말로 옮긴 값 */
  where: '왼쪽' | '가운데' | '오른쪽' | null
  /** 저장된 값이 현재 공통 엔진으로 다시 계산한 값과 같은지 */
  engineMatches: boolean
}

export const whereWord = (x: number | null): Experiment['where'] => {
  if (x === null || !Number.isFinite(x)) return null
  if (x <= 4) return '왼쪽'
  if (x >= 8) return '오른쪽'
  return '가운데'
}

const same = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-9)

function verify(r: Run): boolean {
  try {
    const again = engineRun(r.design, r.vehicle)
    return again.id === r.id && same(again.peak, r.peak) && same(again.location, r.location)
  } catch {
    return false
  }
}

/** 4차시 실험(labRun)과 5차시 실험(first·history·last)을 중복 없이 시간 순서로 모은다. */
export function experimentsOf(rec: Record6): Experiment[] {
  const out: Experiment[] = []
  const seen = new Set<string>()
  const push = (r: Run | undefined, stage: Experiment['stage'], lessonLabel: string) => {
    if (!r || seen.has(r.id)) return
    seen.add(r.id)
    out.push({
      id: r.id, stage, lessonLabel, run: r, vehicleLabel: VEHICLE_LABEL[r.vehicle],
      where: whereWord(r.location), engineMatches: verify(r),
    })
  }
  push(rec.labRun, 'lab', '4차시')
  push(rec.first, 'first', '5차시 최초')
  for (const h of rec.history ?? []) {
    const isLast = rec.last?.id === h.id
    push(h, isLast ? 'retest' : 'trial', isLast ? '5차시 재실험' : '5차시 시도')
  }
  push(rec.last, 'retest', '5차시 재실험')
  return out
}

const structureKey = (d: Design) => designHash(d, 'bus')

export type Contrast = {
  comparable: boolean
  changed: string[]
  /** 처짐 크기가 어느 쪽으로 달라졌는지. 비교할 수 없으면 null */
  direction: 'larger' | 'smaller' | 'same' | null
  sentence: string
}

/** 두 실험의 달라진 조건과 비교 가능 여부. 비교할 수 없으면 크기 방향을 말하지 않는다. */
export function contrast(a: Run, b: Run): Contrast {
  const changed: string[] = []
  if (a.vehicle !== b.vehicle) changed.push('차량')
  if (structureKey(a.design) !== structureKey(b.design)) changed.push('구조')
  const ok = comparable(a, b)
  if (!ok || a.peak === null || b.peak === null) {
    return { comparable: false, changed, direction: null, sentence: '두 실험은 조건이 달라 처짐 크기를 바로 견주지 않아요.' }
  }
  const direction = same(a.peak, b.peak) ? 'same' : b.peak > a.peak ? 'larger' : 'smaller'
  const dirText = { larger: '처짐이 더 크게', smaller: '처짐이 더 작게', same: '처짐이 거의 같게' }[direction]
  return { comparable: true, changed, direction, sentence: `같은 차량으로 견주면 ${dirText} 나왔어요.` }
}

export type EvidenceSummary = {
  count: number
  facts: string[]
  /** 학생이 원자료를 다시 볼 때 쓰는 확인 단서(수치 없음) */
  cue: string | null
  current: Experiment | null
  previous: Experiment | null
  contrast: Contrast | null
}

/** 학생 화면의 근거 요약. 실험이 하나뿐이면 비교를 만들지 않는다. */
export function summarize(rec: Record6): EvidenceSummary {
  const ex = experimentsOf(rec)
  const current = ex.length ? ex[ex.length - 1] : null
  const previous = ex.length > 1 ? ex[ex.length - 2] : null
  const facts: string[] = []
  for (const e of ex) {
    const base = `${e.lessonLabel} ${e.vehicleLabel}`
    if (e.run.outcome === 'unstable') facts.push(`${base}: 구조가 불안정해서 처짐을 구하지 못했어요.`)
    else if (e.run.outcome === 'invalid') facts.push(`${base}: 설계 오류로 계산되지 않았어요.`)
    else facts.push(`${base}: 처짐이 가장 큰 곳은 ${e.where ?? '확인 안 됨'}이에요.${e.run.outcome === 'limit' ? ' 재료 한도를 넘었어요.' : ''}`)
  }
  const c = current && previous ? contrast(previous.run, current.run) : null
  if (c) facts.push(c.changed.length ? `바뀐 조건: ${c.changed.join('·')}. ${c.sentence}` : c.sentence)
  let cue: string | null = null
  // 위치를 알려 주지 않고, 학생이 직접 찾을 범위만 좁혀 준다.
  if (current && current.where) cue = '단서: 결과 그림에서 왼쪽, 가운데, 오른쪽 중 가장 많이 휘어 보이는 곳을 먼저 찾아봐.'
  else if (current) cue = '단서: 결과 그림에서 계산이 안 된 이유가 보이는 부분을 먼저 찾아봐.'
  return { count: ex.length, facts, cue, current, previous, contrast: c }
}

const OUTCOME_TEXT: Record<Run['outcome'], string> = {
  compare: '비교할 수 있는 결과', pass: '기준 안에서 통과', limit: '재료 한도를 넘음', unstable: '구조가 불안정해 처짐을 구하지 못함', invalid: '설계 오류로 계산하지 못함',
}

/** 포트폴리오용 실험 요약. 값은 모두 공통 엔진 출력에서 읽고, 숫자는 교사용에만 붙인다. */
export function describeExperiment(e: Experiment, withNumbers: boolean): string {
  const place = e.where ? `처짐이 가장 큰 곳: ${e.where}` : '처짐 위치 없음'
  const num = withNumbers && e.run.peak !== null ? ` · 최대 처짐 ${e.run.peak.toFixed(1)}(엔진 값)` : ''
  return `${e.vehicleLabel} · ${OUTCOME_TEXT[e.run.outcome]} · ${place}${num} · 실험 ${e.id}`
}

export const vehicleName = (v: Vehicle) => VEHICLE_LABEL[v]
