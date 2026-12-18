/**
 * 검사 화면의 가상 8모둠(수업 모드). 결과 값은 지어내지 않고 넘겨받은 엔진으로 그 자리에서 계산한다.
 * 기록은 화면과 같은 recordLab·recordDrive로 만들어 실제 저장 모양을 따른다.
 */
import type { Design, Record6, Run, Vehicle } from '../../shared/contract'
import { emptyRecord, initialDesign } from '../../shared/defaults'
import { warren } from '../../shared/fixtures'
import { recordDrive, recordLab } from '../flow'
import { cloneDesign, NOTE, setNoteFields, writePlan4 } from '../model'

type Engine = (d: Design, v: Vehicle) => Run
type Drive = Pick<Record6, 'history' | 'first' | 'last' | 'vehicle'>

function truss(tops: [number, number][], edges: [string, string][], ties: string[] = []): Design {
  const d = initialDesign()
  for (const [x, y] of tops) d.nodes.push({ id: `n${x}_${y}`, x, y })
  for (const [a, b] of edges) d.edges.push({ a, b })
  d.ties = ties.slice()
  return d
}

/** 1모둠 선택안: 삼각형 셋(세로재 포함). 안정하지만 부재가 적다. */
export const sparse = () => truss([[2, 2], [6, 2], [10, 2]], [
  ['d0', 'n2_2'], ['n2_2', 'd4'], ['d4', 'n6_2'], ['n6_2', 'd8'], ['d8', 'n10_2'], ['n10_2', 'd12'],
  ['n2_2', 'n6_2'], ['n6_2', 'n10_2'], ['n2_2', 'd2'], ['n6_2', 'd6'], ['n10_2', 'd10'],
])
/** 1모둠의 고르지 않은 대안(미완성 스케치). */
const kingPost = () => truss([[4, 2], [8, 2]], [['d0', 'n4_2'], ['n4_2', 'n8_2'], ['n8_2', 'd12'], ['n4_2', 'd4'], ['n8_2', 'd8']])

const PRATT_EDGES: [string, string][] = [
  ['n2_2', 'n4_2'], ['n4_2', 'n6_2'], ['n6_2', 'n8_2'], ['n8_2', 'n10_2'], ['d0', 'n2_2'], ['n10_2', 'd12'],
  ['d2', 'n2_2'], ['d4', 'n4_2'], ['d6', 'n6_2'], ['d8', 'n8_2'], ['d10', 'n10_2'],
]
const PRATT_TOPS: [number, number][] = [[2, 2], [4, 2], [6, 2], [8, 2], [10, 2]]
const PRATT_DIAG: [string, string][] = [['n2_2', 'd4'], ['n4_2', 'd6'], ['n8_2', 'd6'], ['n10_2', 'd8']]
/** 대각선 없는 상자형(불안정). */
export const noDiagonal = () => truss(PRATT_TOPS, PRATT_EDGES)
export const pratt = () => truss(PRATT_TOPS, [...PRATT_EDGES, ...PRATT_DIAG])
/** 프랫 + 바깥 대각선 2개 + 가운데 가로 연결. */
export const prattPlus = () => truss(PRATT_TOPS, [...PRATT_EDGES, ...PRATT_DIAG, ['n4_2', 'd2'], ['n8_2', 'd10']], ['n6_2'])

/** 위가 사각형만 있는 다리(대각선 없음 → 계산 불가). */
export const boxes = () => {
  const tops: [number, number][] = [0, 2, 4, 6, 8, 10, 12].map((x) => [x, 2])
  const edges: [string, string][] = tops.map(([x]) => [`d${x}`, `n${x}_2`])
  for (let x = 0; x < 12; x += 2) edges.push([`n${x}_2`, `n${x + 2}_2`])
  return truss(tops, edges)
}

/** 와렌 위에 한 층을 더 올린 다리(재료 150m 초과). */
export const heavy = () => {
  const d = warren()
  const xs = [1, 3, 5, 7, 9, 11]
  for (const x of xs) d.nodes.push({ id: `n${x}_5`, x, y: 5 })
  for (const x of xs) d.edges.push({ a: `n${x}_3`, b: `n${x}_5` })
  for (let i = 0; i < xs.length - 1; i++) {
    d.edges.push({ a: `n${xs[i]}_5`, b: `n${xs[i + 1]}_5` }, { a: `n${xs[i]}_3`, b: `n${xs[i + 1]}_5` })
  }
  return d
}

const withTies = (d: Design, ties: string[]) => ({ ...cloneDesign(d), ties })

function lab(run: Engine, d: Design) {
  return recordLab(d, run(d, 'bus'), undefined).patch
}

function drives(run: Engine, vehicle: Vehicle, designs: Design[]): Drive {
  let r: Drive = { vehicle }
  for (const d of designs) r = { ...r, ...recordDrive(r, run(d, r.first?.vehicle ?? vehicle), d) }
  return r
}

