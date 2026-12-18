import { describe, expect, it } from 'vitest'
import type { Design, Lesson, Record6, Run } from '../shared/contract'
import { emptyRecord, initialDesign } from '../shared/defaults'
import { run as engineRun } from '../shared/engine'
import { warren } from '../shared/fixtures'
import { LESSON_PHASES } from '../town/config'
import {
  addBackups, chooseTarget, createGateway, deformFactor, DEFAULT_ROAD, DISPLAY, enterDrive, evidenceGaps, L4_STEPS, L5_STEPS,
  peakXs, phaseSteps, readExtras, recordDrive, recordLab, roadColorOf, splitHistory, stampColor, staleAgainst, stepForPhase, writeModeOf,
  type DriveTexts, type StepDef,
} from './flow'
import { addMember, cloneDesign, firstAttempt, keyOfEdge, removeMember, setNoteFields, type Backup } from './model'
import { localRun } from './solver'

const rec = (p: Partial<Record6> = {}): Record6 => ({ ...emptyRecord(), ...p })
/** 대각선이 없는 사각 틀: 흔들려 계산 불가(unstable). */
function square(): Design {
  let d = initialDesign()
  for (const [a, b] of [[[0, 0], [0, 3]], [[0, 3], [12, 3]], [[12, 3], [12, 0]]]) {
    const r = addMember(d, { x: a[0], y: a[1] }, { x: b[0], y: b[1] })
    if (!r.changed) throw new Error(r.text)
    d = r.design
  }
  return d
}
/** warren 가운데에 세로 부재를 더한 개선안(윗줄 n5_3–n7_3이 n6_3에서 나뉜다). */
function improved(): Design {
  const r = addMember(warren(), { x: 6, y: 0 }, { x: 6, y: 3 })
  if (!r.changed) throw new Error(r.text)
  return r.design
}
const FULL: DriveTexts = { prediction: '가운데가 처질 것', interpretation: 'x=6이 가장 처짐', where: '가운데 아래', effect: '처짐 감소', reason: '부재 추가 후 처짐 감소' }

describe('단계와 교사 신호', () => {
  it('모든 단계는 호스트 단계 ID만 쓰고, 호스트의 모든 단계로 이동할 수 있다', () => {
    const pairs: [StepDef<string>[], Lesson][] = [[L4_STEPS, 4], [L5_STEPS, 5]]
    for (const [steps, lesson] of pairs) {
      const host = LESSON_PHASES[lesson]
      for (const s of steps) expect(host).toContain(s.phase)
      for (const p of host) expect(stepForPhase(steps, p)).not.toBeNull()
    }
  })
  it('45분 시간표를 지킨다(4차시 5/12/5/15/5/3, 5차시 3/10/5/7/13/7)', () => {
    expect(L4_STEPS.map((s) => s.min)).toEqual([5, 12, 5, 15, 5, 3])
    const sum = (ids: string[]) => L5_STEPS.filter((s) => ids.includes(s.id)).reduce((t, s) => t + s.min, 0)
    expect([sum(['prep']), sum(['draw', 'connect', 'create']), sum(['drive']), sum(['interpret']), sum(['improve']), sum(['compare'])]).toEqual([3, 10, 5, 7, 13, 7])
  })
  it('신호가 바뀌면 그 단계의 첫 활동으로, 모르는 신호는 무시', () => {
    expect(stepForPhase(L4_STEPS, 'L4:test')).toBe('test')
    expect(stepForPhase(L4_STEPS, 'L4:compare')).toBe('interpret')
    expect(stepForPhase(L5_STEPS, 'L5:improve')).toBe('improve')
    expect(stepForPhase(L5_STEPS, 'L9:x')).toBeNull()
  })
  it('교사 화면은 같은 신호의 활동을 묶어 호스트 단계 ID 순서대로 45분을 보여 준다', () => {
    const pairs: [StepDef<string>[], Lesson][] = [[L4_STEPS, 4], [L5_STEPS, 5]]
    for (const [steps, lesson] of pairs) {
      const merged = phaseSteps(steps)
      expect(merged.map((d) => d.id)).toEqual(LESSON_PHASES[lesson])
      expect(merged.reduce((t, d) => t + d.min, 0)).toBe(45)
    }
    expect(phaseSteps(L4_STEPS).map((d) => d.label)).toEqual(['도입·설계', '발표', '공동 실험', '해석·구조대·개선 계획'])
  })
})

