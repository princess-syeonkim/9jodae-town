import { describe, expect, it } from 'vitest'
import { demoRecord, PRESENTATION_GROUP } from './demo'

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
})
