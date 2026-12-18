import { describe, expect, it } from 'vitest'
import type { Design, Record6, Run, Vehicle } from '../shared/contract'
import { MATERIAL_LIMIT_M } from '../shared/config'
import { emptyRecord, initialDesign } from '../shared/defaults'
import { warren } from '../shared/fixtures'
import { materialOf, overLimit, run as engineRun } from '../shared/engine'
import {
  addMember, addPolyline, appendAttempt, changeSummary, checkDesign, chosenIdea, cloneDesign, compareVerdict, crossings,
  diffDesign, drivePatch, edgeKey, factorDiff, firstAttempt, isDamage, keyOfEdge, L4_KEPT, labPatch, looseNodes, lostBackups, materialInfo,
  normalizeDesign, NOTE, noteField, notes5Patch, parseNote, pickText, placeError, readPick, readPlan4, readPlan5, readReason,
  reasonPatch, removeMember, removePoint, setNoteFields, startDrive, startLab, stateOf, strokePoints,
  targetOf, toggleTie, withDefaults, writePlan4,
} from './model'

const keys = (d: Design) => d.edges.map(keyOfEdge).sort()
const ids = (d: Design) => d.nodes.map((n) => n.id).sort()
const P = (x: number, y: number) => ({ x, y })

/** 테스트용 도면: 기본 도로 + 좌표쌍 부재. */
function sketch(...members: [number, number, number, number][]): Design {
  let d = initialDesign()
  for (const [ax, ay, bx, by] of members) {
    const r = addMember(d, P(ax, ay), P(bx, by))
    if (!r.changed) throw new Error(`sketch failed: ${r.text}`)
    d = r.design
  }
  return d
}

/** 재료가 정확히 150m가 되는 도면: 옆면 59m(×2=118) + 고정 가로보 14 + 가로 연결 9개(18). */
function exact150(): Design {
  const d = initialDesign()
  const tops = [0, 1, 2, 3, 4, 6, 8, 10, 12]
  for (const x of tops) d.nodes.push({ id: `n${x}_5`, x, y: 5 })
  for (const x of [0, 2, 4, 6, 8, 10, 12]) d.edges.push({ a: `d${x}`, b: `n${x}_5` })
  for (let i = 0; i < tops.length - 1; i++) d.edges.push({ a: `n${tops[i]}_5`, b: `n${tops[i + 1]}_5` })
  d.ties = tops.map((x) => `n${x}_5`)
  return d
}