describe('저장 경로(관문)', () => {
  it('역할·모드별 저장 경로', () => {
    expect(writeModeOf('student', 'class')).toBe('host')
    expect(writeModeOf('student', 'free')).toBe('host')
    expect(writeModeOf('student', 'preview')).toBe('sandbox')
    expect(writeModeOf('teacher', 'class')).toBe('readonly')
    expect(writeModeOf('teacher', 'free')).toBe('sandbox')
    expect(writeModeOf('teacher', 'guided')).toBe('sandbox')
  })

  it('교사 임시 시연은 학급 기록을 바꾸지 않고, 호스트 갱신에도 시연 사본을 지킨다', () => {
    const writes: Partial<Record6>[] = []
    const original = rec({ bridgeName: '원래 이름' })
    const gw = createGateway('sandbox', original, (p) => writes.push(p))
    expect(gw.patch({ bridgeName: '시연 이름' })).toBe(true)
    expect(gw.get().bridgeName).toBe('시연 이름')
    gw.sync(rec({ bridgeName: '다른 학생 저장' }))
    expect(gw.get().bridgeName).toBe('시연 이름')
    expect(writes).toEqual([])
    expect(original.bridgeName).toBe('원래 이름')
  })

  it('수업 중 교사 화면은 읽기 전용이다', () => {
    const writes: Partial<Record6>[] = []
    const gw = createGateway('readonly', rec(), (p) => writes.push(p))
    expect(gw.patch({ bridgeName: 'x' })).toBe(false)
    expect(gw.get().bridgeName).toBeUndefined()
    gw.sync(rec({ bridgeName: '학생 저장' }))
    expect(gw.get().bridgeName).toBe('학생 저장')
    expect(writes).toEqual([])
  })

  it('연달아 기록해도 앞 기록을 덮지 않는다(get은 보낸 패치까지 반영)', () => {
    const writes: Partial<Record6>[] = []
    const gw = createGateway('host', rec({ vehicle: 'bus' }), (p) => writes.push(p))
    const d1 = warren(), d2 = improved()
    gw.patch(recordDrive(gw.get(), engineRun(d1, 'bus'), d1))
    gw.patch(recordDrive(gw.get(), engineRun(d2, 'bus'), d2))
    expect(gw.get().history?.length).toBe(2)
    expect(gw.get().first?.id).toBe(engineRun(d1, 'bus').id)
    expect(gw.get().last?.id).toBe(engineRun(d2, 'bus').id)
    expect(writes.length).toBe(2)
    expect(writes[1].history?.length).toBe(2)
  })

  it('저장 실패: 화면 값은 지키고 실패한 내용은 모아 다시 보낸다', () => {
    let down = true
    const host: Partial<Record6>[] = []
    const gw = createGateway('host', rec(), (p) => {
      if (down) throw new Error('저장 공간이 가득 찼어요')
      host.push(p)
    })
    let notified = 0
    gw.subscribe(() => { notified++ })
    expect(gw.patch({ bridgeName: '새싹 다리' })).toBe(false)
    expect(gw.patch({ drivePrediction: '가운데가 처짐' })).toBe(false)
    expect(gw.error()).toBe('저장 공간이 가득 찼어요')
    expect(gw.pending()).toEqual({ bridgeName: '새싹 다리', drivePrediction: '가운데가 처짐' })
    // 호스트는 실패하면 되돌린 기록을 다시 내려보낸다. 못 보낸 내용은 그 위에 남는다.
    gw.sync(rec())
    expect(gw.get().bridgeName).toBe('새싹 다리')
    down = false
    expect(gw.retry()).toBe(true)
    expect(host).toEqual([{ bridgeName: '새싹 다리', drivePrediction: '가운데가 처짐' }])
    expect(gw.pending()).toBeNull()
    expect(gw.error()).toBeNull()
    expect(notified).toBeGreaterThanOrEqual(4)
  })
})

