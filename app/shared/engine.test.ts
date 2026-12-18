import { describe, expect, it } from 'vitest'
import type { Design } from './contract'
import { initialDesign } from './defaults'
import { warren } from './fixtures'
import { comparable, materialOf, run } from './engine'

describe('engine', () => {
  it('초기 도로만 있으면 기구 불안정', () => {
    const r = run(initialDesign(), 'bus')
    expect(r.outcome).toBe('unstable')
    expect(r.peak).toBeNull(); expect(r.location).toBeNull(); expect(r.profile).toEqual([])
  })
  it('안정 트러스는 유한한 변위와 대칭 profile', () => {
    const r = run(warren(), 'bus')
    expect(r.outcome).toBe('compare')
    expect(r.profile).toHaveLength(7)
    expect(r.peak).toBeGreaterThan(0)
    for (let i = 0; i < 7; i++) expect(r.profile[i]).toBeCloseTo(r.profile[6 - i], 9)
    expect(r.profile[0]).toBeCloseTo(0, 9)
    expect(Math.max(...r.profile)).toBe(r.peak)
    expect([6]).toContain(r.location)
  })
  it('하중이 클수록 변위가 비례해 커짐', () => {
    const bus = run(warren(), 'bus').peak!
    expect(run(warren(), 'truck').peak! / bus).toBeCloseTo(1.5, 9)
    expect(run(warren(), 'ambulance').peak! / bus).toBeCloseTo(0.6, 9)
  })
  it('입력 오류는 invalid', () => {
    const d = warren(); d.edges.push({ a: 'd0', b: 'zz' })
    expect(run(d, 'bus').outcome).toBe('invalid')
    const dup = warren(); dup.edges.push({ a: 'd2', b: 'd0' })
    expect(run(dup, 'bus').outcome).toBe('invalid')
    const zero = warren(); zero.nodes.push({ id: 'q', x: 0, y: 0 }); zero.edges.push({ a: 'q', b: 'd0' })
    expect(run(zero, 'bus').outcome).toBe('invalid')
    const iso = warren(); iso.nodes.push({ id: 'n5_5', x: 5, y: 5 })
    expect(run(iso, 'bus').outcome).toBe('invalid')
    const nan = warren(); nan.nodes[0] = { id: 'd0', x: NaN, y: 0 }
    expect(run(nan, 'bus').outcome).toBe('invalid')
  })
  it('재료량: 초기 도로 38m, 선택 가로보 반영, 중복 제외', () => {
    expect(materialOf(initialDesign())).toBe(38)
    const d = { ...warren(), ties: ['n1_3', 'n1_3', 'd4'] }
    expect(materialOf(d)).toBe(materialOf(warren()) + 2)
  })
  it('같은 입력은 같은 결과, 호출자 변형이 캐시를 오염시키지 않음', () => {
    const a = run(warren(), 'bus'); a.profile[0] = 99
    expect(run(warren(), 'bus').profile[0]).toBeCloseTo(0, 9)
    expect(comparable(run(warren(), 'bus'), run(warren(), 'truck'))).toBe(false)
  })
  it('부재를 더하면 처짐이 늘지 않음', () => {
    const braced = warren()
    braced.edges.push({ a: 'n3_3', b: 'd6' }, { a: 'n9_3', b: 'd6' }, { a: 'd6', b: 'n6_3' })
    braced.nodes.push({ id: 'n6_3', x: 6, y: 3 })
    braced.edges.push({ a: 'n6_3', b: 'n5_3' }, { a: 'n6_3', b: 'n7_3' })
    const r = run(braced, 'bus')
    expect(r.outcome).toBe('limit')
    expect(r.material).toBeGreaterThan(150)
    expect(r.peak!).toBeLessThanOrEqual(run(warren(), 'bus').peak! + 1e-9)
  })
})