describe('addMember: 명시적 연결 규칙', () => {
  it('새 점을 만들고 부재를 하나 추가한다', () => {
    const r = addMember(initialDesign(), P(0, 0), P(1, 3))
    expect(r.changed).toBe(true)
    expect(ids(r.design)).toContain('n1_3')
    expect(keys(r.design)).toContain(edgeKey('d0', 'n1_3'))
    expect(r.focus).toEqual([edgeKey('d0', 'n1_3')])
  })
  it('길이 0, 격자 밖, 도로 사이 칸은 거부하고 원본을 그대로 둔다', () => {
    const base = initialDesign()
    const same = addMember(base, P(2, 3), P(2, 3))
    expect(same.changed).toBe(false)
    expect(same.design).toBe(base)
    expect(addMember(base, P(0, 0), P(13, 2)).level).toBe('warn')
    expect(addMember(base, P(0, 0), P(3, 6)).level).toBe('warn')
    expect(addMember(base, P(1, 0), P(1, 3)).text).toContain('도로 점')
    expect(placeError(0.5, 2)).not.toBeNull()
    expect(placeError(4, 0)).toBeNull()
  })
  it('같은 부재를 두 번 그리면 중복을 만들지 않는다(뒤집은 방향 포함)', () => {
    const d = sketch([0, 0, 1, 3])
    const again = addMember(d, P(1, 3), P(0, 0))
    expect(again.changed).toBe(false)
    expect(again.text).toBe('이미 있는 부재예요')
    expect(checkDesign(d).filter((i) => i.code === 'dupEdge')).toEqual([])
  })
  it('새 끝점이 기존 부재 한가운데 있으면 그 부재를 나눠 명시적으로 잇는다', () => {
    const d = sketch([0, 3, 4, 3])
    const r = addMember(d, P(2, 3), P(2, 0))
    expect(keys(r.design)).toEqual(expect.arrayContaining([edgeKey('n0_3', 'n2_3'), edgeKey('n2_3', 'n4_3'), edgeKey('d2', 'n2_3')]))
    expect(keys(r.design)).not.toContain(edgeKey('n0_3', 'n4_3'))
    expect(r.text).toContain('나눠 연결')
  })
  it('새 선분이 기존 점을 지나면 그 점에서 나눠 잇는다', () => {
    const d = sketch([2, 0, 2, 3])
    const r = addMember(d, P(0, 3), P(4, 3))
    expect(keys(r.design)).toEqual(expect.arrayContaining([edgeKey('n0_3', 'n2_3'), edgeKey('n2_3', 'n4_3')]))
    expect(r.text).toContain('n2_3')
  })
  it('겹치는 구간은 건너뛰고, 두 부재만 곧게 만나는 관절은 하나로 합친다', () => {
    const d = sketch([0, 3, 2, 3])
    const r = addMember(d, P(0, 3), P(4, 3))
    expect(r.changed).toBe(true)
    expect(keys(r.design)).toContain(edgeKey('n0_3', 'n4_3'))
    expect(ids(r.design)).not.toContain('n2_3')
    expect(materialInfo(r.design).side).toBe(12 + 4)
  })
  it('교차만 하는 두 부재는 잇지 않는다(교차점은 표시용)', () => {
    const d = sketch([0, 0, 4, 4], [4, 0, 0, 4])
    expect(ids(d)).not.toContain('n2_2')
    expect(crossings(d)).toEqual([{ x: 2, y: 2 }])
    expect(d.edges.length).toBe(6 + 2)
    const joined = addMember(d, P(2, 2), P(2, 0))
    expect(ids(joined.design)).toContain('n2_2')
    expect(crossings(joined.design)).toEqual([])
  })
  it('원본 도면을 바꾸지 않는다', () => {
    const base = initialDesign()
    const snap = JSON.stringify(base)
    addMember(base, P(0, 0), P(3, 3))
    expect(JSON.stringify(base)).toBe(snap)
  })
})

describe('지우기·가로 연결', () => {
  it('도로 부재와 도로 점은 지울 수 없다', () => {
    const base = initialDesign()
    expect(removeMember(base, edgeKey('d0', 'd2')).changed).toBe(false)
    expect(removePoint(base, 'd4').changed).toBe(false)
  })
  it('부재를 지우면 혼자 남은 점을 정리하고, 곧게 남은 관절은 합친다', () => {
    const lone = removeMember(sketch([0, 0, 1, 3]), edgeKey('d0', 'n1_3'))
    expect(ids(lone.design)).not.toContain('n1_3')
    const d = sketch([0, 3, 4, 3], [2, 3, 2, 0])
    const r = removeMember(d, edgeKey('d2', 'n2_3'))
    expect(keys(r.design)).toContain(edgeKey('n0_3', 'n4_3'))
    expect(ids(r.design)).not.toContain('n2_3')
  })
  it('점을 지우면 연결 부재와 가로 연결도 함께 지운다', () => {
    const d = toggleTie(sketch([0, 0, 1, 3], [1, 3, 2, 0]), 'n1_3').design
    expect(d.ties).toEqual(['n1_3'])
    const r = removePoint(d, 'n1_3')
    expect(r.design.ties).toEqual([])
    expect(keys(r.design)).toEqual(keys(initialDesign()))
  })
  it('가로 연결은 켜고 끌 수 있고, 도로 점에는 만들지 않는다', () => {
    const d = sketch([0, 0, 1, 3])
    expect(toggleTie(d, 'd2').changed).toBe(false)
    const on = toggleTie(d, 'n1_3')
    expect(on.design.ties).toEqual(['n1_3'])
    expect(toggleTie(on.design, 'n1_3').design.ties).toEqual([])
  })
})

