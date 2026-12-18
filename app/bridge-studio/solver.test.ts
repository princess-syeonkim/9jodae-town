import { describe, expect, it } from 'vitest'
import type { Design, Vehicle } from '../shared/contract'
import { DECK_XS, LOAD_NODE_XS } from '../shared/config'
import { initialDesign } from '../shared/defaults'
import { warren } from '../shared/fixtures'
import { comparable, run as engineRun } from '../shared/engine'
import { addMember, cloneDesign } from './model'
import { dispAt, LOCAL_MODEL, localRun, nullBasis, solve, stepsFor } from './solver'

const VEHICLES: Vehicle[] = ['bus', 'ambulance', 'truck']
const P = (x: number, y: number) => ({ x, y })

function draw(members: [number, number, number, number][], from = initialDesign()): Design {
  let d = from
  for (const [ax, ay, bx, by] of members) {
    const r = addMember(d, P(ax, ay), P(bx, by))
    if (!r.changed) throw new Error(r.text)
    d = r.design
  }
  return d
}

/** 수직재·상현재·사재로 만든 프랫 트러스(정정 구조). */
const pratt = () => draw([
  [2, 0, 2, 3], [4, 0, 4, 3], [6, 0, 6, 3], [8, 0, 8, 3], [10, 0, 10, 3], [2, 3, 10, 3],
  [0, 0, 2, 3], [10, 3, 12, 0], [2, 3, 4, 0], [4, 3, 6, 0], [8, 3, 6, 0], [10, 3, 8, 0],
])
/** 사재 없는 사각 틀: 부재 수가 모자라 흔들린다. */
const frame = () => draw([[0, 0, 0, 3], [2, 0, 2, 3], [4, 0, 4, 3], [6, 0, 6, 3], [8, 0, 8, 3], [10, 0, 10, 3], [12, 0, 12, 3], [0, 3, 12, 3]])
/** 부재 수는 충분하지만 왼쪽 끝이 가로 부재 하나로만 붙어 흔들린다. */
function singular(): Design {
  const d = warren()
  d.edges = d.edges.filter((e) => !(e.a === 'd0' && e.b === 'n1_3'))
  d.edges.push({ a: 'd4', b: 'n7_3' })
  return d
}
function better(): Design {
  const d = warren()
  d.nodes.push({ id: 'n6_5', x: 6, y: 5 })
  d.edges.push({ a: 'n5_3', b: 'n6_5' }, { a: 'n6_5', b: 'n7_3' })
  return d
}
function heavy(): Design {
  const d = warren()
  d.edges.push({ a: 'd0', b: 'n3_3' })
  d.ties = ['n1_3', 'n3_3', 'n5_3', 'n7_3', 'n9_3', 'n11_3']
  return d
}
function dupEdge(): Design {
  const d = warren()
  d.edges.push({ a: 'n1_3', b: 'd0' })
  return d
}
function zeroLength(): Design {
  const d = warren()
  d.nodes.push({ id: 'twin', x: 1, y: 3 })
  d.edges.push({ a: 'n1_3', b: 'twin' })
  return d
}
/** 같은 자리 두 점(엔진은 검사하지 않고 계산한다). */
function samePlace(): Design {
  const d = warren()
  d.nodes.push({ id: 'twin', x: 6, y: 5 })
  d.edges.push({ a: 'n5_3', b: 'twin' }, { a: 'twin', b: 'n7_3' })
  d.nodes.push({ id: 'n6_5', x: 6, y: 5 })
  d.edges.push({ a: 'n5_3', b: 'n6_5' }, { a: 'n6_5', b: 'n7_3' })
  return d
}

const CASES: [string, () => Design][] = [
  ['warren', warren], ['pratt', pratt], ['better', better], ['heavy(limit)', heavy], ['base', initialDesign],
  ['frame', frame], ['singular', singular], ['loose', () => draw([[3, 3, 5, 4]])], ['dupEdge', dupEdge],
  ['zeroLength', zeroLength], ['samePlace', samePlace],
]

describe('공용 엔진과 같은 결과', () => {
  for (const [name, make] of CASES) {
    it(`${name}: 결과 종류·처짐 분포·최대 위치·재료가 같다`, () => {
      for (const v of VEHICLES) {
        const e = engineRun(make(), v)
        const l = localRun(make(), v)
        expect(l.outcome).toBe(e.outcome)
        expect(l.profile).toEqual(e.profile)
        expect(l.peak).toBe(e.peak)
        expect(l.location).toBe(e.location)
        expect(l.material).toBe(e.material)
        expect(l.design).toEqual(e.design)
      }
    })
  }
  it('예상한 결과 종류', () => {
    const out = Object.fromEntries(CASES.map(([n, m]) => [n, engineRun(m(), 'bus').outcome]))
    expect(out).toEqual({
      warren: 'compare', pratt: 'compare', better: 'compare', 'heavy(limit)': 'limit', base: 'unstable', frame: 'unstable',
      singular: 'unstable', loose: 'invalid', dupEdge: 'invalid', zeroLength: 'invalid', samePlace: 'limit',
    })
    for (const [, m] of CASES) {
      const r = engineRun(m(), 'bus')
      if (r.outcome !== 'unstable' && r.outcome !== 'invalid') continue
      expect(r.profile).toEqual([])
      expect(r.peak).toBeNull()
      expect(r.location).toBeNull()
    }
  })
  it('독립 검증 결과는 공용 결과와 섞여 비교되지 않는다', () => {
    expect(comparable(localRun(warren(), 'bus'), engineRun(warren(), 'bus'))).toBe(false)
    expect(localRun(warren(), 'bus').model).toBe(LOCAL_MODEL)
  })
})

