import type { Lesson, Record6 } from '../shared/contract'
import {
  coachLocked, decideQuestionType, mustQuote, pickQuote, questionCard, requestsAnswer, type QuestionType,
} from '../rescue/questions'
import { sanitize } from '../rescue/sanitize'
import { summarize, type EvidenceSummary } from './evidence'

export type SupportMode = 'together' | 'hint' | 'self'
/** 도움 기록은 점수나 등급이 아니라, 다음 제안을 바꾸는 데만 쓴다. */
export type SupportEvent = 'together' | 'hint' | 'self' | 'unclear-question' | 'empty-evidence' | 'self-planned'

export const SUPPORT_LABEL: Record<SupportMode, string> = {
  together: '같이 찾아줘', hint: '힌트만 줘', self: '내가 해볼게',
}

/** 잠금 상태에서 학생이 먼저 채워야 할 곳 */
export const FOCUS_LABEL: Record<Lesson, string> = {
  1: '', 2: '문제 정의 입력창', 3: '우리 모둠 전략 입력창', 4: '결과 해석 입력창', 5: '결과 해석 입력창', 6: '자기평가 입력창',
}

const COMMAND_END = /(해\s*줘|해\s*라|알려\s*줘|말해\s*줘|써\s*줘|만들어\s*줘|보여\s*줘|하세요|해\s*봐|줘|해)\s*[.!?]*$/
const LOOSE: RegExp[] = [
  /가\s*운\s*[데대]/, /오\s*른\s*[쪽족]/, /왼\s*[쪽족]/, /처\s*짐/, /휘\s*[어었]\S*/, /양\s*쪽/, /연\s*결/, /삼\s*각\s*형/, /막\s*대/, /모\s*서\s*리/,
]

/** 개인정보를 가리고, 명령문뿐이면 인용하지 않는다. 띄어쓰기·흔한 맞춤법 실수를 너그럽게 본다. */
export function safeQuote(student: string): string | null {
  const clean = sanitize(student, 400).replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!clean) return null
  const parts = clean.split(/(?<=[.!?])\s+/).filter(Boolean)
  if (parts.length > 0 && parts.every((p) => COMMAND_END.test(p.trim()))) return null
  for (const re of LOOSE) {
    const m = clean.match(re)
    if (m) return m[0].replace(/\s+/g, '')
  }
  return pickQuote(clean)
}

export type FadingOffer = { kind: 'offer-help' | 'offer-self'; text: string }

/** 반복 어려움이면 도움을 다시 제안하고, 스스로 계획했으면 직접 해볼 것을 제안한다. 횟수로 서열을 만들지 않는다. */
export function fadingOffer(events: SupportEvent[], selfPlanned: boolean): FadingOffer | null {
  const difficulty = events.filter((e) => e === 'unclear-question' || e === 'empty-evidence')
  const lastHelpIdx = Math.max(events.lastIndexOf('together'), events.lastIndexOf('hint'))
  const recentDifficulty = events.slice(lastHelpIdx + 1).filter((e) => e === 'unclear-question' || e === 'empty-evidence')
  if (difficulty.length >= 2 && recentDifficulty.length >= 2) {
    return { kind: 'offer-help', text: '조금 막히는 것 같아. 같이 찾아볼까, 힌트만 줄까?' }
  }
  if ((selfPlanned || events.includes('self-planned')) && recentDifficulty.length === 0) {
    return { kind: 'offer-self', text: '계획을 스스로 세웠네. 이번에는 직접 해볼래?' }
  }
  return null
}

const EXTRA_ANSWER_REQUEST = /(답\s*만|그냥\s*(알려|말해)|맞는\s*(게|거|것)\s*뭐|뭐가\s*정답)/
/** 구조대 요청 감지에 빠지는 표현(“답만 말해줘” 등)을 보완한다. */
export const askedForAnswer = (s: string) => requestsAnswer(s) || EXTRA_ANSWER_REQUEST.test(s)

export type CoachPlan = {
  state: 'locked' | 'ready'
  lockReason: string
  focus: string
  type: QuestionType | null
  quote: string | null
  /** 서버가 카드 모드일 때 화면에 보여 줄 질문(한 번에 하나) */
  card: string
  /** 같이 찾아줘일 때 덧붙일 관찰 단서 */
  cue: string | null
  answerRequested: boolean
  /** 정답 요구에 답을 주지 않고 자료로 돌려보낸다는 안내 */
  redirect: string | null
  evidence: EvidenceSummary
  comparing: boolean
}

export type CoachInput = { lesson: Lesson; record: Record6; student: string; ask?: string; support: SupportMode }

export function hintQuestion(quote: string | null): string {
  return quote ? `${quote}라고 적었는데, 그 근거가 그림 어디에 보여?` : '그렇게 생각한 근거가 그림 어디에 보여?'
}

/** 질문 잠금, 학생 표현 인용, 정답 요구 대응을 한곳에서 정한다. 외부 호출 없는 순수 함수. */
export function planCoach({ lesson, record, student, ask, support }: CoachInput): CoachPlan {
  const evidence = summarize(record)
  const lock = coachLocked(lesson, student)
  const empty: CoachPlan = {
    state: 'locked', lockReason: lock.reason, focus: FOCUS_LABEL[lesson], type: null, quote: null, card: '', cue: null,
    answerRequested: false, redirect: null, evidence, comparing: false,
  }
  if (lock.locked) return empty
  const answerRequested = askedForAnswer(ask ?? '')
  const type = decideQuestionType({ lesson, record, student, ask })
  const quote = safeQuote(student)
  const used = mustQuote(type, quote)
  const comparing = evidence.contrast?.comparable === true
  const card = support === 'hint' ? hintQuestion(used) : questionCard(type, used, comparing)
  const cue = support === 'together' ? evidence.cue : null
  const redirect = answerRequested
    ? '정답은 내가 대신 말하지 않을게. 대신 아래 질문으로 원자료를 다시 확인해 보자.'
    : null
  return { ...empty, state: 'ready', lockReason: '', focus: '', type, quote: used, card, cue, answerRequested, redirect, comparing }
}