describe('곡선 획', () => {
  it('거의 곧은 획은 직선 부재 하나가 된다', () => {
    const path = [P(0, 0), P(1.1, 0.9), P(2, 2.1), P(3, 3), P(4, 4)]
    expect(strokePoints(path, P(0, 0), P(4, 4))).toEqual({ pts: [P(0, 0), P(4, 4)], curve: false })
  })
  it('크게 휜 획은 지나간 격자점을 이은 직선 부재 여러 개로 나뉜다', () => {
    const path = [P(0, 0), P(0.5, 1), P(1, 2), P(1.5, 2.6), P(2, 3), P(2.5, 2.6), P(3, 2), P(3.5, 1), P(4, 0)]
    const s = strokePoints(path, P(0, 0), P(4, 0))
    expect(s).toEqual({ pts: [P(0, 0), P(1, 2), P(2, 3), P(3, 2), P(4, 0)], curve: true })
    const r = addPolyline(initialDesign(), s.pts)
    expect(r.changed).toBe(true)
    expect(r.design.edges.length).toBe(6 + 4)
    expect(r.text).toContain('4개')
  })
  it('되돌아온 고리는 잘라낸다', () => {
    const path = [P(0, 0), P(1, 2), P(2, 3), P(1, 2), P(2, 4), P(4, 4)]
    const s = strokePoints(path, P(0, 0), P(4, 4))
    expect(s.pts.filter((p) => p.x === 2 && p.y === 3)).toEqual([])
  })
})

describe('검사와 정규화', () => {
  it('안정 트러스 예시에는 문제가 없다', () => {
    expect(checkDesign(warren())).toEqual([])
  })
  it('손상된 저장 설계를 계산 가능한 모양으로 고치고 원본은 그대로 둔다', () => {
    const d: Design = {
      nodes: [
        { id: 'd0', x: 0, y: 0 }, { id: 'd2', x: 2, y: 0 }, { id: 'd4', x: 4, y: 1 }, { id: 'd6', x: 6, y: 0 },
        { id: 'd8', x: 8, y: 0 }, { id: 'd10', x: 10, y: 0 }, { id: 'd12', x: 12, y: 0 },
        { id: 'n1_3', x: 1, y: 3 }, { id: 'n1_3', x: 5, y: 5 }, { id: 'dup', x: 1, y: 3 },
        { id: 'far', x: 30, y: 2 }, { id: 'nan', x: Number.NaN, y: 1 }, { id: 'n7_2', x: 7, y: 2 },
      ],
      edges: [
        { a: 'd0', b: 'd2' }, { a: 'd6', b: 'd8' }, { a: 'd8', b: 'd10' }, { a: 'd10', b: 'd12' },
        { a: 'd0', b: 'n1_3' }, { a: 'n1_3', b: 'd0' }, { a: 'dup', b: 'd2' }, { a: 'n1_3', b: 'dup' },
        { a: 'far', b: 'd0' }, { a: 'ghost', b: 'd2' },
      ],
      ties: ['d2', 'n1_3', 'n1_3', 'ghost', 'dup'],
      color: '#b5651d',
    }
    const snap = JSON.stringify(d)
    const issues = checkDesign(d)
    expect(new Set(issues.filter(isDamage).map((i) => i.code))).toEqual(new Set(['coord', 'range', 'dupNode', 'samePlace', 'deck', 'edgeRef', 'zero', 'dupEdge', 'road', 'tie', 'orphan']))
    const { design, fixes } = normalizeDesign(d)
    expect(fixes.length).toBeGreaterThan(0)
    expect(checkDesign(design).filter(isDamage)).toEqual([])
    expect(ids(design)).not.toContain('n7_2')
    expect(design.color).toBe('#b5651d')
    expect(design.ties).toEqual(['n1_3'])
    expect(keys(design)).toEqual(expect.arrayContaining([edgeKey('d0', 'n1_3'), edgeKey('d2', 'n1_3'), edgeKey('d2', 'd4'), edgeKey('d4', 'd6')]))
    expect(JSON.stringify(d)).toBe(snap)
    expect(engineRun(design, 'bus').outcome).not.toBe('invalid')
  })
  it('학생이 만든 미완성 상태(연결 안 된 점)는 정규화가 지우지 않는다', () => {
    const d = sketch([3, 3, 5, 4])
    expect(looseNodes(d).sort()).toEqual(['n3_3', 'n5_4'])
    expect(normalizeDesign(d).fixes).toEqual([])
    expect(normalizeDesign(d).design).toEqual(d)
  })
})

