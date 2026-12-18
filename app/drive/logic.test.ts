import { describe, expect, it } from 'vitest'
import { initialDesign } from '../shared/defaults'
import { warren } from '../shared/fixtures'
import { addEdge, diffDesigns, pickDraft, project, removeEdge, toggleTie } from './logic'

describe('drive logic', () => {
  it('복원 우선순위: 5차시 draft > 4차시 최신 > 4차시 정상 > 3차시 선택안 > 기본 도로, 원본 불변', () => {
    const lab = warren()
    const snapshot = JSON.stringify(lab)
    const a = pickDraft({ lab })
    expect(a.from).toBe('lab')
    a.draft.edges.pop()
    expect(JSON.stringify(lab)).toBe(snapshot)
    const draft = initialDesign()
    const labDraft = { ...warren(), color: '#ce6251' }
    expect(pickDraft({ draft, labDraft, lab, ideas: [warren()] }).from).toBe('draft')
    expect(pickDraft({ labDraft, lab, ideas: [warren()] }).from).toBe('labDraft')
    expect(pickDraft({ labDraft, lab }).draft.color).toBe('#ce6251')
    expect(pickDraft({ ideas: [warren()] }).from).toBe('idea')
    expect(pickDraft({ ideas: [] }).from).toBe('initial')
  })
  it('부재 추가·삭제·중복·고아 절점 정리', () => {
    let d = initialDesign()
    d = addEdge(d, { id: 'd2', x: 2, y: 0 }, { id: 'n3_2', x: 3, y: 2 })
    expect(d.edges).toHaveLength(7)
    expect(addEdge(d, { id: 'n3_2', x: 3, y: 2 }, { id: 'd2', x: 2, y: 0 }).edges).toHaveLength(7)
    d = removeEdge(d, 'd2-n3_2')
    expect(d.nodes.find(n => n.id === 'n3_2')).toBeUndefined()
    expect(d.nodes.filter(n => n.id.startsWith('d'))).toHaveLength(7)
  })
  it('선택 가로보: 도로 절점은 무시', () => {
    expect(toggleTie(initialDesign(), 'd4').ties).toEqual([])
    const t = toggleTie(warren(), 'n1_3')
    expect(t.ties).toEqual(['n1_3'])
    expect(toggleTie(t, 'n1_3').ties).toEqual([])
  })
  it('실제 edge 차이로 변경 내역 계산', () => {
    const a = warren(); const b = warren()
    b.edges = b.edges.slice(1)
    const diff = diffDesigns(a, b)
    expect(diff.removed).toHaveLength(1); expect(diff.count).toBe(1)
    expect(diffDesigns(a, a).count).toBe(0)
  })
  it('투영: 정면은 x,y 그대로, 회전해도 유한', () => {
    expect(project(3, 2, 0, 'front', 0)).toEqual({ sx: 3, sy: -2 })
    const p = project(3, 2, 1, 'iso', 40)
    expect(Number.isFinite(p.sx) && Number.isFinite(p.sy)).toBe(true)
  })
})
