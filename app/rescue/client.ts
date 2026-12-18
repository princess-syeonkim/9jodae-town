import type { Record6, Run } from '../shared/contract.ts'
import { emptyRecord } from '../shared/defaults.ts'
import type { FallbackReason, RescueRequest, RescueResponse } from './engine.ts'
import { CARD_TEXT, RESIDENT_LABEL, ROLE_CARDS_LESSON6, residentCard, TEACHER_CARD, TOUR_FAQ, TOUR_STEPS, tourSuggestion } from './content.ts'
import {
  coachLocked,
  decideQuestionType,
  HELP_CHOICES,
  pickQuote,
  questionCard,
  REACTION_CHOICES,
  requestsAnswer,
  runsOf,
} from './questions.ts'
import { sanitize } from './sanitize.ts'
import { getSignalItems } from './signals.ts'

// 브라우저 전용 도우미. engine.ts는 타입만 가져온다(런타임 import 금지: provider가 서버 전용).

/** 라우트 한도(32KB)보다 작게 잡은 요청 기록 상한(문자 수) */
export const RECORD_BUDGET = 24000

const cut = (s: string | undefined, n: number) => (s ?? '').trim().slice(0, n)
const slim = (r: Run | undefined): Run | undefined =>
  r && { ...r, design: { nodes: [], edges: [], ties: [] }, profile: [], conditions: '' }

/**
 * 서버가 질문 유형·교사 신호를 고르는 데 필요한 필드만 보낸다(개인정보 최소화).
 * history는 설계 비교(변인 통제 신호)에 쓰이므로 최근 기록의 설계를 유지하고,
 * 한도를 넘으면 오래된 history → 오래된 decisions 순으로 줄인다.
 */
export function compactRecord(r: Record6, budget = RECORD_BUDGET): Record6 {
  const out: Record6 = {
    ...emptyRecord(),
    completed: [...(r.completed ?? [])],
    criteria: (r.criteria ?? []).map((c) => cut(c, 80)),
    sdg: cut(r.sdg, 80),
    justification: cut(r.justification, 80),
    labRun: slim(r.labRun),
    first: slim(r.first),
    last: slim(r.last),
    history: (r.history ?? []).slice(-12).map((h) => ({ ...h, profile: [], conditions: '' })),
    decisions: (r.decisions ?? []).slice(-30).map((d) => ({
      ...d,
      student: '',
      question: '',
      change: '',
      evidence: cut(d.evidence, 120),
      reason: cut(d.reason, 120),
    })),
  }
  while (JSON.stringify(out).length > budget) {
    if ((out.history?.length ?? 0) > 2) out.history = out.history!.slice(1)
    else if (out.decisions.length > 3) out.decisions = out.decisions.slice(1)
    else break
  }
  return out
}

/** 서버 카드 모드와 같은 응답을 브라우저에서 만든다(네트워크 실패 시 질문 카드 대체). */
export function localCard(req: RescueRequest, reason: FallbackReason): RescueResponse {
  const record = { ...emptyRecord(), ...req.record }
  const student = sanitize(req.student, 400)
  const ask = req.ask === undefined ? '' : sanitize(req.ask, 200)
  switch (req.kind) {
    case 'coach': {
      if (req.mode === 'help') {
        return { ok: true, kind: 'coach', source: 'card', type: 'help', locked: false, text: CARD_TEXT.help, options: [] }
      }
      const lock = coachLocked(req.lesson, student)
      if (lock.locked && !(ask && requestsAnswer(ask) && req.lesson !== 1)) {
        return { ok: true, kind: 'coach', source: 'card', locked: true, lockReason: lock.reason, text: '', options: [] }
      }
      const type = decideQuestionType({ lesson: req.lesson, record, student, ask })
      const quote = pickQuote(student)
      return {
        ok: true, kind: 'coach', type, quote, locked: false,
        options: [...HELP_CHOICES, ...REACTION_CHOICES],
        source: 'card', text: questionCard(type, quote, runsOf(record).length >= 2), fallbackReason: reason,
      }
    }
    case 'resident': {
      if (req.lesson === 6) {
        return { ok: true, kind: 'resident', source: 'card', locked: false, text: CARD_TEXT.roleCards, options: [], roleCards: ROLE_CARDS_LESSON6, label: CARD_TEXT.roleCardsLabel }
      }
      if (req.lesson !== 2 || !req.resident) {
        return { ok: true, kind: 'resident', source: 'card', locked: false, text: CARD_TEXT.residentClosed, options: [], label: RESIDENT_LABEL }
      }
      return {
        ok: true, kind: 'resident', type: 'resident', locked: false, options: [], label: RESIDENT_LABEL,
        source: 'card', text: residentCard(req.resident, ask), fallbackReason: ask ? reason : undefined,
      }
    }
    case 'teacher': {
      const settings: NonNullable<RescueResponse['settings']> = {
        difficulty: req.teacher?.difficulty ?? 'standard',
        extra: (req.teacher?.extra ?? []).slice(0, 3).map((x) => sanitize(x, 40)).filter(Boolean),
        scope: 'local-demo',
        safety: 'always-on',
      }
      const items = getSignalItems(record)
      const evidence = [
        ...items.map((s) => s.fact),
        ...(record.decisions ?? []).slice(-3).map((d) => `${d.lesson}차시 ${d.choice === 'accept' ? '수용' : d.choice === 'hold' ? '보류' : '거부'}: ${d.evidence || '근거 위치 미기록'} / ${d.reason || '이유 미기록'}`),
      ]
      return {
        ok: true, kind: 'teacher', type: 'teacher', locked: false, options: [], evidence, signals: items, settings,
        source: 'card', text: items.length ? items[0].question : TEACHER_CARD[settings.difficulty], fallbackReason: reason,
      }
    }
    case 'tour': {
      const base = { ok: true as const, kind: 'tour' as const, type: 'tour' as const, source: 'card' as const, locked: false, options: [] }
      if (ask) {
        const hit = TOUR_FAQ.find((f) => f.match.test(ask))
        return {
          ...base,
          text: hit?.text ?? CARD_TEXT.tourAsk,
          suggestion: hit?.chapter ? { chapter: hit.chapter, text: tourSuggestion(hit.chapter) } : undefined,
        }
      }
      const i = Math.max(0, Math.min(TOUR_STEPS.length - 1, req.tourStep ?? 0))
      return { ...base, text: TOUR_STEPS[i].text, step: i, stepCount: TOUR_STEPS.length }
    }
  }
}

/** 요청 본문: 학생 글·질문은 서버 정제 한도로 자르고 기록은 축약해 보낸다. */
export function requestBody(req: RescueRequest): string {
  return JSON.stringify({
    ...req,
    student: (req.student ?? '').slice(0, 400),
    ask: req.ask === undefined ? undefined : req.ask.slice(0, 200),
    record: compactRecord(req.record),
  })
}

/** 구조대 호출. 통신·응답 오류는 모두 질문 카드(source:'card')로 대체한다. */
export async function callRescue(req: RescueRequest, signal?: AbortSignal): Promise<RescueResponse> {
  try {
    const res = await fetch('/api/rescue', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: requestBody(req),
      signal,
    })
    const json = (await res.json()) as RescueResponse | { ok: false }
    if (res.ok && json && json.ok === true) return json
  } catch (e) {
    if (signal?.aborted) throw e
  }
  return localCard(req, 'http')
}