describe('재료 150m 경계', () => {
  it('기본 도로는 38m(옆면 12m×2 + 가로보 14m)', () => {
    const m = materialInfo(initialDesign())
    expect(m).toMatchObject({ total: 38, side: 12, fixed: 14, members: 6, extra: 0, remaining: 112, over: 0, overflow: [] })
  })
  it('정확히 150m는 한도 안, 넘는 순간 한도 초과', () => {
    const d = exact150()
    expect(materialOf(d)).toBe(MATERIAL_LIMIT_M)
    expect(overLimit(d)).toBe(false)
    expect(materialInfo(d)).toMatchObject({ total: 150, remaining: 0, over: 0, overflow: [], ties: 9, tieM: 18 })
    d.nodes.push({ id: 'n6_4', x: 6, y: 4 })
    d.edges.push({ a: 'n6_4', b: 'n6_5' })
    const m = materialInfo(d)
    expect(overLimit(d)).toBe(true)
    expect(m).toMatchObject({ total: 152, over: 2, cutSide: 1, remaining: -2 })
    expect(m.overflow).toEqual(['tie:n12_5'])
  })
  it('중복·도로 점·없는 점 가로 연결은 재료에 세지 않는다', () => {
    const d = exact150()
    d.ties = [...d.ties, 'n1_5', 'd2', 'ghost']
    expect(materialOf(d)).toBe(150)
    expect(materialInfo(d).ties).toBe(9)
  })
  it('부재만으로 넘으면 넘게 만든 부재부터 표시한다', () => {
    let d = initialDesign()
    for (const x of [0, 2, 4, 6, 8, 10, 12]) d = addMember(d, P(x, 0), P(x, 5)).design
    for (const [a, b] of [[0, 2], [2, 4], [4, 6], [6, 8], [8, 10], [10, 12]]) d = addMember(d, P(a, 5), P(b, 5)).design
    d = addMember(d, P(0, 0), P(2, 5)).design
    d = addMember(d, P(2, 0), P(4, 5)).design
    const m = materialInfo(d)
    expect(m.total).toBeGreaterThan(150)
    expect(m.overflow.length).toBeGreaterThan(0)
    expect(m.overflow[m.overflow.length - 1]).toBe(edgeKey('d2', 'n4_5'))
  })
})

describe('시작 도면 우선순위', () => {
  const lab = sketch([0, 0, 1, 3])
  const idea = warren()
  it('4차시: lab → 선택안 → 기본 도로, 항상 깊은 복사', () => {
    const s = startLab({ lab, ideas: [idea], strategy: '' })
    expect(s.source).toBe('lab')
    s.design.nodes[0].x = 99
    expect(lab.nodes[0].x).toBe(0)
    expect(startLab({ ideas: [idea], strategy: '' }).source).toBe('idea')
    expect(startLab({ ideas: [idea, lab], strategy: '' }).source).toBe('base')
    expect(startLab({ ideas: [idea, lab], strategy: '삼각형이 많은 안' }).design).toEqual(idea)
    expect(chosenIdea({ ideas: [], strategy: 'x' })).toBeUndefined()
  })
  it('5차시: draft → lab(불안정 포함) → labRun → 선택안 → 기본 도로', () => {
    const labRun = engineRun(warren(), 'bus')
    const draft = sketch([2, 0, 3, 2])
    const r = { draft, lab, labRun, ideas: [idea], strategy: '' }
    expect(startDrive(r).source).toBe('draft')
    expect(startDrive({ ...r, draft: undefined }).source).toBe('lab')
    expect(engineRun(lab, 'bus').outcome).toBe('unstable')
    expect(startDrive({ ...r, draft: undefined, lab: undefined }).source).toBe('labRun')
    expect(startDrive({ ...r, draft: undefined, lab: undefined, labRun: undefined }).source).toBe('idea')
    expect(startDrive({ ideas: [], strategy: '' }).source).toBe('base')
  })
  it('손상된 draft는 백업하고 다음 후보로, 고칠 수 있는 lab은 정규화하고 백업한다', () => {
    const broken = { nodes: 'oops' }
    const dupLab = cloneDesign(lab)
    dupLab.edges.push({ a: 'n1_3', b: 'd0' })
    const s = startDrive({ draft: broken, lab: dupLab, ideas: [], strategy: '' })
    expect(s.source).toBe('lab')
    expect(s.skipped).toEqual(['draft'])
    expect(s.backups.map((b) => b.from)).toEqual(['draft', 'lab'])
    expect(s.backups[0].raw).toBe(JSON.stringify(broken))
    expect(s.fixes.map((f) => f.code)).toEqual(['dupEdge'])
    expect(s.design.edges.length).toBe(lab.edges.length)
  })
})

