import type { Design, Lesson, Record6, Vehicle } from '../shared/contract'
import { emptyRecord } from '../shared/defaults'
import { run } from '../shared/engine'
import { warren } from '../shared/fixtures'
import { ClassState, Entry, LocalStore, keyOf, newClassState, newEntry } from '../shared/store'

export const DEMO_CLASS = 'DEMO'
export const VIRTUAL_NOTE = '가상 8모둠 예시예요 · 실제 학급 데이터가 아니에요'
export const PRESENTATION_GROUP = 8

function improved(): Design {
  const d = warren()
  d.edges.push({ a: 'n3_3', b: 'd6' })
  d.color = '#ce6251'
  return d
}

/** 최신 계산(run)으로 가상 모둠 기록을 만든다. 저장된 숫자를 쓰지 않는다. */
export function demoRecord(group: number): Record6 {
  const r = emptyRecord()
  const vehicles: Vehicle[] = ['bus', 'ambulance', 'truck']
  const vehicle = vehicles[group % 3]
  const doneCount = group === PRESENTATION_GROUP ? 4 : Math.max(0, 7 - group)
  const completed = [1, 2, 3, 4, 5, 6].slice(0, doneCount) as Lesson[]
  r.completed = completed
  r.vehicle = vehicle
  if (doneCount >= 1) { r.marks = [{ place: '끊어진 다리', x: 50, y: 40, note: '하천 건너편 학교가 멀어졌어요' }]; r.problem = '다리가 끊겨 학생과 환자가 돌아가요' }
  if (doneCount >= 2) { r.interviews = [{ resident: 'parent', ask: '불편한 점은?', answer: '아이 등교 길이 너무 멀어요', source: 'card' }]; r.needs = '안전한 등하교 길'; r.priority = '학교와 병원 연결' }
  if (doneCount >= 3) { r.criteria = ['처짐이 작을 것', '재료 150m 이하']; r.strategy = '삼각형으로 튼튼하게'; r.prediction = '가운데가 가장 처질 것 같아요' }
  if (doneCount >= 4) {
    r.lab = warren(); r.labRun = run(r.lab, 'bus'); r.interpretation = group === PRESENTATION_GROUP ? '' : '가운데에서 가장 많이 처졌어요'
    r.ideas = [warren()]
  }
  if (group === PRESENTATION_GROUP) {
    r.draft = warren(); r.drivePrediction = ''; r.bridgeName = '가상 모둠 8의 다리'
    return r
  }
  if (doneCount >= 5) {
    const first = run(warren(), vehicle)
    const lastDesign = improved()
    const last = run(lastDesign, vehicle)
    r.draft = lastDesign; r.first = first; r.last = last; r.history = [first, last]
    r.drivePrediction = '가운데가 처질 것 같아요'; r.driveInterpretation = '가운데가 처졌어요'; r.interpretation = '가운데에서 가장 많이 처졌어요'
    r.plan = '가운데 대각선을 하나 더해 처짐을 줄여요'; r.justification = '같은 차량에서 처짐이 줄었어요'
    r.bridgeName = `${group}모둠 다리`
  } else if (doneCount >= 4) {
    r.draft = warren(); r.bridgeName = `${group}모둠 다리`
  }
  if (doneCount >= 6) { r.sdg = '이동 접근성(SDG 11)'; r.proposal = '학교와 병원을 먼저 잇자'; r.limits = '2D 상대 비교'; r.action = '주민과 다시 이야기하기' }
  return r
}

export function seedDemo(store: LocalStore): void {
  for (let g = 1; g <= 8; g++) {
    const k = keyOf('free', DEMO_CLASS, g)
    const cur = store.read<Entry>(k, newEntry)
    if (cur.rev > 0) continue
    const e = newEntry(); e.record = demoRecord(g); e.celebrated = [...e.record.completed]
    store.write(k, e, 0, newEntry)
  }
}

/** 리허설용: 데모 학급(DEMO, free) 키만 처음 상태로 되돌린다. 실제 학급 키는 건드리지 않는다. */
export function resetDemo(store: LocalStore): void {
  for (let g = 1; g <= 8; g++) {
    const k = keyOf('free', DEMO_CLASS, g)
    const cur = store.read<Entry>(k, newEntry)
    const e = newEntry(); e.record = demoRecord(g); e.celebrated = [...e.record.completed]
    store.write(k, e, cur.rev, newEntry)
  }
  const ck = keyOf('free', DEMO_CLASS, 'class')
  store.write<ClassState>(ck, newClassState(), store.read<ClassState>(ck, newClassState).rev, newClassState)
}

const edgeKeys = (d?: Design) => (d?.edges ?? []).map(e => [e.a, e.b].sort().join('-')).sort().join(',')

/** 안내 데모: 발표용 모둠 기록으로 장별 행동 완료를 판정한다. 기록으로 알 수 없는 장은 null. */
export function guideStatus(chapter: number, r: Record6): { done: boolean; hint: string } | null {
  switch (chapter) {
    case 1:
      return edgeKeys(r.draft) !== edgeKeys(warren())
        ? { done: true, hint: '부재를 바꿨어요! 다음 장에서 예측하고 달려 봐요.' }
        : { done: false, hint: '5차시 교량 제작소 → DRAW 단계에서 격자 점 두 개를 차례로 눌러 부재를 하나 더해 보세요.' }
    case 2:
      if (r.first) return { done: true, hint: '첫 실행 결과가 나왔어요! 결과 그림에서 가장 많이 처진 곳을 찾아봐요.' }
      return r.drivePrediction?.trim()
        ? { done: false, hint: '예측을 썼어요. 이제 실행 버튼을 눌러 달려 보세요.' }
        : { done: false, hint: 'DRIVE 단계에서 먼저 예측을 써야 실행 버튼이 열려요.' }
    case 3:
      if (r.driveInterpretation?.trim() && (r.history?.length ?? 0) >= 2) return { done: true, hint: '해석하고 한 곳만 고쳐 다시 비교했어요!' }
      return r.driveInterpretation?.trim()
        ? { done: false, hint: '개선·비교 단계에서 한 곳만 고친 뒤 같은 차량으로 다시 실행해 처음 결과와 비교해요.' }
        : { done: false, hint: '결과를 보고 해석을 먼저 써요. 해석을 쓰면 코치 질문이 나타나요.' }
    case 5:
      return r.completed.includes(5)
        ? { done: true, hint: '하단 다리가 놓였어요! 마을에서 색이 채워진 모습을 확인해요.' }
        : { done: false, hint: '비교를 마치고 근거를 쓴 뒤 제출하면 마을로 돌아가요.' }
    default:
      return null
  }
}
