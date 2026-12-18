import { describe, expect, it } from 'vitest'
import { CHECK_PREFIX, checkKey, clearCheck, memoryKV, mergePatch, readJson, SETTINGS_KEY, writeJson } from './store'

describe('검사 화면 저장 이름공간', () => {
  it('모든 키가 검사 접두어를 쓰고, 교사 미리보기는 수업 칸을 읽는다', () => {
    expect(checkKey('record', 'class', 3)).toBe(`${CHECK_PREFIX}record:class:3`)
    expect(checkKey('extras', 'preview', 3)).toBe(checkKey('extras', 'class', 3))
    expect(checkKey('record', 'free', 3)).not.toBe(checkKey('record', 'class', 3))
    expect(SETTINGS_KEY.startsWith(CHECK_PREFIX)).toBe(true)
  })

  it('검사 이름공간 밖 키에는 쓰지 않는다', () => {
    const kv = memoryKV()
    expect(() => writeJson(kv, 'bt:v1:class:A:g1', {})).toThrow()
    expect(kv.length).toBe(0)
    writeJson(kv, checkKey('record', 'class', 1), { problem: 'p' })
    expect(readJson(kv, checkKey('record', 'class', 1))).toEqual({ value: { problem: 'p' }, error: null })
  })

  it('초기화는 검사 키만 지우고 호스트 저장소 키는 남긴다', () => {
    const kv = memoryKV({ 'bt:v1:class:A:g1': '{"problem":"host"}', other: 'x' })
    writeJson(kv, checkKey('record', 'class', 1), {})
    writeJson(kv, checkKey('extras', 'free', 2), {})
    writeJson(kv, SETTINGS_KEY, { group: 2 })
    expect(clearCheck(kv)).toBe(3)
    expect(kv.length).toBe(2)
    expect(kv.getItem('bt:v1:class:A:g1')).toBe('{"problem":"host"}')
    expect(kv.getItem('other')).toBe('x')
  })

  it('깨진 JSON은 원문을 돌려주고, 읽기 실패는 오류로 알린다', () => {
    const key = checkKey('record', 'class', 8)
    const kv = memoryKV({ [key]: '{"lab":' })
    const bad = readJson(kv, key)
    expect(bad.value).toBe('{"lab":')
    expect(bad.error).not.toBeNull()
    expect(readJson(kv, checkKey('record', 'class', 7))).toEqual({ value: undefined, error: null })
    const broken = { ...memoryKV(), getItem: (): string | null => { throw new Error('denied') } }
    const failed = readJson(broken, key)
    expect(failed.value).toBeUndefined()
    expect(failed.error).toMatch(/denied/)
  })

  it('패치는 읽지 못한 필드를 지우지 않고 합친다', () => {
    const raw = { history: 'broken', draft: { nodes: 'x' }, problem: 'old' }
    expect(mergePatch(raw, { problem: 'new', bridgeName: '다리' })).toEqual({ history: 'broken', draft: { nodes: 'x' }, problem: 'new', bridgeName: '다리' })
    expect(mergePatch('broken', { problem: 'p' })).toEqual({ problem: 'p' })
    expect(mergePatch([1], { problem: 'p' })).toEqual({ problem: 'p' })
  })
})