describe('옛 기록 복원', () => {
  it('없는 필드는 기본값으로, 손상된 선택 필드는 버리고 알린다', () => {
    const old = { problem: '다리가 끊겼어요', vehicle: 'ambulance', ideas: [warren()], notes: { 5: '바꿀 위치: 가운데' }, draft: { nodes: 1 }, history: [{}] }
    const { record, filled } = withDefaults(old)
    expect(record.problem).toBe('다리가 끊겼어요')
    expect(record.vehicle).toBe('ambulance')
    expect(record.ideas).toHaveLength(1)
    expect(record.notes[5]).toBe('바꿀 위치: 가운데')
    expect(record.draft).toBeUndefined()
    expect(record.history).toBeUndefined()
    expect(record.criteria).toEqual([])
    expect(filled).toEqual(expect.arrayContaining(['criteria', 'draft(손상)', 'history(손상)']))
    expect(withDefaults('x')).toEqual({ record: emptyRecord(), filled: ['전체'] })
  })
  it('화면이 다시 쓸 필드 중 읽지 못한 원본만 보관 대상으로 고른다', () => {
    const run = engineRun(warren(), 'ambulance')
    const old = { vehicle: 'plane', first: { id: 1 }, history: [run, {}], last: run, notes: { 4: '처진 곳: x=6', 5: 7 }, plan: '가운데 보강' }
    const lost = lostBackups(old)
    expect(lost.map((b) => b.from)).toEqual(['first', 'history', 'vehicle', 'notes'])
    expect(lost[0].raw).toBe(JSON.stringify({ id: 1 }))
    expect(lostBackups(old, L4_KEPT).map((b) => b.from)).toEqual(['notes'])
    expect(lostBackups({ vehicle: null, last: run, plan: '' })).toEqual([])
    expect(lostBackups('x')).toEqual([])
  })
})

describe('5차시 기록 규칙', () => {
  const run = (d: Design, v: Vehicle): Run => engineRun(d, v)
  const stable = warren()
  const better = cloneDesign(stable)
  better.nodes.push({ id: 'n6_5', x: 6, y: 5 })
  better.edges.push({ a: 'n5_3', b: 'n6_5' }, { a: 'n6_5', b: 'n7_3' })

  it('실패한 첫 시도는 history에만, 첫 정상 계산이 first, 이후 정상 재실험이 last', () => {
    let rec: { vehicle: Vehicle | null; history?: Run[]; first?: Run; last?: Run } = { vehicle: 'ambulance' }
    const bad = run(initialDesign(), 'ambulance')
    expect(stateOf(bad)).toBe('unstable')
    let p = drivePatch(rec, bad)
    expect(p).toEqual({ history: [bad] })
    rec = { ...rec, ...p }
    p = drivePatch(rec, run(stable, 'ambulance'))
    expect(p.first?.design).toEqual(stable)
    rec = { ...rec, ...p }
    const firstId = rec.first?.id
    p = drivePatch(rec, run(better, 'ambulance'))
    expect(p.first).toBeUndefined()
    expect(p.last?.design).toEqual(better)
    rec = { ...rec, ...p }
    expect(rec.first?.id).toBe(firstId)
    expect(rec.history).toHaveLength(3)
    expect(firstAttempt(rec)?.outcome).toBe('unstable')
    for (const k of Object.keys(p)) expect(['history', 'first', 'last']).toContain(k)
  })
  it('다른 차량 탐색과 재료 한도 초과는 first/last를 바꾸지 않고, 목표 차량은 first 차량으로 고정된다', () => {
    const first = run(stable, 'ambulance')
    const rec: { vehicle: Vehicle | null; history: Run[]; first: Run } = { vehicle: 'ambulance', history: [], first }
    expect(drivePatch(rec, run(better, 'truck'))).toEqual({ history: [run(better, 'truck')] })
    const heavy = cloneDesign(stable)
    heavy.edges.push({ a: 'd0', b: 'n3_3' })
    heavy.ties = ['n1_3', 'n3_3', 'n5_3', 'n7_3', 'n9_3', 'n11_3']
    const lim = run(heavy, 'ambulance')
    expect(lim.outcome).toBe('limit')
    expect(lim.profile).toHaveLength(7)
    expect(drivePatch({ vehicle: 'ambulance' }, lim)).toEqual({ history: [lim] })
    expect(targetOf({ vehicle: 'truck', first })).toBe('ambulance')
  })
  it('같은 결과를 연달아 넣으면 한 번만 남는다', () => {
    const r = run(stable, 'bus')
    expect(appendAttempt(appendAttempt([], r), r)).toHaveLength(1)
  })
  it('4차시 패치는 lab과 labRun만, 깊은 복사로', () => {
    const r = run(stable, 'bus')
    const p = labPatch(stable, r)
    expect(Object.keys(p).sort()).toEqual(['lab', 'labRun'])
    p.lab.nodes[0].x = 5
    expect(stable.nodes[0].x).toBe(0)
  })
})

