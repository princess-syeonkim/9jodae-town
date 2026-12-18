import type { Design, Lesson, Record6, Vehicle } from '../shared/contract'
import { emptyRecord } from '../shared/defaults'
import { run } from '../shared/engine'
import { warren } from '../shared/fixtures'
import { Entry, LocalStore, keyOf, newEntry } from '../shared/store'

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