describe('5차시 진입', () => {
  it('최초 진입만 draft를 깊은 복사로 저장하고 4차시 기록은 그대로 둔다', () => {
    const lab = warren()
    const r = rec({ lab, labRun: engineRun(lab, 'bus') })
    const e = enterDrive(r)
    expect(e.start.source).toBe('lab')
    expect(e.corrupt).toBe(false)
    expect(Object.keys(e.patch ?? {})).toEqual(['draft'])
    const draft = e.patch?.draft
    if (!draft) throw new Error('draft 없음')
    draft.nodes[0].x = 5
    e.start.design.edges.pop()
    expect(r.lab).toEqual(warren())
  })

  it('다시 들어오면(draft 있음) 저장하지 않고 이어서 쓴다', () => {
    const draft = improved()
    const e = enterDrive(rec({ draft, lab: warren() }))
    expect(e.patch).toBeNull()
    expect(e.start.source).toBe('draft')
    expect(e.start.design.edges.map(keyOfEdge).sort()).toEqual(draft.edges.map(keyOfEdge).sort())
  })

  it('불안정한 4차시 설계도 그대로 가져온다', () => {
    const e = enterDrive(rec({ lab: square() }))
    expect(e.start.source).toBe('lab')
    expect(e.start.design.edges.length).toBe(square().edges.length)
  })

  it('손상된 draft는 덮어쓰지 않고 손상으로 알리며 원본을 백업 목록에 둔다', () => {
    const broken = { nodes: 'oops', edges: [] }
    const e = enterDrive({ draft: broken, lab: warren() })
    expect(e.patch).toBeNull()
    expect(e.corrupt).toBe(true)
    expect(e.start.source).toBe('lab')
    expect(e.start.backups[0]).toMatchObject({ from: 'draft', raw: JSON.stringify(broken) })
  })

  it('고칠 수 있는 draft(중복 부재)도 손상으로 알리고 정리본을 보여 준다', () => {
    const d = warren()
    d.edges.push({ ...d.edges[d.edges.length - 1] })
    const e = enterDrive(rec({ draft: d }))
    expect(e.corrupt).toBe(true)
    expect(e.patch).toBeNull()
    expect(e.start.design.edges.length).toBe(warren().edges.length)
  })
})

describe('주행 기록', () => {
  it('실패 후 회복: 실패 시도도 남고 first는 첫 정상 계산, 첫 시도는 따로 보인다', () => {
    let r = rec({ vehicle: 'bus' })
    const bad = square(), good = warren()
    r = { ...r, ...recordDrive(r, engineRun(bad, 'bus'), bad) }
    expect(r.first).toBeUndefined()
    r = { ...r, ...recordDrive(r, engineRun(good, 'bus'), good) }
    expect(r.history?.map((h) => h.outcome)).toEqual(['unstable', 'compare'])
    expect(r.first?.outcome).toBe('compare')
    expect(firstAttempt(r)?.outcome).toBe('unstable')
  })

  it('first는 그 뒤 기록으로 바뀌지 않는다', () => {
    let r = rec({ vehicle: 'bus' })
    const a = warren(), b = improved()
    r = { ...r, ...recordDrive(r, engineRun(a, 'bus'), a) }
    const frozen = structuredClone(r.first)
    r = { ...r, ...recordDrive(r, engineRun(b, 'bus'), b) }
    expect(r.first).toEqual(frozen)
    expect(r.last?.design.edges.length).toBe(b.edges.length)
  })

  it('목표가 아닌 차량은 탐색으로만 남고 비교 자료(first·last)에 섞이지 않는다', () => {
    let r = rec({ vehicle: 'bus' })
    const d = warren()
    r = { ...r, ...recordDrive(r, engineRun(d, 'truck'), d) }
    expect(r.first).toBeUndefined()
    r = { ...r, ...recordDrive(r, engineRun(d, 'bus'), d) }
    r = { ...r, ...recordDrive(r, engineRun(improved(), 'ambulance'), improved()) }
    expect(r.last).toBeUndefined()
    const s = splitHistory(r)
    expect(s.target.map((h) => h.vehicle)).toEqual(['bus'])
    expect(s.explore.map((h) => h.vehicle)).toEqual(['truck', 'ambulance'])
  })

  it('주행 기록은 4차시 필드와 2차시 차량을 쓰지 않는다', () => {
    const d = warren()
    const p = recordDrive(rec({ vehicle: 'bus' }), engineRun(d, 'bus'), d)
    expect(Object.keys(p).sort()).toEqual(['first', 'history'])
  })

  it('목표 차량은 비어 있을 때만 정한다', () => {
    expect(chooseTarget(rec(), 'truck')).toEqual({ vehicle: 'truck' })
    expect(chooseTarget(rec({ vehicle: 'bus' }), 'truck')).toBeNull()
    const d = warren()
    expect(chooseTarget(rec({ first: engineRun(d, 'ambulance') }), 'truck')).toBeNull()
  })

  it('엔진 캐시가 돌려준 예전 색을 기록 직전 현재 색으로 맞춘다(구조·값은 그대로)', () => {
    const d = warren()
    d.ties = ['n7_3']
    engineRun({ ...cloneDesign(d), color: '#111111' }, 'bus')
    const cached: Run = engineRun({ ...cloneDesign(d), color: '#22675b' }, 'bus')
    expect(cached.design.color).toBe('#111111')
    const s = stampColor(cached, { ...cloneDesign(d), color: '#22675b' })
    expect(s.design.color).toBe('#22675b')
    expect(s.profile).toEqual(cached.profile)
    const plain = stampColor(cached, d)
    expect('color' in plain.design).toBe(false)
  })

  it('4차시 공동 실험은 lab·labRun만 쓰고 시도를 모두 남긴다', () => {
    const a = square(), b = warren()
    const r1 = recordLab(a, engineRun(a, 'bus'), undefined)
    const r2 = recordLab(b, engineRun(b, 'bus'), r1.attempts)
    expect(Object.keys(r2.patch).sort()).toEqual(['lab', 'labRun'])
    expect(r2.attempts.map((x) => x.outcome)).toEqual(['unstable', 'compare'])
    b.edges.pop()
    expect(r2.patch.lab.edges.length).toBe(warren().edges.length)
  })
})

