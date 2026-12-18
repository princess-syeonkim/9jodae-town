import { describe, expect, it } from 'vitest'
import { run } from '../../shared/engine'
import { enterDrive } from '../flow'
import { buildBridge, verifyBridge } from '../geometry3d'
import { isDesignShape, L4_KEPT, L5_KEPT, lostBackups, readPlan4, startInputOf, startLab, withDefaults } from '../model'
import { checkFixtures, heavy, pratt, sparse } from './fixtures'

const groups = checkFixtures(run)
const raw = (g: number) => groups[g]
const rec = (g: number) => withDefaults(raw(g)).record

describe('검사 화면 가상 8모둠', () => {
  it('1~8모둠이 모두 있고 저장소에 그대로 넣었다 꺼낼 수 있다', () => {
    expect(Object.keys(groups).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    for (let g = 1; g <= 8; g++) expect(JSON.parse(JSON.stringify(raw(g)))).toEqual(raw(g))
  })

  it('1모둠은 3차시 선택안(ideas[0])에서 4차시를 시작한다', () => {
    const start = startLab(startInputOf(raw(1)))
    expect(start.source).toBe('idea')
    expect(start.design.edges).toHaveLength(sparse().edges.length)
    expect(rec(1).vehicle).toBe('ambulance')
    expect(run(sparse(), 'bus').outcome).toBe('compare')
  })

  it('결과 값은 엔진이 계산한 것이다: 정상·불안정·재료 초과가 모두 있다', () => {
    expect(rec(2).labRun?.outcome).toBe('compare')
    expect(rec(2).first?.vehicle).toBe('bus')
    expect(rec(4).labRun?.outcome).toBe('unstable')
    expect(rec(6).labRun?.outcome).toBe('limit')
    expect(run(heavy(), 'bus').material).toBeGreaterThan(150)
    const h3 = rec(3).history ?? []
    expect(h3.map((h) => h.outcome)).toEqual(['unstable', 'compare', 'compare'])
    expect(rec(3).first?.id).toBe(h3[1].id)
    expect(rec(3).last?.id).toBe(h3[2].id)
    expect(rec(3).first?.id).toBe(run(pratt(), 'truck').id)
  })

  it('7모둠 옛 기록은 빠진 필드를 채우고 이름표 없는 계획을 바꿀 위치로 읽는다', () => {
    const { filled } = withDefaults(raw(7))
    expect(filled).toEqual(expect.arrayContaining(['notes', 'completed', 'decisions']))
    expect(readPlan4(rec(7).plan).where).toBe('가운데에 세로 막대를 더 넣을래요')
  })

  it('8모둠 손상 기록은 고칠 수 있는 설계만 고치고, 읽지 못한 원본은 보관 대상으로 알린다', () => {
    const start = startLab(startInputOf(raw(8)))
    expect(start.source).toBe('lab')
    expect(start.fixes.map((f) => f.code)).toEqual(expect.arrayContaining(['dupEdge', 'edgeRef', 'zero']))
    expect(enterDrive(startInputOf(raw(8))).corrupt).toBe(true)
    expect(lostBackups(raw(8), L4_KEPT).map((b) => b.from)).toEqual(['labRun'])
    expect(lostBackups(raw(8), L5_KEPT).map((b) => b.from)).toEqual(['history'])
  })

  it('모든 모둠의 저장된 도면이 입체 화면에 부재 하나도 빠짐없이 반영된다', () => {
    for (let g = 1; g <= 8; g++) {
      const r = rec(g)
      const designs = [r.lab, r.draft, ...r.ideas].filter(isDesignShape)
      for (const d of designs) {
        const check = verifyBridge(d, buildBridge(d, undefined, 0))
        expect(check.problems).toEqual([])
        expect(check.ok).toBe(true)
      }
    }
  })
})
