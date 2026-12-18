import { describe, expect, it } from 'vitest'
import { lessonMissing } from '../lessons/model'
import { pickDraft } from '../drive/logic'
import { ClassState, LocalStore, keyOf, newClassState, newEntry } from '../shared/store'
import { DEMO_CLASS, demoRecord, guideStatus, PRESENTATION_GROUP, resetDemo, seedDemo } from './demo'

function mem() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}

describe('demo seed', () => {
  it('최신 계산으로 만든 가상 기록: 개선이 같은 차량 비교로 반영', () => {
    const r = demoRecord(1)
    expect(r.completed).toEqual([1, 2, 3, 4, 5, 6])
    expect(r.first!.vehicle).toBe(r.last!.vehicle)
    expect(r.first!.vehicle).toBe(r.vehicle)
    expect(r.last!.peak!).toBeLessThan(r.first!.peak!)
    expect(r.decisions.map(d => [d.lesson, d.source])).toEqual([[5, 'card']])
  })
  it('완료한 차시는 수업 모듈의 완료 조건을 모두 채운다', () => {
    for (let g = 1; g <= 8; g++) {
      const r = demoRecord(g)
      for (const l of r.completed.filter(l => l !== 5)) expect([g, l, lessonMissing(l, r)]).toEqual([g, l, []])
      for (const m of r.marks) expect(m.x >= 0 && m.x <= 1 && m.y >= 0 && m.y <= 1).toBe(true)
    }
  })
  it('발표용 모둠: 4차시 정상 실험은 보존하고 실패한 최신 도면을 5차시에서 이어 고친다', () => {
    const r = demoRecord(PRESENTATION_GROUP)
    expect(r.completed).toEqual([1, 2, 3, 4])
    expect(r.vehicle).toBe('ambulance')
    expect(r.interviews[0]).toMatchObject({ resident: 'elder', source: 'card' })
    expect(r.labRun!.outcome).toBe('compare')
    expect(r.labTry!.outcome).toBe('unstable')
    expect(r.labTry!.profile).toEqual([])
    expect(r.draft).toBeUndefined()
    expect(r.first).toBeUndefined()
    expect(r.driveInterpretation).toBeUndefined()
    expect(pickDraft(r).from).toBe('labDraft')
  })
  it('안내 데모 장별 행동 판정', () => {
    const r = demoRecord(PRESENTATION_GROUP)
    expect(guideStatus(1, r)!.done).toBe(false)
    r.draft = pickDraft(r).draft
    expect(guideStatus(1, r)).toMatchObject({ done: false })
    expect(guideStatus(1, r)!.hint).toContain('끊어진 삼각형')
    r.draft = { ...r.draft, edges: [...r.draft.edges, { a: 'n5_3', b: 'd6' }] }
    expect(guideStatus(1, r)!.done).toBe(true)
    expect(guideStatus(2, r)!.done).toBe(false)
    const done = demoRecord(1)
    expect([2, 3, 5].map(c => guideStatus(c, done)!.done)).toEqual([true, true, true])
    expect(guideStatus(0, r)).toBeNull()
  })
  it('데모 초기화는 데모 키만 처음 상태로, 데모 학급은 모든 차시를 연다', () => {
    const s = new LocalStore(mem())
    const real = keyOf('class', 'A', 8)
    const e = newEntry(); e.record.problem = '실제 학급'; s.write(real, e, 0, newEntry)
    seedDemo(s)
    const ck = keyOf('free', DEMO_CLASS, 'class')
    expect(s.read<ClassState>(ck, newClassState).open).toEqual([1, 2, 3, 4, 5, 6])
    const k8 = keyOf('free', DEMO_CLASS, PRESENTATION_GROUP)
    const cur = s.read(k8, newEntry); cur.record.completed = [1, 2, 3, 4, 5]; s.write(k8, cur, cur.rev, newEntry)
    const cls = s.read<ClassState>(ck, newClassState); cls.open = [1]; s.write(ck, cls, cls.rev, newClassState)
    resetDemo(s)
    expect(s.read(k8, newEntry).record.completed).toEqual([1, 2, 3, 4])
    expect(s.read<ClassState>(ck, newClassState).open).toEqual([1, 2, 3, 4, 5, 6])
    expect(s.read(real, newEntry).record.problem).toBe('실제 학급')
  })
})