describe('비교', () => {
  const a = warren()
  it('색만 바꾸면 구조 변화로 세지 않고, 같은 좌표의 다른 ID도 같은 부재로 본다', () => {
    const b = cloneDesign(a)
    b.color = '#3366ff'
    expect(diffDesign(a, b)).toMatchObject({ count: 0, color: true })
    const c = cloneDesign(a)
    c.nodes = c.nodes.map((n) => (n.id === 'n1_3' ? { ...n, id: 'top1' } : n))
    c.edges = c.edges.map((e) => ({ a: e.a === 'n1_3' ? 'top1' : e.a, b: e.b === 'n1_3' ? 'top1' : e.b }))
    expect(diffDesign(a, c).count).toBe(0)
  })
  it('차량이 다르면 공정 비교가 아니고, 구조만 다르면 공정 비교다', () => {
    const b = cloneDesign(a)
    b.nodes.push({ id: 'n6_5', x: 6, y: 5 })
    b.edges.push({ a: 'n5_3', b: 'n6_5' }, { a: 'n6_5', b: 'n7_3' })
    const v = compareVerdict(engineRun(a, 'bus'), engineRun(a, 'truck'))
    expect(v.factors).toEqual(['vehicle', 'load'])
    expect(v.fair).toBe(false)
    expect(v.many).toBe(true)
    const s = compareVerdict(engineRun(a, 'bus'), engineRun(b, 'bus'))
    expect(s).toMatchObject({ factors: ['structure'], fair: true, many: false })
    const other = { ...engineRun(b, 'bus'), model: 'other-model' }
    expect(factorDiff(engineRun(a, 'bus'), other)).toEqual(['model', 'structure'])
    expect(factorDiff(engineRun(a, 'bus'), engineRun(a, 'bus'), 1, 2)).toEqual(['scale'])
    const sum = changeSummary(engineRun(a, 'bus'), engineRun(b, 'bus'))
    expect(sum.diff?.added).toHaveLength(2)
    expect(sum.text).toContain('부재 추가 2개')
    expect(changeSummary(engineRun(a, 'bus')).text).toContain('재실험')
  })
})

