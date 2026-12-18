import type { Decision, Design, Lesson, Record6, Resident, Run, Vehicle } from '../shared/contract'
import { VEHICLE_LABEL } from '../shared/config'
import { emptyRecord } from '../shared/defaults'
import { run } from '../shared/engine'
import { pratt, warren } from '../shared/fixtures'
import { AssessBook, ClassState, Entry, LocalStore, keyOf, newAssessBook, newClassState, newEntry } from '../shared/store'
import { composeFields, composeGoals } from '../lessons/model'
import { RESIDENT_INFO, residentCard } from '../rescue/content'

export const DEMO_CLASS = 'DEMO'
export const VIRTUAL_NOTE = '가상 8모둠 예시예요 · 실제 학급 데이터가 아니에요'
export const PRESENTATION_GROUP = 8
const ALL_LESSONS: Lesson[] = [1, 2, 3, 4, 5, 6]

const without = (d: Design, a: string, b: string): Design => ({
  ...d,
  edges: d.edges.filter(e => !((e.a === a && e.b === b) || (e.a === b && e.b === a))),
})

/** 5차시 개선안: 가운데 위쪽에 대각선 하나(n3_3–d6)를 더한 Warren. */
function improved(): Design {
  const d = warren()
  d.edges.push({ a: 'n3_3', b: 'd6' })
  d.color = '#ce6251'
  return d
}

/** 발표용 모둠의 4차시 마지막 시도: 재료를 줄이려고 가운데 대각선(n5_3–d6)을 뺀 도면. 계산 불가(불안정). */
export function brokenWarren(): Design {
  return without(warren(), 'n5_3', 'd6')
}

type Story = {
  resident: Resident
  marks: Record6['marks']
  problem: string
  ask: string
  need: string
  conflict: string
  priority: string
  criteria: string[]
  action: string
}

/** 모둠이 고른 사회적 요구(시험 차량)별 가상 학습 장면. 지도 좌표는 좌측 상단 기준 0~1. */
const STORY: Record<Vehicle, Story> = {
  ambulance: {
    resident: 'elder',
    marks: [
      { place: '막힌 길', x: 0.5, y: 0.42, note: '폭우로 다리가 끊겨 강을 건널 수 없어요' },
      { place: '병원', x: 0.84, y: 0.66, note: '어르신이 진료받으러 병원에 가기 어려워요' },
    ],
    problem: '폭우로 다리가 끊겨 어르신이 병원에 가기 어려워요',
    ask: '다리가 끊긴 뒤 병원에 갈 때 무엇이 가장 불편하세요?',
    need: '몸이 불편한 날에도 병원에 빨리 닿을 수 있는 길',
    conflict: '공사가 길어지면 하천 생태가 다칠까 걱정하는 환경 단체 의견',
    priority: '응급 상황에 구급차가 먼저 건널 수 있어야 해요',
    criteria: ['구급차가 건널 때 가장 큰 처짐을 처음 실험보다 줄일 것', '재료는 150m 이하로 쓸 것'],
    action: '구급차가 다닐 수 있는 다리를 먼저 복구해 주세요',
  },
  bus: {
    resident: 'parent',
    marks: [
      { place: '막힌 길', x: 0.5, y: 0.42, note: '다리가 끊겨 마을버스가 강을 건너지 못해요' },
      { place: '학교', x: 0.78, y: 0.24, note: '아이들이 먼 우회로로 돌아 등교해요' },
    ],
    problem: '다리가 끊겨 아이들이 학교까지 먼 길로 돌아가요',
    ask: '다리가 끊긴 뒤 등교할 때 무엇이 가장 불편한가요?',
    need: '아이들이 안전하고 빠르게 학교에 가는 길',
    conflict: '등교 시간에 차가 몰리면 위험하다는 걱정',
    priority: '많은 주민이 함께 타는 마을버스가 먼저 건너야 해요',
    criteria: ['버스가 건널 때 가장 큰 처짐을 처음 실험보다 줄일 것', '재료는 150m 이하로 쓸 것'],
    action: '마을버스가 다닐 수 있는 다리를 먼저 복구해 주세요',
  },
  truck: {
    resident: 'merchant',
    marks: [
      { place: '돌아가는 길', x: 0.5, y: 0.11, note: '트럭이 먼 우회로로 돌아와 배송이 늦어요' },
      { place: '시장', x: 0.66, y: 0.78, note: '물건이 늦게 들어와 장사가 어려워요' },
    ],
    problem: '다리가 끊겨 시장 물건을 실은 트럭이 먼 길로 돌아와요',
    ask: '다리가 끊긴 뒤 장사할 때 무엇이 가장 힘드세요?',
    need: '무거운 짐을 실은 트럭도 건널 수 있는 길',
    conflict: '큰 다리를 지으면 재료와 비용이 많이 든다는 걱정',
    priority: '시장 물건을 나르는 트럭이 건널 수 있어야 해요',
    criteria: ['트럭이 건널 때 가장 큰 처짐을 처음 실험보다 줄일 것', '재료는 150m 이하로 쓸 것'],
    action: '트럭이 다닐 수 있는 다리를 먼저 복구해 주세요',
  },
}

