import { describe, expect, it } from 'vitest'
import { emptyRecord, initialDesign } from './defaults'

describe('defaults', () => {
  it('emptyRecord는 빈 값이며 호출마다 새 객체', () => {
    const a = emptyRecord()
    expect(a.vehicle).toBeNull()
    expect(a.notes).toEqual({})
    expect(a.marks).toEqual([])
    expect('lab' in a).toBe(false)
    a.marks.push({ place: 'x', x: 0, y: 0, note: '' })
    expect(emptyRecord().marks).toEqual([])
  })
  it('initialDesign은 d0..d12와 인접 6쌍', () => {
    const d = initialDesign()
    expect(d.nodes.map(n => n.id)).toEqual(['d0', 'd2', 'd4', 'd6', 'd8', 'd10', 'd12'])
    expect(d.edges).toHaveLength(6)
    expect(d.ties).toEqual([])
  })
})
