import { describe, expect, it } from 'vitest'
import type { Record6, Run } from '../shared/contract'
import { run as engineRun } from '../shared/engine'
import { addEdge, pickDraft, pointId } from '../drive/logic'
import { demoRecord } from '../town/demo'
import { retest } from '../inquiry-hub/retest'
import { NOTE, notes5Patch, readPlan5, readReason, reasonPatch } from '../bridge-studio/model'
import { composeGoals, goalsFrom } from '../lessons/model'
import {
  confirmPatch, EXAMPLE_LIMITS, exampleFill, figures, installState, mirrorOf, proposalConfirmed, readiness, statementPatch,
  trialOf, unconfirm, workshopSeed, workStarted, needItems,
} from './model'

const PT = (x: number, y: number) => ({ id: pointId(x, y), x, y })
const base = () => demoRecord(8)
const withExample = (rec: Record6 = base()): Record6 => {
  const r = exampleFill(rec)
  if (!r.ok) throw new Error(r.reason)
  return { ...rec, ...r.patch }
}
const clone = (r: Run, over: Partial<Run>): Run => ({ ...structuredClone(r), ...over })
const proposalReady = (rec: Record6): Record6 => {
  const goals = goalsFrom(rec).map((g) => ({ ...g, level: '충족' as const, evidence: '실험 숫자로 확인했어요.' }))
  return { ...rec, justification: composeGoals(goals), sdg: '11.2', limits: EXAMPLE_LIMITS, ...statementPatch(rec, '우리 모둠은 병원에 가는 어르신을 위해 이 길을 제안합니다.') }
}

describe('발표 예시(exampleFill)', () => {
  it('엔진이 계산한 두 실험으로 채우고, 처짐은 줄고 재료는 한도 안에 있다', () => {
    const rec = withExample()
    const { first, final } = trialOf(rec)
    expect(first && final).toBeTruthy()
    expect(first!.vehicle).toBe('ambulance')
    expect(final!.peak!).toBeLessThan(first!.peak!)
    expect(final!.material).toBeLessThanOrEqual(150)
    // 회귀 확인용 기준값(앱 코드에는 들어 있지 않다)
    expect(first!.peak!).toBeCloseTo(11.19, 1)
    expect(final!.peak!).toBeCloseTo(10.32, 1)
    expect(first!.material).toBeCloseTo(133.9, 1)
    expect(final!.material).toBeCloseTo(142.4, 1)
    expect(engineRun(first!.design, 'ambulance').id).toBe(first!.id)
  })

  it('결정이나 평가는 만들지 않고, 학생이 쓴 글은 지킨 채 빈 칸만 채운다', () => {
    const rec = { ...base(), drivePrediction: '오른쪽이 처질 것 같아요.' }
    const r = exampleFill(rec)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.patch.decisions).toBeUndefined()
    expect(r.patch.drivePrediction).toBe('오른쪽이 처질 것 같아요.')
    expect(r.patch.driveInterpretation).toContain('가장 많이 처졌어요')
  })

  it('이미 실험 기록이 있거나 작업 중인 설계가 있으면 덮어쓰지 않는다', () => {
    const done = withExample()
    expect(exampleFill(done).ok).toBe(false)
    const seed = pickDraft({ ...base(), draft: undefined }).draft
    const edited = { ...base(), draft: addEdge(structuredClone(seed), PT(1, 3), PT(6, 0)) }
    const r = exampleFill(edited)
    expect(r.ok).toBe(false)
  })

  it('인애의 BridgeStudio 형식과 E단계 호환 형식에 같은 계획·이유를 쓴다', () => {
    const rec = withExample()
    expect(readPlan5(rec).where).not.toBe('')
    expect(rec.drivePlan).toContain(readPlan5(rec).where)
    expect(readReason(rec)).not.toBe('')
    expect(rec.driveJustification).toBe(readReason(rec))
    expect(rec.completed).toContain(5)
  })
})

