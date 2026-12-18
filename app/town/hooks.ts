'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Lesson, Record6 } from '../shared/contract'
import { AssessBook, ClassState, Entry, LocalStore, Mode, SaveResult, browserStore, keyOf, newAssessBook, newClassState, newEntry } from '../shared/store'

export type SaveState = { kind: 'idle' | 'saved' | 'conflict' | 'failed' | 'noStorage'; message?: string; at?: number }

function useStore(): LocalStore | null | undefined {
  const [store, setStore] = useState<LocalStore | null | undefined>(undefined)
  useEffect(() => { const s = browserStore(); setStore(s); return () => s?.close() }, [])
  return store
}

/** 학급/모둠 한 칸의 저장 값을 읽고 쓰는 공통 훅. localStorage 예시 전용. */
function useStored<T extends { v: number; rev: number; updatedAt: number }>(key: string | null, fresh: () => T, readOnly = false) {
  const store = useStore()
  const [value, setValue] = useState<T>(fresh)
  const [save, setSave] = useState<SaveState>({ kind: 'idle' })
  // 지금 key의 값을 실제로 읽었는지. key가 바뀐 직후 한 번은 이전 key의 값이 남아 있으므로 ready가 아니다.
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const freshRef = useRef(fresh); freshRef.current = fresh
  const valueRef = useRef(value); valueRef.current = value

  useEffect(() => {
    if (!key) return
    if (store === undefined) return
    if (!store) { setSave({ kind: 'noStorage', message: '이 브라우저에서는 저장할 수 없어요' }); return }
    const load = () => setValue(store.read(key, freshRef.current))
    load(); setLoadedKey(key)
    if (readOnly) return
    return store.subscribe(key, load)
  }, [key, store, readOnly])

  const ready = store === null || !key || loadedKey === key

  const update = useCallback((fn: (v: T) => T): SaveResult => {
    const cur = valueRef.current
    if (readOnly || !key || !store) {
      const next = fn(cur); valueRef.current = next; setValue(next)
      return { status: 'saved' }
    }
    const latest = store.read(key, freshRef.current)
    const { result, value: out } = store.write(key, fn(latest), latest.rev, freshRef.current)
    valueRef.current = out; setValue(out)
    setSave({ kind: result.status === 'saved' ? 'saved' : result.status, message: result.message, at: Date.now() })
    return result
  }, [key, store, readOnly])

  return { value, update, save, ready }
}

export function useGroupEntry(mode: Mode, cls: string, group: number, readOnly = false) {
  const key = cls ? keyOf(mode, cls, group) : null
  const { value, update, save, ready } = useStored<Entry>(key, newEntry, readOnly)
  const patch = useCallback((p: Partial<Record6>) => { update(e => ({ ...e, record: { ...e.record, ...p } })) }, [update])
  const finish = useCallback((lesson: Lesson) => {
    update(e => (e.record.completed.includes(lesson) ? e : { ...e, record: { ...e.record, completed: [...e.record.completed, lesson].sort() as Lesson[] } }))
  }, [update])
  const celebrate = useCallback((lesson: Lesson) => {
    update(e => (e.celebrated.includes(lesson) ? e : { ...e, celebrated: [...e.celebrated, lesson] }))
  }, [update])
  return { entry: value, record: value.record, patch, finish, celebrate, save, ready, update }
}

export function useClassState(mode: Mode, cls: string, readOnly = false) {
  const key = cls ? keyOf(mode, cls, 'class') : null
  const r = useStored<ClassState>(key, newClassState, readOnly)
  return { state: r.value, update: r.update, save: r.save, ready: r.ready }
}

/** 교사 전용: 공통 평가 요소별 교사 판단 장부. 학생 화면은 이 칸을 읽지 않는다. */
export function useAssessBook(mode: Mode, cls: string) {
  const key = cls ? keyOf(mode, cls, 'assess') : null
  const r = useStored<AssessBook>(key, newAssessBook)
  return { book: r.value, update: r.update, save: r.save }
}

/** 교사 전용: 학급 전체 모둠 기록 읽기. */
export function useAllGroups(mode: Mode, cls: string, groups: number[]) {
  const store = useStore()
  const [data, setData] = useState<Partial<Record<number, Entry>>>({})
  useEffect(() => {
    if (!store || !cls) return
    const load = () => {
      const next: Partial<Record<number, Entry>> = {}
      for (const g of groups) { const k = keyOf(mode, cls, g); const e = store.read(k, newEntry); if (e.rev > 0) next[g] = e }
      setData(next)
    }
    load()
    const offs = groups.map(g => store.subscribe(keyOf(mode, cls, g), load))
    const id = window.setInterval(load, 4000)
    return () => { offs.forEach(f => f()); window.clearInterval(id) }
  }, [store, mode, cls, groups])
  return data
}

export function useReducedMotion(): [boolean, (v: boolean) => void] {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const saved = window.localStorage.getItem('bt:reduce')
    setOn(saved ? saved === '1' : window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  }, [])
  const set = (v: boolean) => { setOn(v); window.localStorage.setItem('bt:reduce', v ? '1' : '0') }
  useEffect(() => { document.documentElement.dataset.reduce = on ? '1' : '0' }, [on])
  return [on, set]
}