describe('근거 점검과 표시', () => {
  it('부족한 근거를 모두 알려 주되 다 채우면 없다', () => {
    expect(evidenceGaps(rec(), { prediction: '', interpretation: '', where: '', effect: '', reason: '' }).length).toBe(5)
    const a = engineRun(warren(), 'bus'), b = engineRun(improved(), 'bus')
    expect(evidenceGaps({ first: a, last: b }, FULL)).toEqual([])
  })

  it('색만 바꾼 재실험과 모델이 다른 비교는 개선 근거로 보지 않는다', () => {
    const d = warren()
    const a = engineRun(d, 'bus')
    const colorOnly = engineRun({ ...cloneDesign(d), color: '#c45a4a' }, 'bus')
    expect(evidenceGaps({ first: a, last: colorOnly }, FULL)[0]).toContain('색만')
    const other = localRun(improved(), 'bus')
    expect(evidenceGaps({ first: a, last: other }, FULL).join(' ')).toContain('단정할 수 없어요')
  })

  it('최대 처짐 위치가 좌우 대칭으로 둘이면 둘 다 돌려준다', () => {
    const base = engineRun(warren(), 'bus')
    const twin: Run = { ...base, profile: [0, 2, 5, 4, 5 + 1e-9, 2, 0], peak: 5 + 1e-9, location: 8 }
    expect(peakXs(twin)).toEqual([4, 8])
    expect(peakXs(engineRun(square(), 'bus'))).toEqual([])
    const sym = engineRun(warren(), 'bus')
    expect(peakXs(sym)).toContain(sym.location)
  })

  it('표시 배율은 모두 같고, 범위를 넘으면 줄여서 보여 준다', () => {
    expect(deformFactor(10)).toEqual({ factor: DISPLAY.deform, clipped: false })
    expect(deformFactor(null).clipped).toBe(false)
    const big = deformFactor(DISPLAY.chartMax * 2)
    expect(big.clipped).toBe(true)
    expect(big.factor).toBeCloseTo(DISPLAY.deform / 2)
  })

  it('설계가 마지막 실험 뒤 바뀌었는지(색 제외)', () => {
    const d = warren()
    const r = engineRun(d, 'bus')
    expect(staleAgainst({ ...cloneDesign(d), color: '#3d6f99' }, r)).toBe(false)
    const cut = removeMember(d, keyOfEdge(d.edges[d.edges.length - 1]))
    expect(staleAgainst(cut.design, r)).toBe(true)
    expect(staleAgainst(d, null)).toBe(false)
  })

  it('도로 색은 notes[5]에서 읽고 잘못된 값은 기본색', () => {
    expect(roadColorOf(setNoteFields('', [['도로 색', '#7b6a58']]))).toBe('#7b6a58')
    expect(roadColorOf('■ 도로 색\nred')).toBe(DEFAULT_ROAD)
    expect(roadColorOf(undefined)).toBe(DEFAULT_ROAD)
  })

  it('보조 저장(extras)은 검사해 읽고 백업은 중복 없이 쌓는다', () => {
    const run = engineRun(warren(), 'bus')
    const x = readExtras({ v: 1, lab4Runs: [run, { id: 3 }], backups: [{ from: 'draft', raw: '{}', reason: 'r' }, { from: 'history', raw: '[{}]', reason: 'r' }, { from: 'x' }] })
    expect(x.lab4Runs?.length).toBe(1)
    expect(x.backups?.map((b) => b.from)).toEqual(['draft', 'history'])
    expect(readExtras('garbage')).toEqual({ v: 1 })
    const b: Backup = { from: 'lab', raw: '[]', reason: '손상' }
    expect(addBackups([b], [b, { ...b, raw: '{}' }]).length).toBe(2)
  })
})
