'use client'

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { Record6 } from '../shared/contract'
import { composeFields, parseFields } from './model'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed'

type Saver = {
  save: (p: Partial<Record6>) => boolean
  status: SaveStatus
  register: (flush: () => void) => () => void
  flushAll: () => void
}

export const SaverContext = createContext<Saver | null>(null)

/** patch를 감싸 저장 상태를 보여 주고, 작성 중인 칸을 중간 저장 때 한꺼번에 내보낸다. */
export function useSaverRoot(patch: (p: Partial<Record6>) => void): Saver {
  const [status, setStatus] = useState<SaveStatus>('idle')
  const flushers = useRef(new Set<() => void>())
  const patchRef = useRef(patch)
  patchRef.current = patch

  const save = useCallback((p: Partial<Record6>) => {
    try {
      patchRef.current(p)
      setStatus('saved')
      return true
    } catch {
      setStatus('failed')
      return false
    }
  }, [])
  const register = useCallback((f: () => void) => {
    flushers.current.add(f)
    return () => {
      flushers.current.delete(f)
    }
  }, [])
  const flushAll = useCallback(() => {
    setStatus('saving')
    for (const f of flushers.current) f()
    setStatus((s) => (s === 'saving' ? 'saved' : s))
  }, [])
  return { save, status, register, flushAll }
}

export function useSaver(): Saver {
  const s = useContext(SaverContext)
  if (!s) throw new Error('LessonPanel 안에서만 사용할 수 있어요.')
  return s
}

/**
 * 입력용 초안. 타이핑마다 저장하지 않고 잠시 멈추면 저장한다.
 * 화면을 떠나거나 중간 저장을 누르면 남은 초안을 바로 저장한다.
 * 이 화면에서 한 번 고치기 시작하면 바깥 값으로 덮어쓰지 않는다(입력 중 공백·줄바꿈 보존).
 */
export function useDraft<T>(value: T, commitValue: (v: T) => Partial<Record6>, delay = 700): [T, (v: T) => void, () => void] {
  const { save, register } = useSaver()
  const [text, setText] = useState<T>(value)
  const pending = useRef<{ v: T } | null>(null)
  const touched = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commitRef = useRef(commitValue)
  commitRef.current = commitValue
  const key = JSON.stringify(value)

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (pending.current === null) return
    const { v } = pending.current
    pending.current = null
    save(commitRef.current(v))
  }, [save])

  useEffect(() => {
    if (!touched.current) setText(JSON.parse(key) as T)
  }, [key])

  useEffect(() => {
    const off = register(flush)
    return () => {
      off()
      flush()
    }
  }, [register, flush])

  const change = useCallback(
    (v: T) => {
      touched.current = true
      setText(v)
      pending.current = { v }
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(flush, delay)
    },
    [flush, delay],
  )
  return [text, change, flush]
}

/** 이름표 묶음 문자열(■ 이름표) 한 칸을 여러 입력칸으로 나눠 편집한다. */
export function useFields(value: string, keys: readonly string[], toPatch: (text: string) => Partial<Record6>) {
  const [fields, setFields] = useDraft<Record<string, string>>(parseFields(value), (f) => toPatch(composeFields(keys.map((k) => [k, f[k] ?? '']))))
  const set = (k: string, v: string) => setFields({ ...fields, [k]: v })
  return [fields, set] as const
}

/** 차시 단계 위치는 세션 저장소에만 둔다(실패해도 수업 진행에는 영향 없음). */
export function useStep(key: string, max: number): [number, (n: number) => void] {
  const [step, setStep] = useState(0)
  useEffect(() => {
    try {
      const v = Number(window.sessionStorage.getItem(key))
      if (Number.isInteger(v) && v >= 0 && v < max) setStep(v)
    } catch {
      /* 저장소를 못 쓰면 처음 단계부터 */
    }
  }, [key, max])
  const go = useCallback(
    (n: number) => {
      const v = Math.max(0, Math.min(max - 1, n))
      setStep(v)
      try {
        window.sessionStorage.setItem(key, String(v))
      } catch {
        /* 무시 */
      }
    },
    [key, max],
  )
  return [step, go]
}
