import type { Decision, Record6 } from '../shared/contract'
import { experimentsOf } from './evidence'
import { validateTeacher } from '../rescue/validator'

export type TeacherFeedback = {
  messageId: string
  cls: string
  group: number
  lesson: number
  experimentId: string
  body: string
  /** 학생이 읽었다고 확인한 시각. 확인 전에는 null */
  confirmedAt: number | null
  studentReply: { text: string; at: number } | null
  sentAt: number
}

export type FeedbackDraft = Pick<TeacherFeedback, 'messageId' | 'cls' | 'group' | 'lesson' | 'experimentId' | 'body'>
export type SendResult = { status: 'sent' | 'duplicate' | 'invalid' | 'unavailable'; reasons?: string[] }

/**
 * 호스트가 실제 저장소로 구현해 주입하는 콜백 어댑터.
 * 저장소에 교사 피드백 필드가 없으므로 이 계약만 제공한다.
 */
export interface FeedbackAdapter {
  send(d: FeedbackDraft): SendResult
  list(cls: string, group: number): TeacherFeedback[]
  confirm(messageId: string, at: number): void
  reply(messageId: string, text: string, at: number): void
  subscribe(cb: () => void): () => void
  /** 같은 브라우저 탭 간 전달만 하는 검증용인지 */
  scope: 'local-verification' | 'host'
}

export type StorageLike = { getItem(k: string): string | null; setItem(k: string, v: string): void }

const KEY = (ns: string) => `${ns}:feedback`

const EXTRA_VERDICT = /(틀렸|틀려|맞았|맞아\b|옳|그르|정답|잘했|못했)/

/** 교사가 확정한 발문의 형식 검사. 구조대 검사에 학생 판정 표현을 더 막는다. */
export function checkFeedbackBody(body: string): { ok: boolean; reasons: string[] } {
  const v = validateTeacher(body)
  const reasons = EXTRA_VERDICT.test(body) ? [...v.reasons, 'verdict'] : v.reasons
  return { ok: reasons.length === 0, reasons }
}

export const newMessageId = (cls: string, group: number, experimentId: string, n: number) => `fb:${cls}:${group}:${experimentId}:${n}`

/**
 * 같은 브라우저(localStorage + storage 이벤트)에서만 전달되는 검증용 어댑터.
 * 다른 기기 동기화가 아니다. 검사용 이름공간(ns) 밖의 키는 건드리지 않는다.
 */
export function createLocalFeedbackAdapter(storage: StorageLike, ns: string, opts: { localVerification: boolean }): FeedbackAdapter {
  const read = (): TeacherFeedback[] => {
    try {
      const raw = storage.getItem(KEY(ns))
      const j = raw ? (JSON.parse(raw) as unknown) : []
      return Array.isArray(j) ? (j as TeacherFeedback[]) : []
    } catch {
      return []
    }
  }
  const write = (list: TeacherFeedback[]) => storage.setItem(KEY(ns), JSON.stringify(list))
  return {
    scope: 'local-verification',
    send(d) {
      if (!opts.localVerification) return { status: 'unavailable' }
      const c = checkFeedbackBody(d.body)
      if (!c.ok) return { status: 'invalid', reasons: c.reasons }
      const list = read()
      if (list.some((f) => f.messageId === d.messageId)) return { status: 'duplicate' }
      write([...list, { ...d, confirmedAt: null, studentReply: null, sentAt: Date.now() }])
      return { status: 'sent' }
    },
    list: (cls, group) => read().filter((f) => f.cls === cls && f.group === group),
    confirm(id, at) {
      write(read().map((f) => (f.messageId === id && f.confirmedAt === null ? { ...f, confirmedAt: at } : f)))
    },
    reply(id, text, at) {
      const t = text.trim()
      if (!t) return
      write(read().map((f) => (f.messageId === id && !f.studentReply ? { ...f, studentReply: { text: t, at } } : f)))
    },
    subscribe(cb) {
      if (typeof window === 'undefined') return () => {}
      const on = (e: StorageEvent) => { if (e.key === KEY(ns)) cb() }
      window.addEventListener('storage', on)
      return () => window.removeEventListener('storage', on)
    },
  }
}

export type TimelineItem = { kind: 'prediction' | 'experiment' | 'interpretation' | 'question' | 'judgment' | 'feedback' | 'reply' | 'retest'; lesson: number; label: string; text: string; runId?: string; at?: number }

const CHOICE: Record<Decision['choice'], string> = { accept: '수용', hold: '보류', reject: '거부' }

/**
 * 학생의 탐구 흐름. 비어 있는 단계는 만들지 않는다(없는 기록을 채우지 않는다).
 * 교사 발문과 학생 답은 실제로 일어난 차시(feedback.lesson)에 붙고, 마지막 학생 답 뒤에 기록된 실험이 재실험이다.
 */
export function buildTimeline(rec: Record6, feedbacks: TeacherFeedback[]): TimelineItem[] {
  const out: TimelineItem[] = []
  const pred = rec.drivePrediction || rec.prediction
  if (pred?.trim()) out.push({ kind: 'prediction', lesson: rec.drivePrediction ? 5 : 3, label: '예측', text: pred })
  const ex = experimentsOf(rec)
  const repliedIds = feedbacks.filter((f) => f.studentReply).map((f) => f.experimentId)
  const anchor = repliedIds.length ? ex.findIndex((e) => e.id === repliedIds[repliedIds.length - 1]) : -1
  const pre = anchor >= 0 ? ex.slice(0, anchor + 1) : ex
  const post = anchor >= 0 ? ex.slice(anchor + 1) : []
  for (const e of pre) out.push({ kind: 'experiment', lesson: e.stage === 'lab' ? 4 : 5, label: `${e.lessonLabel} 실험`, text: `${e.vehicleLabel} · 실험 ${e.id}`, runId: e.id })
  const interp = rec.driveInterpretation || rec.interpretation
  if (interp?.trim()) out.push({ kind: 'interpretation', lesson: rec.driveInterpretation ? 5 : 4, label: '해석', text: interp })
  for (const d of rec.decisions ?? []) {
    if (d.question) out.push({ kind: 'question', lesson: d.lesson, label: `${d.lesson}차시 AI 질문`, text: d.question })
    out.push({ kind: 'judgment', lesson: d.lesson, label: `내 판단: ${CHOICE[d.choice]}`, text: `${d.reason} (근거: ${d.evidence})` })
  }
  for (const f of feedbacks) {
    out.push({ kind: 'feedback', lesson: f.lesson, label: '교사 발문', text: f.body, at: f.sentAt })
    if (f.studentReply) out.push({ kind: 'reply', lesson: f.lesson, label: '학생 답', text: f.studentReply.text, at: f.studentReply.at })
  }
  for (const e of post) out.push({ kind: 'retest', lesson: 5, label: '재실험', text: `${e.vehicleLabel} · 실험 ${e.id}`, runId: e.id })
  return out
}
