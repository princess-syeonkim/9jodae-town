import { describe, expect, it } from 'vitest'
import { LocalStore, keyOf, newEntry } from '../shared/store'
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
    expect(r.last!.peak!).toBeLessThanOrEqual(r.first!.peak!)
  })
  it('발표용 모둠은 5차시 해석 전 상태', () => {
    const r = demoRecord(PRESENTATION_GROUP)
    expect(r.completed).toEqual([1, 2, 3, 4])
    expect(r.interpretation).toBe('')
    expect(r.first).toBeUndefined()
  })
  it('안내 데모 장별 행동 판정', () => {
    const r = demoRecord(PRESENTATION_GROUP)
    expect(guideStatus(1, r)!.done).toBe(false)
    r.draft = { ...r.draft!, edges: [...r.draft!.edges, { a: 'n3_3', b: 'd6' }] }
    expect(guideStatus(1, r)!.done).toBe(true)
    expect(guideStatus(2, r)!.done).toBe(false)
    const done = demoRecord(1)
    expect([2, 3, 5].map(c => guideStatus(c, done)!.done)).toEqual([true, true, true])
    expect(guideStatus(0, r)).toBeNull()
  })
  it('데모 초기화는 데모 키만 처음 상태로', () => {
    const s = new LocalStore(mem())
    const real = keyOf('class', 'A', 8)
    const e = newEntry(); e.record.problem = '실제 학급'; s.write(real, e, 0, newEntry)
    seedDemo(s)
    const k8 = keyOf('free', DEMO_CLASS, PRESENTATION_GROUP)
    const cur = s.read(k8, newEntry); cur.record.completed = [1, 2, 3, 4, 5]; s.write(k8, cur, cur.rev, newEntry)
    resetDemo(s)
    expect(s.read(k8, newEntry).record.completed).toEqual([1, 2, 3, 4])
    expect(s.read(real, newEntry).record.problem).toBe('실제 학급')
  })
})