const f2 = (n: number | null) => (n === null ? '—' : n.toFixed(2))
const m1 = (r: Run) => `${r.material.toFixed(1)}m`
const copyRun = (r: Run): Run => ({ ...r, design: structuredClone(r.design), profile: r.profile.slice() })

/**
 * 가상 모둠 기록. 각 차시 완료 조건(lessonMissing)과 같은 형식으로 채우고, 실험 수치는 저장값이 아니라
 * 공통 엔진(run)으로 그때그때 계산한다. 8모둠(발표용)은 4차시까지 마친 상태로 §12 시연 장면을 따른다.
 */
export function demoRecord(group: number): Record6 {
  const r = emptyRecord()
  const presenting = group === PRESENTATION_GROUP
  const vehicles: Vehicle[] = ['bus', 'ambulance', 'truck']
  const vehicle: Vehicle = presenting ? 'ambulance' : vehicles[group % 3]
  const story = STORY[vehicle]
  const doneCount = presenting ? 4 : Math.max(0, 7 - group)
  r.completed = ALL_LESSONS.slice(0, doneCount)

  if (doneCount >= 1) {
    r.marks = story.marks.map(m => ({ ...m }))
    r.problem = story.problem
  }
  if (doneCount >= 2) {
    const name = RESIDENT_INFO[story.resident].name
    r.interviews = [{ resident: story.resident, ask: story.ask, answer: residentCard(story.resident, story.ask), source: 'card' }]
    r.needs = composeFields([[`${name} 요구`, story.need], [`${name} 충돌`, story.conflict]])
    r.priority = story.priority
    r.vehicle = vehicle
    r.criteria = [...story.criteria]
  }
  if (doneCount >= 3) {
    r.ideas = [warren(), pratt()]
    r.strategy = '삼각형을 이어 붙인 모양이 힘을 양쪽으로 나눠 줄 것 같아 첫 번째 대안을 골랐어요'
    r.prediction = '가운데 x=6 근처가 가장 많이 처질 것 같아요'
  }
  if (doneCount >= 4) {
    r.lab = warren()
    r.labRun = run(r.lab, 'bus')
    r.interpretation = `공통 실험(버스)에서 가운데 x=${r.labRun.location}이 가장 많이 처졌어요. 양 끝으로 갈수록 처짐이 작아졌어요.`
    r.plan = composeFields([['바꿀 위치', '가운데 x=6 위쪽 삼각형'], ['예상 효과', '가운데에 대각선을 더하면 처짐이 줄어들 것 같아요']])
    if (presenting) {
      // 재료를 아끼려다 삼각형이 끊긴 최신 시도: 정상 실험(lab·labRun)은 그대로 두고 따로 보존한다.
      r.labDraft = brokenWarren()
      r.labTry = run(r.labDraft, 'bus')
      r.notes = {
        ...r.notes,
        4: composeFields([
          ['처진 곳', `가운데 x=${r.labRun.location}`],
          ['다시 볼 근거', '재료를 줄이려고 가운데 대각선을 하나 뺐더니 계산이 안 됐어요(불안정)'],
          ['판단', '삼각형이 끊기면 다리가 버티지 못해요. 5차시에서 다시 이어 볼래요'],
        ]),
      }
      r.bridgeName = '8모둠 구급 다리'
      return r
    }
    r.labDraft = warren()
    r.labTry = copyRun(r.labRun)
  }
  if (doneCount >= 5) {
    const first = run(warren(), vehicle)
    const lastDesign = improved()
    const last = run(lastDesign, vehicle)
    const label = VEHICLE_LABEL[vehicle]
    r.draft = lastDesign; r.first = first; r.last = last; r.history = [first, last]
    r.bridgeName = `${group}모둠 다리`
    r.drivePrediction = '가운데 x=6 근처가 가장 많이 처질 것 같아요'
    r.driveInterpretation = `${label} 실험에서 가운데 x=${first.location}이 가장 많이 처졌어요. 가운데 위쪽 삼각형이 커서 힘이 몰리는 것 같아요.`
    r.drivePlan = '왼쪽 위 x=3 점과 가운데 도로 x=6을 잇는 대각선 하나만 더해요. 가운데 처짐이 줄어들 것 같아요.'
    r.driveJustification = `같은 ${label}로 다시 실험했더니 가장 큰 처짐이 ${f2(first.peak)}에서 ${f2(last.peak)}로 줄었어요. 재료는 ${m1(first)}에서 ${m1(last)}로 늘었지만 150m 이하예요.`
    const decision: Decision = {
      lesson: 5,
      student: r.driveInterpretation,
      question: '처음 실험에서 가장 많이 처진 곳은 어디였고, 그 위의 삼각형은 어떻게 연결되어 있나요?',
      evidence: `최초 실험: 가운데 x=${first.location} 상대 처짐 ${f2(first.peak)}`,
      choice: 'accept',
      reason: '가장 많이 처진 곳 위의 삼각형이 커서 대각선을 더하면 힘이 나뉠 것 같아요',
      change: '왼쪽 위 x=3 점과 가운데 도로 x=6을 잇는 대각선 추가',
      source: 'card',
      level: 1,
    }
    r.decisions = [decision]
  }
  if (doneCount >= 6 && r.first && r.last) {
    const first = r.first, last = r.last
    r.justification = composeGoals([
      { criterion: r.criteria[0], level: '충족', evidence: `같은 차량 재실험에서 가장 큰 처짐 ${f2(first.peak)} → ${f2(last.peak)}` },
      { criterion: r.criteria[1], level: '충족', evidence: `재료 ${m1(last)}로 150m 이하` },
    ])
    r.sdg = '11.2'
    r.limits = '격자로 단순화한 2D 상대 비교라서 실제 다리의 안전은 전문가 검토가 필요해요'
    r.proposal = `${story.priority}. ${r.bridgeName}은 같은 차량으로 다시 실험해 가장 큰 처짐을 ${f2(first.peak)}에서 ${f2(last.peak)}로 줄였고, 재료는 ${m1(last)}로 150m 이하예요. 실제 공사 전에는 전문가 검토와 하천 보호 방법을 함께 정해 주세요.`
    r.action = composeFields([['제안 대상', '군청 안전건설과'], ['제안 내용', story.action], ['전달 방법', '주민 의견을 모아 건의서를 보내요']])
    r.reflection = ['재실험 결과를 보고 대각선 하나가 처짐을 줄인다는 걸 알았어요', '주민마다 필요한 길이 다르다는 걸 배웠어요', '우리 동네 통학로에서 위험한 곳을 조사해 보고 싶어요']
    r.notes = { ...r.notes, 6: composeFields([['제안서 초안', r.proposal]]) }
  }
  return r
}

