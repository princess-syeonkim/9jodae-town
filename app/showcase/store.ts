// 발표 모드의 저장소 연결. 발표용 키(SHOWCASE)만 읽고 쓰며 다른 학급 기록은 건드리지 않는다.
import { browserStore, keyOf, newClassState, newEntry, type ClassState, type Entry } from '../shared/store'
import type { FeedbackAdapter } from '../inquiry-hub/feedback'
import { LESSON_IDS } from '../town/config'
import { demoRecord } from '../town/demo'

export const MODE = 'free' as const
export const CLS = 'SHOWCASE'
export const GROUP = 8
export const NS = 'ih-showcase'
const EXAMPLE_KEY = `${NS}:example`
const UI_KEY = `${NS}:ui`

/** 새로 고침해도 보던 장면·역할·단계를 되살리기 위한 화면 상태. 학생 기록은 담지 않는다. */
export type Ui = { view: number | 'compare' | null; step: 0 | 1 | 2; role: 'student' | 'teacher'; time: 'before' | 'now' }
export const FIRST_UI: Ui = { view: null, step: 0, role: 'student', time: 'now' }

export function loadUi(): Ui {
  try {
    const raw = window.sessionStorage.getItem(UI_KEY)
    if (!raw) return FIRST_UI
    const v = JSON.parse(raw) as Partial<Record<keyof Ui, unknown>>
    const view = v.view === 'compare' ? 'compare' : typeof v.view === 'number' && Number.isInteger(v.view) && v.view >= 1 && v.view <= 6 ? v.view : null
    const step = v.step === 1 || v.step === 2 ? v.step : 0
    return { view, step, role: v.role === 'teacher' ? 'teacher' : 'student', time: v.time === 'before' ? 'before' : 'now' }
  } catch {
    return FIRST_UI
  }
}

export function saveUi(ui: Ui) {
  try { window.sessionStorage.setItem(UI_KEY, JSON.stringify(ui)) } catch { /* 화면 위치만 기억하지 못한다. */ }
}

function freshEntry(): Entry {
  const e = newEntry()
  e.record = demoRecord(GROUP)
  e.celebrated = [...e.record.completed]
  return e
}

function freshClass(): ClassState {
  const c = newClassState()
  c.open = [...LESSON_IDS]
  return c
}

/** 처음 열었을 때만 8모둠 발표 기록과 학급 상태를 만든다. 이미 있으면 그대로 둔다. */
export function seed(): boolean {
  const st = browserStore()
  if (!st) return false
  const k = keyOf(MODE, CLS, GROUP)
  if (st.read<Entry>(k, newEntry).rev === 0) st.write(k, freshEntry(), 0, newEntry)
  const ck = keyOf(MODE, CLS, 'class')
  if (st.read<ClassState>(ck, newClassState).rev === 0) st.write<ClassState>(ck, freshClass(), 0, newClassState)
  st.close()
  return true
}

/** 발표 키(SHOWCASE)와 이 모드의 교사 발문·사전 예시 표시만 지운다. localStorage.clear는 쓰지 않는다. */
export function resetShowcase() {
  const st = browserStore()
  if (st) {
    const k = keyOf(MODE, CLS, GROUP)
    st.write(k, freshEntry(), st.read<Entry>(k, newEntry).rev, newEntry)
    const ck = keyOf(MODE, CLS, 'class')
    st.write<ClassState>(ck, freshClass(), st.read<ClassState>(ck, newClassState).rev, newClassState)
    st.close()
  }
  try {
    window.localStorage.removeItem(`${NS}:feedback`)
    window.localStorage.removeItem(EXAMPLE_KEY)
    window.sessionStorage.removeItem(UI_KEY)
    for (const key of Object.keys(window.sessionStorage)) if (key.startsWith('lessons:')) window.sessionStorage.removeItem(key)
  } catch { /* 저장소를 못 쓰면 기록만 처음으로 돌아간다. */ }
}

export function exampleLoaded(): boolean {
  try { return window.localStorage.getItem(EXAMPLE_KEY) === '1' } catch { return false }
}

export function markExample() {
  try { window.localStorage.setItem(EXAMPLE_KEY, '1') } catch { /* 표시만 못 남긴다. */ }
}

/** 교사 발문을 보내거나 학생이 읽고 답할 때 화면을 다시 그리도록 알린다. */
export function withNotify(base: FeedbackAdapter, bump: () => void): FeedbackAdapter {
  return {
    ...base,
    send: d => { const r = base.send(d); bump(); return r },
    confirm: (id, at) => { base.confirm(id, at); bump() },
    reply: (id, t, at) => { base.reply(id, t, at); bump() },
  }
}
