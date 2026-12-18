import { describe, expect, it } from 'vitest'
import { LocalStore, keyOf, newEntry } from './store'

function mem() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}

describe('LocalStore', () => {
  it('학급·모둠·모드별 키가 구분됨', () => {
    expect(keyOf('class', 'a1', 3)).not.toBe(keyOf('free', 'a1', 3))
    expect(keyOf('class', 'a1', 3)).not.toBe(keyOf('class', 'a1', 4))
    expect(keyOf('class', ' a1 ', 3)).toBe(keyOf('class', 'A1', 3))
  })
  it('저장 후 읽기, rev 증가, 다른 모둠 데이터 불변', () => {
    const s = new LocalStore(mem())
    const k3 = keyOf('class', 'A', 3), k4 = keyOf('class', 'A', 4)
    const e4 = newEntry(); e4.record.problem = '넷째'
    s.write(k4, e4, 0, newEntry)
    const before = JSON.stringify(s.read(k4, newEntry))
    const e = s.read(k3, newEntry); e.record.problem = '셋째'
    const r = s.write(k3, e, e.rev, newEntry)
    expect(r.result.status).toBe('saved')
    expect(r.value.rev).toBe(1)
    expect(s.read(k3, newEntry).record.problem).toBe('셋째')
    expect(JSON.stringify(s.read(k4, newEntry))).toBe(before)
  })
  it('오래된 rev로 쓰면 충돌, 저장 실패는 failed', () => {
    const s = new LocalStore(mem())
    const k = keyOf('class', 'A', 1)
    s.write(k, newEntry(), 0, newEntry)
    expect(s.write(k, newEntry(), 0, newEntry).result.status).toBe('conflict')
    const bad = new LocalStore({ getItem: () => null, setItem: () => { throw new Error('quota') } })
    expect(bad.write(k, newEntry(), 0, newEntry).result.status).toBe('failed')
  })
  it('깨진 JSON은 새 값으로', () => {
    const m = mem(); m.setItem('x', '{bad')
    expect(new LocalStore(m).read('x', newEntry).rev).toBe(0)
  })
})