describe('진단', () => {
  it('부재 부족과 배치 문제를 구별하고 흔들리는 점을 찾는다', () => {
    const base = solve(initialDesign(), 'bus')
    expect(base.status).toBe('mechanism')
    expect(base.moving.map((m) => m.id)).toEqual(expect.arrayContaining(['d2', 'd4', 'd6', 'd8', 'd10']))
    expect(solve(frame(), 'bus').status).toBe('mechanism')
    const s = solve(singular(), 'bus')
    expect(s.status).toBe('singular')
    expect(s.moving.length).toBeGreaterThan(0)
    const loose = solve(draw([[3, 3, 5, 4]]), 'bus')
    expect(loose.status).toBe('disconnected')
    expect(loose.moving.map((m) => m.id).sort()).toEqual(['n3_3', 'n5_4'])
    expect(solve(dupEdge(), 'bus').status).toBe('input')
  })
  it('영공간 기저', () => {
    expect(nullBasis([[1, -1], [-1, 1]])).toEqual([[1, 1]])
    expect(nullBasis([[2, 0], [0, 3]])).toEqual([])
  })
})

describe('변형 재생', () => {
  const w = solve(warren(), 'bus')
  it('하중 위치마다 변위가 있고, 지점은 움직이지 않으며, 포락선과 일치한다', () => {
    expect(w.steps.map((s) => s.x)).toEqual(LOAD_NODE_XS)
    for (const s of w.steps) {
      expect(s.disp.d0).toEqual({ dx: 0, dy: 0 })
      expect(s.disp.d12.dy).toBe(0)
    }
    DECK_XS.forEach((x, i) => {
      const worst = Math.max(...w.steps.map((s) => -s.disp[`d${x}`].dy))
      expect(worst === w.profile[i] || (w.profile[i] === 0 && worst === 0)).toBe(true)
    })
    for (let i = 0; i < 7; i++) expect(w.profile[i]).toBeCloseTo(w.profile[6 - i], 9)
    expect(w.profile[0]).toBe(0)
    expect(w.profile[6]).toBe(0)
  })
  it('하중 위치 사이는 선형 보간, 지점과 다리 밖은 0', () => {
    const at = (x: number, id: string) => dispAt(w.steps, x)?.[id]?.dy ?? null
    expect(at(2, 'd6')).toBeCloseTo(w.steps[0].disp.d6.dy, 12)
    expect(at(3, 'd6')).toBeCloseTo((w.steps[0].disp.d6.dy + w.steps[1].disp.d6.dy) / 2, 12)
    expect(at(1, 'd6')).toBeCloseTo(w.steps[0].disp.d6.dy / 2, 12)
    expect(at(11, 'd6')).toBeCloseTo(w.steps[4].disp.d6.dy / 2, 12)
    for (const x of [-1, 0, 12, 13]) expect(dispAt(w.steps, x)).toBeNull()
  })
  it('같은 모델·같은 포락선일 때만 재생한다', () => {
    const r = engineRun(warren(), 'bus')
    expect(stepsFor(r)).toHaveLength(5)
    expect(stepsFor(localRun(warren(), 'bus'))).toHaveLength(5)
    expect(stepsFor({ ...r, profile: r.profile.map((p) => p * 2) })).toBeNull()
    expect(stepsFor({ ...r, model: 'pin-truss-2d-v2' })).toBeNull()
    expect(stepsFor(engineRun(initialDesign(), 'bus'))).toBeNull()
    expect(stepsFor(engineRun(heavy(), 'bus'))).toBeNull()
    const moved = cloneDesign(r.design)
    moved.nodes = moved.nodes.map((n) => (n.id === 'n5_3' ? { ...n, y: 4 } : n))
    expect(stepsFor({ ...r, design: moved })).toBeNull()
  })
  it('하중이 크면 처짐도 같은 비율로 커진다', () => {
    const bus = solve(warren(), 'bus').peak ?? 0
    expect((solve(warren(), 'truck').peak ?? 0) / bus).toBeCloseTo(1.5, 9)
    expect((solve(warren(), 'ambulance').peak ?? 0) / bus).toBeCloseTo(0.6, 9)
  })
})