/** 데모 학급은 모든 차시를 열어 둔다(교사 화면의 열림 표시와 학생 화면을 맞춤). */
function demoClass(): ClassState {
  const c = newClassState()
  c.open = [...ALL_LESSONS]
  return c
}

export function seedDemo(store: LocalStore): void {
  for (let g = 1; g <= 8; g++) {
    const k = keyOf('free', DEMO_CLASS, g)
    const cur = store.read<Entry>(k, newEntry)
    if (cur.rev > 0) continue
    const e = newEntry(); e.record = demoRecord(g); e.celebrated = [...e.record.completed]
    store.write(k, e, 0, newEntry)
  }
  const ck = keyOf('free', DEMO_CLASS, 'class')
  if (store.read<ClassState>(ck, newClassState).rev === 0) store.write<ClassState>(ck, demoClass(), 0, newClassState)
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
  store.write<ClassState>(ck, demoClass(), store.read<ClassState>(ck, newClassState).rev, newClassState)
  // 리허설 중 남긴 교사 평가도 함께 비운다.
  const ak = keyOf('free', DEMO_CLASS, 'assess')
  store.write<AssessBook>(ak, newAssessBook(), store.read<AssessBook>(ak, newAssessBook).rev, newAssessBook)
}

const edgeKeys = (d?: Design) => (d?.edges ?? []).map(e => [e.a, e.b].sort().join('-')).sort().join(',')
const computable = (d: Design, v: Vehicle) => run(d, v).peak !== null