describe('세부 입력 묶음(notes·plan)', () => {
  const rec = (n5?: string, extra: Partial<Record6> = {}): Record6 => ({ ...emptyRecord(), notes: n5 === undefined ? {} : { 5: n5 }, ...extra })

  it('app/lessons와 같은 ■ 형식으로 쓰고, 모르는 이름과 순서를 보존한다', () => {
    const old = '■ 설계 담당\n민지\n■ 처진 곳\nx=4\n■ 판단\n보류'
    const next = setNoteFields(old, [[NOTE.pick, pickText(6)]])
    expect(next).toBe('■ 설계 담당\n민지\n■ 처진 곳\nx=6\n■ 판단\n보류')
    expect(readPick(next)).toBe(6)
    expect(readPick('■ 처진 곳\nx=7')).toBeNull()
    expect(noteField(setNoteFields(next, [[NOTE.pick, '']]), NOTE.pick)).toBe('')
    expect(parseNote(setNoteFields(undefined, [['메모', '첫 줄\n■ 가짜 이름']])).fields).toEqual([['메모', '첫 줄\n• 가짜 이름']])
  })

  it('4차시 plan은 ■ 바꿀 위치/예상 효과로 쓰고 이름표 없는 옛 글을 옮긴다', () => {
    const t = writePlan4(undefined, { where: '가운데 위쪽', effect: '처짐이 줄어\n들 것 같아요' })
    expect(parseNote(t).fields).toEqual([[NOTE.where, '가운데 위쪽'], [NOTE.effect, '처짐이 줄어\n들 것 같아요']])
    expect(readPlan4(t)).toEqual({ where: '가운데 위쪽', effect: '처짐이 줄어\n들 것 같아요' })
    expect(readPlan4('예전 메모')).toEqual({ where: '예전 메모', effect: '' })
    expect(writePlan4('예전 메모', { where: '예전 메모 고침', effect: '' })).toBe(`■ ${NOTE.where}\n예전 메모 고침`)
  })

  it('5차시 계획은 notes[5]에만 쓰고 4차시 plan·interpretation을 건드리지 않는다', () => {
    const r = rec('■ 도로 색\n#56636e', { plan: '■ 바꿀 위치\n4차시 계획', interpretation: '4차시 해석' })
    const p = notes5Patch(r, [[NOTE.where, 'x=6 위'], [NOTE.effect, '덜 처짐']])
    expect(Object.keys(p)).toEqual(['notes'])
    const next = { ...r, ...p }
    expect(readPlan5(next)).toEqual({ where: 'x=6 위', effect: '덜 처짐' })
    expect(noteField(next.notes[5], NOTE.road)).toBe('#56636e')
    expect(next.plan).toBe('■ 바꿀 위치\n4차시 계획')
  })

  it('옛 5차시 메모 형식을 복원한다', () => {
    expect(readPlan5(rec('바꿀 위치: 가운데\n예상 효과: 덜 처짐'))).toEqual({ where: '가운데', effect: '덜 처짐' })
    expect(readPlan5(rec('대각선을 더 넣을래요'))).toEqual({ where: '대각선을 더 넣을래요', effect: '' })
    expect(readPlan5(rec('가운데가 많이 처졌다', { driveInterpretation: '가운데가 많이 처졌다' }))).toEqual({ where: '', effect: '' })
    expect(readPlan5(rec(undefined))).toEqual({ where: '', effect: '' })
    const migrated = { ...rec('대각선을 더 넣을래요'), ...notes5Patch(rec('대각선을 더 넣을래요'), [[NOTE.where, '대각선을 더 넣을래요'], [NOTE.effect, '덜 처짐']]) }
    expect(migrated.notes[5]).toBe(`■ ${NOTE.where}\n대각선을 더 넣을래요\n■ ${NOTE.effect}\n덜 처짐`)
  })

  it('최종 이유는 justification(평문)에 쓰고 6차시 ■ 묶음이 있으면 덮어쓰지 않는다', () => {
    const r = rec(undefined)
    const p = reasonPatch(r, '가운데 대각선을 넣어서')
    expect(p.justification).toBe('가운데 대각선을 넣어서')
    expect(readReason({ ...r, ...p })).toBe('가운데 대각선을 넣어서')
    const l6 = rec(undefined, { justification: '■ 기준1 판정\n충족' })
    const q = reasonPatch(l6, '이유')
    expect(q.justification).toBeUndefined()
    expect(readReason({ ...l6, ...q })).toBe('이유')
    expect(readReason(rec(undefined, { justification: '옛 화면에서 쓴 이유' }))).toBe('옛 화면에서 쓴 이유')
  })
})