describe('최종 설계(trialOf)', () => {
  const rec = withExample()
  const mine = trialOf(rec).final!

  it('가정 재탐구는 history에만 붙여도 last를 덮어써도 최종 설계로 치지 않는다', () => {
    const r = retest(rec, 'taller')
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const historyOnly = trialOf({ ...rec, history: r.record.history })
    expect(historyOnly.final!.id).toBe(mine.id)
    expect(historyOnly.retests.map((x) => x.id)).toContain(r.runId)
    const overwritten = trialOf({ ...rec, history: r.record.history, last: r.record.last })
    expect(overwritten.final!.id).toBe(mine.id)
  })

  it('가정 재탐구를 두 번 이어도 학생이 고친 설계가 최종으로 남는다', () => {
    const one = retest(rec, 'taller')
    if (!one.ok) throw new Error(one.reason)
    const mid = { ...rec, ...one.record }
    const two = retest(mid, 'no-diagonals')
    expect(two.ok).toBe(true)
    if (!two.ok) return
    expect(trialOf({ ...rec, ...two.record }).final!.id).toBe(mine.id)
  })

  it('4차시 버스 실험은 5차시 구급차 실험과 섞지 않는다', () => {
    const bus = engineRun(mine.design, 'bus')
    const t = trialOf({ ...rec, history: [...(rec.history ?? []), bus], last: bus })
    expect(t.final!.id).toBe(mine.id)
    expect(t.final!.vehicle).toBe('ambulance')
  })

  it('마지막 시도가 재료 한도를 넘으면 이유를 알려 주고 비교에 쓰지 않는다', () => {
    const over = clone(mine, { id: 'run-over', outcome: 'limit', material: 155 })
    const only = { ...rec, last: undefined, history: [rec.first!, over] }
    const t = trialOf(only)
    expect(t.final).toBeNull()
    expect(t.blocked?.id).toBe('run-over')
    expect(figures(t.first, t.final, t.blocked).status).toBe('failed')
    const inst = installState(only)
    expect(inst.state).toBe('preview')
    expect(inst.reason).toContain('150m')
  })
})

describe('마을에 놓인 다리(installState)', () => {
  it('실험 전에는 놓지 않고, 처음 실험만 있으면 미리보기다', () => {
    expect(installState(base()).state).toBe('none')
    const rec = withExample()
    const firstOnly = { ...rec, last: undefined, history: [rec.first!] }
    const s = installState(firstOnly)
    expect(s.state).toBe('preview')
    expect(s.reason).toContain('다시 실험')
  })

  it('기준을 채워도 5차시를 제출하기 전에는 미리보기, 제출하면 설치된다', () => {
    const rec = withExample()
    const pending = { ...rec, completed: rec.completed.filter((n) => n !== 5) }
    const a = installState(pending)
    expect(a.state).toBe('preview')
    expect(a.reason).toContain('제출')
    expect(installState(rec).state).toBe('installed')
  })

  it('처짐이 줄지 않았으면 설치하지 않는다', () => {
    const rec = withExample()
    const same = clone(rec.first!, { id: 'run-same' })
    const r = installState({ ...rec, last: same, history: [rec.first!, same] })
    expect(r.state).toBe('preview')
    expect(r.reason).toContain('줄어들지')
  })

  it('다른 차량으로만 다시 실험했다면 설치하지 않는다', () => {
    const rec = withExample()
    const bus = engineRun(rec.last!.design, 'bus')
    const r = installState({ ...rec, last: bus, history: [rec.first!, bus] })
    expect(r.state).toBe('preview')
  })
})

describe('두 실험의 숫자(figures)', () => {
  const rec = withExample()
  const t = trialOf(rec)

  it('같은 조건이면 처짐 변화와 남은 재료를 계산한다', () => {
    const f = figures(t.first, t.final)
    expect(f.status).toBe('ok')
    expect(f.peak.delta!).toBeLessThan(0)
    expect(f.peak.percent!).toBeLessThan(0)
    expect(f.material.left).toBeCloseTo(150 - t.final!.material, 5)
  })

  it('처음 처짐이 0이면 비율을 만들지 않는다', () => {
    const f = figures(clone(t.first!, { peak: 0 }), clone(t.final!, { peak: 0 }))
    expect(f.status).toBe('ok')
    expect(f.peak.percent).toBeNull()
  })

  it('실험 전·다시 실험 전·계산 불가·조건 다름을 구분하고 변화량을 만들지 않는다', () => {
    expect(figures(null, null).status).toBe('none')
    expect(figures(t.first, null).status).toBe('waiting')
    const failed = figures(t.first, clone(t.final!, { outcome: 'unstable', peak: null, location: null, profile: [] }))
    expect(failed.status).toBe('failed')
    expect(failed.peak.delta).toBeNull()
    const other = figures(t.first, engineRun(t.final!.design, 'truck'))
    expect(other.status).toBe('unfair')
    expect(other.peak.delta).toBeNull()
  })
})