/** 안내 데모: 발표용 모둠 기록으로 장별 행동 완료를 판정한다. 기록으로 알 수 없는 장은 null. */
export function guideStatus(chapter: number, r: Record6): { done: boolean; hint: string } | null {
  switch (chapter) {
    case 1: {
      if (!r.draft) return { done: false, hint: '5차시 교량 공방을 열면 4차시 마지막 도면을 이어받아요.' }
      const start = r.labDraft ?? r.lab ?? r.ideas[0]
      const vehicle = r.vehicle ?? 'bus'
      if (start && edgeKeys(r.draft) === edgeKeys(start)) {
        return computable(start, vehicle)
          ? { done: false, hint: 'DRAW 단계에서 격자 점 두 개를 차례로 눌러 부재를 하나 더해 보세요.' }
          : { done: false, hint: '4차시에서 계산되지 않은 도면이에요. DRAW에서 끊어진 삼각형을 이어 보세요(x=5 높이 3 점 → x=6 도로 점).' }
      }
      if (!computable(r.draft, vehicle)) return { done: false, hint: '아직 계산되지 않는 도면이에요. 삼각형이 끊어진 곳을 이어 보세요.' }
      return { done: true, hint: '계산되는 도면이 됐어요! 다음 장에서 예측을 쓰고 실험해요.' }
    }
    case 2:
      if (r.first) return { done: true, hint: `첫 실험 결과가 나왔어요! 가장 많이 처진 곳(x=${r.first.location ?? '—'})을 결과 그림에서 찾아봐요.` }
      return r.drivePrediction?.trim()
        ? { done: false, hint: '예측을 썼어요. 이제 「목표 차량 실험하기」를 눌러 보세요.' }
        : { done: false, hint: 'DRIVE 단계에서 먼저 예측을 써야 실험 버튼이 열려요.' }
    case 3:
      if (r.driveInterpretation?.trim() && (r.history?.length ?? 0) >= 2) return { done: true, hint: '해석하고 한 곳만 고쳐 같은 차량으로 다시 비교했어요!' }
      if (!r.driveInterpretation?.trim()) return { done: false, hint: '결과를 보고 해석을 먼저 써요. 해석을 쓰면 구조대 질문이 열려요.' }
      if (!r.decisions.some(d => d.lesson === 5)) return { done: false, hint: '구조대 질문을 받고 수용·보류·거부와 그 이유를 남겨요.' }
      return { done: false, hint: '개선·비교 단계에서 바꿀 곳을 쓰고 한 곳만 고친 뒤 같은 차량으로 다시 실험해요.' }
    case 5:
      return r.completed.includes(5)
        ? { done: true, hint: '5차시를 제출했어요! 마을의 다리와 6차시 마을 회의장의 최초·최종 비교를 확인해요.' }
        : { done: false, hint: '비교를 마치고 개선 근거를 쓴 뒤 「5차시 제출」을 눌러요.' }
    default:
      return null
  }
}
