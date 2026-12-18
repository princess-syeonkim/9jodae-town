export type Verdict = { ok: boolean; reasons: string[] }

const NUMBER_UNIT = /[0-9０-９]|%|퍼센트|(밀리|센티|킬로)?(미터|그램|뉴턴)|\b(kg|cm|mm|N)\b|(?<![가-힣])[일이삼사오육칠팔구십백천]\s*(개|번|배|도|명)(?![가-힣])/
const IMPERATIVE = /(하세요|으세요|세요|해라|해\s*봐|해\s*보렴|하렴|하십시오|하십시요|하거라|해야\s*(해|한다|합니다))[.!?\s]*$/
const BLUEPRINT = /(정답은|답은|도안|설계도|이렇게\s*(만들|연결|설계|하면)|삼각형으로\s*(만들|연결|바꿔)|막대를\s*[^.?!]*(추가|더\s*넣|넣어))/
const ASSERTION = /(반드시|확실히|분명히|틀렸|정답이야|안전해|안전합니다|무너질|통과했|통과야|합격)/
const VERDICT = /(합격|불합격|통과|점수|나쁜|잘못했|훌륭)/
const SOLUTION = /(해결책|대안은|해야\s*합니다|해야\s*해요|정답)/

const sentences = (t: string) => t.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean)
const qCount = (t: string) => (t.match(/[?？]/g) ?? []).length

export function validateCoach(text: string, quote: string | null): Verdict {
  const t = (text ?? '').trim()
  const reasons: string[] = []
  if (!t) return { ok: false, reasons: ['empty'] }
  if (t.length > 90) reasons.push('too-long')
  if (NUMBER_UNIT.test(t)) reasons.push('number-or-unit')
  if (sentences(t).some((s) => IMPERATIVE.test(s))) reasons.push('imperative')
  if (BLUEPRINT.test(t)) reasons.push('answer-blueprint')
  if (qCount(t) !== 1) reasons.push('question-count')
  if (ASSERTION.test(t)) reasons.push('unsupported-assertion')
  if (quote && !t.includes(quote)) reasons.push('student-expression-missing')
  return { ok: reasons.length === 0, reasons }
}

export function validateResident(text: string): Verdict {
  const t = (text ?? '').trim()
  const reasons: string[] = []
  if (!t) reasons.push('empty')
  if (sentences(t).length > 2 || t.length > 120) reasons.push('too-long')
  if (/[0-9０-９]|%|퍼센트|통계|조사에 따르면/.test(t)) reasons.push('fake-statistics')
  if (SOLUTION.test(t)) reasons.push('solution-or-answer')
  if (qCount(t) > 1) reasons.push('question-count')
  return { ok: reasons.length === 0, reasons }
}

export function validateTeacher(text: string): Verdict {
  const t = (text ?? '').trim()
  const reasons: string[] = []
  if (!t) reasons.push('empty')
  if (t.length > 140) reasons.push('too-long')
  if (qCount(t) !== 1) reasons.push('question-count')
  if (VERDICT.test(t)) reasons.push('verdict')
  if (/[0-9０-９]/.test(t)) reasons.push('number-or-unit')
  return { ok: reasons.length === 0, reasons }
}

export function validateTour(text: string): Verdict {
  const t = (text ?? '').trim()
  const reasons: string[] = []
  if (!t) reasons.push('empty')
  if (sentences(t).length > 3 || t.length > 160) reasons.push('too-long')
  if (/(지워|삭제|덮어|바꿔 줄게|수정해 줄게)/.test(t)) reasons.push('record-change')
  return { ok: reasons.length === 0, reasons }
}