const basics = (problem: string, vehicle: Vehicle | null): Record6 => ({
  ...emptyRecord(),
  problem,
  needs: '강 건너 병원·학교로 다시 다닐 수 있는 길',
  priority: vehicle === 'ambulance' ? '응급 이송' : '통학과 주민 이동',
  criteria: ['재료 150m 안에서 만들어요', '목표 차량이 멈추지 않고 건너요'],
  vehicle,
  completed: [1, 2, 3],
})

/** 가상 8모둠. 1모둠은 공유 실험 예시(어르신 응급 이송 → 구급차)를 처음부터 진행하는 모둠이다. */
export function checkFixtures(run: Engine): Record<number, unknown> {
  const g1: Record6 = {
    ...basics('폭우로 다리가 끊겨 강 건너 어르신의 응급 이송이 늦어졌어요', 'ambulance'),
    interviews: [{ resident: 'elder', ask: '다리가 끊긴 뒤 무엇이 가장 힘드셨어요?', answer: '병원에 가야 하는데 구급차가 돌아오느라 한참 걸렸어요', source: 'card' }],
    ideas: [sparse(), kingPost()],
    strategy: '삼각형 셋으로 가운데를 받치는 1안을 골랐어요',
    prediction: '가운데가 조금 처질 것 같아요',
  }

  const w2 = withTies(warren(), ['n5_3', 'n7_3'])
  const g2: Record6 = {
    ...basics('통학버스가 강을 건너지 못해 학생들이 멀리 돌아가요', 'bus'),
    ideas: [warren()], strategy: '삼각형을 촘촘히 이어요',
    ...lab(run, warren()),
    interpretation: '가운데(x=6m)가 가장 많이 처졌어요. 가운데를 받치는 막대가 적어서라고 생각해요.',
    plan: writePlan4('', { where: '가운데 위쪽 삼각형', effect: '가운데 처짐이 줄어들 것 같아요' }),
    notes: { 4: setNoteFields('', [[NOTE.pick, 'x=6']]) },
    draft: w2, bridgeName: '무지개 다리', drivePrediction: '버스는 가운데가 조금 처질 것 같아요',
    ...drives(run, 'bus', [w2]),
    completed: [1, 2, 3, 4],
  }

  const g3: Record6 = {
    ...basics('화물차가 복구 자재를 실어 나르지 못해요', 'truck'),
    ideas: [pratt()], strategy: '세로 막대와 대각선을 번갈아 넣어요',
    ...lab(run, pratt()),
    draft: prattPlus(),
    ...drives(run, 'truck', [noDiagonal(), pratt(), prattPlus()]),
    completed: [1, 2, 3, 4],
  }

  const g4: Record6 = {
    ...basics('시장 상인들이 물건을 옮기기 어려워요', 'bus'),
    ideas: [boxes()], strategy: '네모 칸으로 튼튼하게 만들어요',
    ...lab(run, boxes()),
    interpretation: '계산할 수 없었어요. 네모 칸이 찌그러질 수 있대요.',
  }

  const g5: Record6 = basics('강 건너 친구 집에 갈 수 없어요', 'bus')

  const g6: Record6 = {
    ...basics('구급차와 버스가 모두 다녀야 해요', 'ambulance'),
    ideas: [heavy()], strategy: '두 층으로 아주 튼튼하게',
    ...lab(run, heavy()),
  }

  // 옛 형식 기록: notes·completed·decisions가 없고, 계획은 이름표 없는 글.
  const g7: Record<string, unknown> = {
    problem: '비가 오면 다리가 잠겨요', needs: '', priority: '', criteria: ['물에 잠기지 않아요'], vehicle: 'truck',
    ideas: [pratt()], strategy: '', prediction: '', interviews: [], marks: [],
    ...lab(run, pratt()),
    interpretation: '오른쪽보다 가운데가 더 처졌어요.', plan: '가운데에 세로 막대를 더 넣을래요',
  }

  // 손상 기록: 고칠 수 있는 lab(중복·없는 점·길이 0), 읽을 수 없는 draft·labRun·history.
  const fixable = warren()
  fixable.edges.push({ a: 'd2', b: 'd0' }, { a: 'n1_3', b: 'ghost' }, { a: 'n3_3', b: 'n3_3' })
  const g8: Record<string, unknown> = {
    ...basics('어르신이 병원에 가는 길이 끊겼어요', 'ambulance'),
    lab: fixable,
    draft: { nodes: 'broken', edges: [] },
    labRun: { id: 7, outcome: 'boom' },
    history: 'broken',
  }

  return { 1: g1, 2: g2, 3: g3, 4: g4, 5: g5, 6: g6, 7: g7, 8: g8 }
}
