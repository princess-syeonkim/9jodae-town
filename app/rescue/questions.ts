import type { Lesson, Record6, Run } from '../shared/contract.ts'
import { getSignalItems } from './signals.ts'

export type QuestionType =
  | 'observe'
  | 'compare-position'
  | 'social-criteria'
  | 'predict-actual'
  | 'control'
  | 'placement'
  | 'position'

const ANSWER_REQUEST = /(정답|답\s*(좀|을)?\s*(알려|말해|줘)|알려\s*줘|대신\s*(해|만들|풀)|도안|설계도?\s*(줘|알려)|어떻게\s*만들어)/

export const requestsAnswer = (s: string) => ANSWER_REQUEST.test(s)

const LOCATION_WORDS = ['가운데', '중앙', '왼쪽', '오른쪽', '양쪽', '아래', '위쪽', '끝', '모서리', '연결', '삼각형', '막대', '처짐', '다리', '도로', '지지']
const EVIDENCE_WORDS = /(가운데|중앙|왼쪽|오른쪽|양쪽|아래|위쪽|끝|모서리|연결|삼각형|막대|그림|그래프|처짐|구간)/
const STOP = /^(생각|때문|이라|라고|그리고|그래서|하지만|같아|같은|조금|너무|많이|정말|우리|내가|저는|제가)/

export function runsOf(r: Record6): Run[] {
  const all = [r.labRun, r.first, ...(r.history ?? []), r.last].filter(Boolean) as Run[]
  return all.filter((x, i) => all.findIndex((y) => y.id === x.id) === i)
}

// 학생 글에서 인용해도 안전한 한글 단어 하나. 숫자·기호가 섞인 토큰은 버린다.
export function pickQuote(student: string): string | null {
  const text = student ?? ''
  const found = [...LOCATION_WORDS]
    .sort((a, b) => b.length - a.length)
    .find((w) => text.includes(w))
  if (found) return found
  for (const m of text.match(/[가-힣]+/g) ?? []) {
    let w = m
    if (w.length > 2 && /[이가은는을를에의도로]$/.test(w)) w = w.slice(0, -1)
    if (w.length >= 2 && w.length <= 8 && !STOP.test(w)) return w
  }
  return null
}

export type TypeInput = { lesson: Lesson; record: Record6; student: string; ask?: string }

export function decideQuestionType({ lesson, record, student, ask }: TypeInput): QuestionType {
  const runs = runsOf(record)
  const social = lesson === 1 || lesson === 2 || lesson === 6
  if (!social && runs.length === 0) return 'observe'
  if (requestsAnswer(ask ?? '')) return social ? 'social-criteria' : 'compare-position'
  if (social) return 'social-criteria'
  if (lesson === 5 && record.first && record.last && record.first.id !== record.last.id) return 'predict-actual'
  if (getSignalItems(record).some((s) => s.id === 'multi-change')) return 'control'
  if (!EVIDENCE_WORDS.test(student ?? '')) return 'placement'
  return 'position'
}

export function questionCard(type: QuestionType, quote: string | null, twoResults: boolean): string {
  const lead = quote ? `${quote}라고 적었네. ` : ''
  switch (type) {
    case 'observe':
      return '먼저 화면의 그림을 보고, 눈에 띈 곳을 한 군데만 말해 줄래?'
    case 'compare-position':
      return twoResults
        ? '답을 바로 주기보다 같이 찾아보자. 두 그림에서 처짐이 달라 보이는 위치는 어디야?'
        : '답을 바로 주기보다 같이 찾아보자. 한 그림에서 처짐이 가장 커 보이는 위치는 어디야?'
    case 'social-criteria':
      return `${lead}이 판단을 보여 주는 성공 기준과 근거는 무엇이야?`
    case 'predict-actual':
      return `${lead}고치기 전에 예상한 것과 실제 결과는 어디가 달랐어?`
    case 'control':
      return `${lead}두 실험을 비교하려면 무엇을 같게 두었어?`
    case 'placement':
      return quote ? `${lead}그 근거는 그림의 어디에서 볼 수 있어?` : '네 생각의 근거는 그림의 어디에서 볼 수 있어?'
    case 'position':
      return twoResults
        ? `${lead}두 그림에서 그 위치의 처짐은 어떻게 달랐어?`
        : `${lead}이 그림에서 그 위치는 어떻게 보였어?`
  }
}

// 자료가 없을 때와 정답 요구 대응 질문은 학생 표현 인용을 요구하지 않는다.
export const mustQuote = (type: QuestionType, quote: string | null) =>
  type === 'observe' || type === 'compare-position' ? null : quote

export const HELP_CHOICES = ['같이 찾아줘', '힌트만 줘', '내가 해볼게'] as const
export const REACTION_CHOICES = ['생각이 바뀌었어요', '더 확인해 볼래요', '제 생각은 달라요'] as const
export const REACTION_TO_CHOICE = {
  '생각이 바뀌었어요': 'accept',
  '더 확인해 볼래요': 'hold',
  '제 생각은 달라요': 'reject',
} as const

// 코치 잠금: 차시별로 실제 학생 서술이 있어야 질문이 열린다.
export const LOCK_REASON: Record<Lesson, string> = {
  1: '',
  2: '먼저 문제 정의를 네 말로 써 보면 질문이 열려요.',
  3: '먼저 우리 모둠 전략을 써 보면 질문이 열려요.',
  4: '먼저 결과에 대한 네 해석을 써 보면 질문이 열려요.',
  5: '먼저 결과에 대한 네 해석을 써 보면 질문이 열려요.',
  6: '먼저 자기평가를 써 보면 질문이 열려요.',
}

export function coachLocked(lesson: Lesson, student: string): { locked: boolean; reason: string } {
  if (lesson === 1) return { locked: true, reason: '1차시에는 질문 도움이 없어요. 기능 안내는 언제든 물어봐요.' }
  const locked = !(student ?? '').trim()
  return { locked, reason: locked ? LOCK_REASON[lesson] : '' }
}
