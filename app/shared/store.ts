import type { Assessment, Lesson, Record6 } from './contract'
import { emptyRecord } from './defaults'

export type Mode = 'class' | 'free' | 'guided' | 'preview'
export const STORE_VERSION = 1

export type Entry = { v: number; rev: number; updatedAt: number; record: Record6; celebrated: Lesson[] }
export type ClassState = {
  v: number; rev: number; updatedAt: number
  open: Lesson[]
  phase: string
  timer: { endsAt: number | null; remainingMs: number | null }
  goal: string
  question: string
  help: Record<string, { at: number; text: string }>
  followups: Record<string, string>
}
/** 교사 평가 장부(모둠 번호 → 공통 평가 요소별 판단). 학생 화면이 읽는 학급 상태와 분리한 교사 전용 칸. */
export type AssessBook = { v: number; rev: number; updatedAt: number; groups: Record<string, Assessment> }
export type SaveResult = { status: 'saved' | 'conflict' | 'failed'; message?: string }

export interface StorageLike {
  getItem(k: string): string | null
  setItem(k: string, v: string): void
}

export const keyOf = (mode: Mode, cls: string, slot: number | 'class' | 'assess') => `bt:v${STORE_VERSION}:${mode}:${cls.trim().toUpperCase()}:${slot}`

export function newEntry(): Entry {
  return { v: STORE_VERSION, rev: 0, updatedAt: 0, record: emptyRecord(), celebrated: [] }
}
export function newClassState(): ClassState {
  return {
    v: STORE_VERSION, rev: 0, updatedAt: 0, open: [1], phase: '', timer: { endsAt: null, remainingMs: null },
    goal: '', question: '', help: {}, followups: {},
  }
}
export function newAssessBook(): AssessBook {
  return { v: STORE_VERSION, rev: 0, updatedAt: 0, groups: {} }
}

type Versioned = { v: number; rev: number }

/** 공통 저장 어댑터: 앱의 모든 저장 접근은 여기서만 한다. 로컬 예시 전용. */
export class LocalStore {
  private channel: BroadcastChannel | null = null
  constructor(private storage: StorageLike, private name = 'bt-sync') {
    if (typeof BroadcastChannel !== 'undefined') this.channel = new BroadcastChannel(name)
  }

  read<T extends Versioned>(key: string, fresh: () => T): T {
    try {
      const raw = this.storage.getItem(key)
      if (!raw) return fresh()
      const parsed = JSON.parse(raw) as T
      if (!parsed || parsed.v !== STORE_VERSION) return fresh()
      return { ...fresh(), ...parsed }
    } catch {
      return fresh()
    }
  }

  /** baseRev는 읽었을 때의 rev. 저장소 rev가 더 크면 충돌로 보고 덮어쓰지 않는다. */
  write<T extends Versioned & { updatedAt: number }>(key: string, value: T, baseRev: number, fresh: () => T): { result: SaveResult; value: T } {
    const current = this.read<T>(key, fresh)
    if (current.rev > baseRev) return { result: { status: 'conflict', message: '다른 화면에서 먼저 저장했어요. 최신 내용을 불러왔어요.' }, value: current }
    const next = { ...value, v: STORE_VERSION, rev: baseRev + 1, updatedAt: Date.now() }
    try {
      this.storage.setItem(key, JSON.stringify(next))
    } catch {
      return { result: { status: 'failed', message: '저장하지 못했어요. 저장 공간을 확인해 주세요.' }, value }
    }
    this.channel?.postMessage({ key })
    return { result: { status: 'saved' }, value: next }
  }

  subscribe(key: string, cb: () => void): () => void {
    const onMsg = (e: MessageEvent) => { if (e.data?.key === key) cb() }
    const onStorage = (e: StorageEvent) => { if (e.key === key) cb() }
    const ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(this.name) : null
    ch?.addEventListener('message', onMsg)
    if (typeof window !== 'undefined') window.addEventListener('storage', onStorage)
    return () => {
      ch?.close()
      if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
    }
  }

  close() { this.channel?.close() }
}

export function browserStore(): LocalStore | null {
  try { return new LocalStore(window.localStorage) } catch { return null }
}