describe('기록 호환(mirrorOf)', () => {
  it('BridgeStudio가 쓴 계획과 이유를 E단계 필드에도 같은 값으로 쓴다', () => {
    const rec = base()
    const plan = notes5Patch(rec, [[NOTE.where, '가운데 막대 보강'], [NOTE.effect, '처짐이 줄 것 같아요']])
    const a = mirrorOf(rec, plan)
    expect(a.drivePlan).toContain('가운데 막대 보강')
    expect(a.drivePlan).toContain('처짐이 줄 것 같아요')
    const next = { ...rec, ...a }
    const why = mirrorOf(next, reasonPatch(next, '두 실험 숫자를 보고 정했어요.'))
    expect(why.driveJustification).toBe('두 실험 숫자를 보고 정했어요.')
  })

  it('학생이 비우면 비우고, 바뀐 것이 없으면 건드리지 않는다', () => {
    const rec = base()
    const set = { ...rec, ...mirrorOf(rec, notes5Patch(rec, [[NOTE.where, '가운데']])) }
    expect(set.drivePlan).toContain('가운데')
    const again = mirrorOf(set, notes5Patch(set, [[NOTE.where, '가운데']]))
    expect('drivePlan' in again).toBe(false)
    const cleared = mirrorOf(set, notes5Patch(set, [[NOTE.where, '']]))
    expect(cleared.drivePlan).toBe('')
  })

  it('계획·이유와 관계없는 변경은 그대로 통과시킨다', () => {
    const part = { drivePrediction: '가운데' }
    expect(mirrorOf(base(), part)).toBe(part)
  })
})

describe('공방 시작 작업본(workshopSeed)', () => {
  it('작업본이 없으면 끊긴 4차시 작업본에서 시작하고, 있으면 건드리지 않는다', () => {
    const rec = base()
    const seed = workshopSeed(rec)
    expect(seed?.draft).toBeTruthy()
    expect(seed!.draft!.edges.length).toBe(rec.labDraft!.edges.length)
    expect(workshopSeed({ ...rec, ...seed })).toBeNull()
  })

  it('복원된 시작 설계만으로는 작업을 시작한 것으로 보지 않고, 고치거나 예상을 쓰면 시작으로 본다', () => {
    const rec = base()
    const seeded = { ...rec, ...workshopSeed(rec) }
    expect(workStarted(rec)).toBe(false)
    expect(workStarted(seeded)).toBe(false)
    expect(workStarted({ ...seeded, drivePrediction: '가운데가 처질 것 같아요.' })).toBe(true)
    expect(workStarted({ ...seeded, draft: addEdge(structuredClone(seeded.draft!), PT(5, 3), PT(6, 0)) })).toBe(true)
  })

  it('2차시 주민의 필요는 항목별로 읽고, 칸 구분이 없으면 한 항목으로 둔다', () => {
    const items = needItems(base())
    expect(items.length).toBeGreaterThanOrEqual(1)
    expect(items.every((i) => i.label && i.text)).toBe(true)
    expect(needItems({ needs: '직접 쓴 글' })).toEqual([{ label: '', text: '직접 쓴 글' }])
    expect(needItems({ needs: '  ' })).toEqual([])
  })
})

describe('제안서(readiness·confirmPatch)', () => {
  it('조건이 모자라면 무엇이 빠졌는지 알려 주고 확정하지 않는다', () => {
    const rec = base()
    const r = readiness(rec)
    expect(r.ok).toBe(false)
    expect(r.missing.length).toBeGreaterThan(0)
    expect(confirmPatch(rec)).toBeNull()
  })

  it('모두 채우면 확정되고, 확정 뒤에 고치면 다시 작성 중이 된다', () => {
    const rec = proposalReady(withExample())
    expect(readiness(rec).ok).toBe(true)
    const patch = confirmPatch(rec)
    expect(patch).not.toBeNull()
    const confirmed = { ...rec, ...patch }
    expect(proposalConfirmed(confirmed)).toBe(true)
    const edited = { ...confirmed, ...unconfirm(confirmed, statementPatch(confirmed, '문장을 고쳤어요.')) }
    expect(proposalConfirmed(edited)).toBe(false)
  })

  it('서로 다른 조건의 실험만 있을 때는 확정할 수 없다', () => {
    const rec = proposalReady(withExample())
    const bus = engineRun(rec.last!.design, 'bus')
    const broken = { ...rec, last: bus, history: [rec.first!, bus] }
    expect(readiness(broken).missing).toContain('같은 조건으로 견준 두 설계의 실험')
  })
})
