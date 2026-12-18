/**
 * 개발용 검사 화면(check)의 자체 저장. 검사 이름공간(bridge-studio-check:v1:)만 읽고 쓴다.
 * 실제 수업에서는 호스트 저장소가 단일 원본이고, 이 파일은 쓰지 않는다.
 */
import type { Record6, ToolProps } from '../../shared/contract'

export const CHECK_PREFIX = 'bridge-studio-check:v1:'
export type CheckMode = ToolProps['mode']

/** localStorage와 같은 모양(테스트에서는 메모리 구현). */
export interface KV {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** 모드·모둠마다 따로 둔다. 교사 미리보기는 수업 기록을 읽기만 하므로 같은 칸을 본다. */
export const dataModeOf = (mode: CheckMode): CheckMode => (mode === 'preview' ? 'class' : mode)
export const checkKey = (part: 'record' | 'extras', mode: CheckMode, group: number) => `${CHECK_PREFIX}${part}:${dataModeOf(mode)}:${group}`
export const SETTINGS_KEY = `${CHECK_PREFIX}settings`

export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

export type Read = { value: unknown; error: string | null }
/** 없으면 value=undefined. JSON이 깨졌으면 원문 문자열을 value로 돌려주고 오류를 알린다(버리지 않는다). */
export function readJson(kv: KV, key: string): Read {
  let text: string | null
  try {
    text = kv.getItem(key)
  } catch (e) {
    return { value: undefined, error: `저장소를 읽지 못했어요: ${errorText(e)}` }
  }
  if (text === null) return { value: undefined, error: null }
  try {
    const value: unknown = JSON.parse(text)
    return { value, error: null }
  } catch (e) {
    return { value: text, error: `저장된 글을 읽지 못했어요: ${errorText(e)}` }
  }
}

/** 검사 이름공간 밖 키에는 쓰지 않는다. 저장 실패는 그대로 던져 부른 쪽이 알린다. */
export function writeJson(kv: KV, key: string, value: unknown): void {
  if (!key.startsWith(CHECK_PREFIX)) throw new Error(`검사 이름공간 밖 키에는 쓰지 않아요: ${key}`)
  kv.setItem(key, JSON.stringify(value))
}

/** 검사용 키만 지운다. 호스트 저장소(bt:…)와 다른 앱의 키는 그대로 둔다. */
export function clearCheck(kv: KV): number {
  const keys: string[] = []
  for (let i = 0; i < kv.length; i++) {
    const k = kv.key(i)
    if (k !== null && k.startsWith(CHECK_PREFIX)) keys.push(k)
  }
  for (const k of keys) kv.removeItem(k)
  return keys.length
}

/** 호스트처럼 패치를 기록에 합친다. 읽지 못한 다른 필드는 손대지 않고 그대로 둔다. */
export function mergePatch(raw: unknown, p: Partial<Record6>): object {
  const base: object = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}
  return { ...base, ...p }
}

export function memoryKV(seed: Record<string, string> = {}): KV {
  const map = new Map<string, string>(Object.entries(seed))
  return {
    get length() { return map.size },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v) },
    removeItem: (k) => { map.delete(k) },
  }
}
