import type { Lesson, Record6 } from '../shared/contract'

export const LESSONS: { n: Lesson; place: string; title: string; subject: string }[] = [
  { n: 1, place: '마을 조사소', title: '문제 확인 · 마을 조사', subject: '사회' },
  { n: 2, place: '주민 소통소', title: '문제 확인 · 주민 이야기', subject: '사회' },
  { n: 3, place: '교량 연구소', title: '계획 · 교량 탐구', subject: '기술' },
  { n: 4, place: '설계 공방', title: '실행 · 교량 설계', subject: '기술' },
  { n: 5, place: '교량 제작소', title: '개선 · 교량 제작과 실험', subject: '기술' },
  { n: 6, place: '마을 회의장', title: '평가 · 마을 회의', subject: '사회' },
]
export const LESSON_IDS: Lesson[] = [1, 2, 3, 4, 5, 6]
export const lessonOf = (n: number) => LESSONS[n - 1]

/** 건물 좌표(그림 영역 %). 실제 배경에 맞게 이 한 곳에서만 조정한다. */
export const MAP_RATIO = 3 / 2
export const BUILDING_POS: Record<Lesson, { x: number; y: number }> = {
  1: { x: 26, y: 18 }, 2: { x: 26, y: 48 }, 3: { x: 26, y: 78 },
  4: { x: 74, y: 18 }, 5: { x: 74, y: 48 }, 6: { x: 74, y: 78 },
}
/** 4·5차시 산출물 제출 시 설치되는 상단·하단 교량. */
export const BRIDGE_POS = { top: { y: 33 }, bottom: { y: 63 } }
export const BRIDGE_FOR_LESSON: Partial<Record<Lesson, 'top' | 'bottom'>> = { 4: 'top', 5: 'bottom' }

export const IMG = {
  base: '/images/village/town-base.png',
  building: (n: Lesson) => `/images/village/building-0${n}.png`,
  bridgeFlat: '/images/village/bridge-flat.png',
  bridgeTruss: '/images/village/bridge-truss.png',
}

export const GROUPS = [1, 2, 3, 4, 5, 6, 7, 8]

export function progressOf(r: Record6) {
  const done = r.completed.length
  const bridges = (r.completed.includes(4) ? 1 : 0) + (r.completed.includes(5) ? 1 : 0)
  return { done, bridges }
}

export function currentLesson(r: Record6, open: Lesson[]): Lesson | null {
  for (const n of LESSON_IDS) if (open.includes(n) && !r.completed.includes(n)) return n
  return null
}

/** 학생 기록에서 다음 차시가 근거로 쓸 수 있는 문장을 모은다. */
export function linkTexts(r: Record6): string[] {
  const out: string[] = []
  r.marks.forEach(m => m.note && out.push(`조사: ${m.place} ${m.note}`))
  r.interviews.forEach(i => i.answer && out.push(`주민(${i.resident}): ${i.answer}`))
  if (r.problem) out.push(`문제: ${r.problem}`)
  if (r.priority) out.push(`우선순위: ${r.priority}`)
  r.criteria.forEach(c => out.push(`기준: ${c}`))
  return out
}

export const LESSON_PHASES: Record<Lesson, string[]> = {
  1: [], 2: [], 3: [], 4: ['L4:design', 'L4:present', 'L4:test', 'L4:compare'],
  5: ['L5:prep', 'L5:draw', 'L5:connect', 'L5:create', 'L5:drive', 'L5:improve'], 6: [],
}

const PHASE_NAMES: Record<string, string> = {
  'L4:design': '4차시 설계', 'L4:present': '4차시 발표', 'L4:test': '4차시 실험', 'L4:compare': '4차시 비교',
  'L5:prep': '5차시 복원·준비', 'L5:draw': '5차시 DRAW', 'L5:connect': '5차시 CONNECT',
  'L5:create': '5차시 CREATE', 'L5:drive': '5차시 DRIVE', 'L5:improve': '5차시 개선·비교',
}
export const phaseName = (p: string) => PHASE_NAMES[p] ?? p
