import type { Design, Record6, Vehicle } from '../shared/contract'
import { emptyRecord, initialDesign } from '../shared/defaults'
import { run } from '../shared/engine'

/** 도로 6구간 위에 윗현 절점과 대각재를 얹은 트러스. withDiagonals=false이면 대각재를 뺀다. */
export function trussDesign(opts: { withDiagonals?: boolean; heights?: number } = {}): Design {
  const d = initialDesign()
  const h = opts.heights ?? 2
  const tops = [2, 4, 6, 8, 10]
  for (const x of tops) d.nodes.push({ id: `t${x}`, x, y: h })
  d.edges.push({ a: 'd0', b: 't2' }, { a: 't10', b: 'd12' })
  for (let i = 0; i < tops.length - 1; i++) d.edges.push({ a: `t${tops[i]}`, b: `t${tops[i + 1]}` })
  for (const x of tops) d.edges.push({ a: `d${x}`, b: `t${x}` })
  if (opts.withDiagonals !== false) {
    for (const x of [2, 4]) d.edges.push({ a: `d${x}`, b: `t${x + 2}` })
    for (const x of [8, 10]) d.edges.push({ a: `d${x}`, b: `t${x - 2}` })
  }
  return d
}

export const unstableDesign = (): Design => ({ ...initialDesign() })

export type Scenario = { rec: Record6; ids: { lab: string; first: string; last: string } }

/**
 * 8모둠 중 한 모둠의 시연 기록. 모든 실험은 공통 엔진으로 계산한다.
 * 4차시 bus → 5차시 ambulance 최초 → 구조를 바꾼 재실험.
 */
export function demoRecord(group = 1): Scenario {
  const r = emptyRecord()
  r.problem = '구급차가 다리에서 느려져 어르신 이송이 늦어요.'
  r.marks = [{ place: '강 건너 병원길', x: 6, y: 1, note: '구급차가 돌아가야 해요' }]
  r.needs = '어르신이 병원에 빨리 가야 해요'
  r.priority = '구급차가 안전하게 건너기'
  r.criteria = ['구급차가 흔들리지 않고 건널 수 있다', '재료 한도를 넘지 않는다']
  r.vehicle = 'ambulance'
  r.strategy = '가운데를 보강한다'
  r.prediction = '가운데가 가장 많이 휠 것 같아요'
  const lab = run(trussDesign(), 'bus')
  const first = run(trussDesign(), 'ambulance')
  const last = run(trussDesign({ heights: 3 }), 'ambulance')
  r.lab = lab.design
  r.labRun = lab
  r.first = first
  r.history = [first, last]
  r.last = last
  r.completed = [1, 2, 3, 4]
  void group
  return { rec: r, ids: { lab: lab.id, first: first.id, last: last.id } }
}

export const VEHICLES: Vehicle[] = ['bus', 'ambulance', 'truck']

/** 재탐구 전 기록: 최초 실험까지만 있고, 재실험은 학생이 화면에서 직접 돌린다. */
export function demoBeforeRetest(group = 1): Scenario {
  const sc = demoRecord(group)
  const first = sc.rec.first!
  return { rec: { ...sc.rec, history: [first], last: first }, ids: { ...sc.ids, last: first.id } }
}
