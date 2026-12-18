import type { Lesson, Record6 } from '../shared/contract'
import { ASSETS } from '../shared/assets'
import { LESSONS as LESSON_DEFS } from '../lessons/data'
import { STEPS as DRIVE_STEPS } from '../drive/logic'

export const LESSONS: { n: Lesson; place: string; title: string; subject: string }[] = [
  { n: 1, place: '마을 조사소', title: '문제 확인 · 마을 조사', subject: '사회' },
  { n: 2, place: '주민 소통관', title: '문제 확인 · 주민 이야기', subject: '사회' },
  { n: 3, place: '교량 연구소', title: '계획 · 교량 탐구', subject: '기술·가정' },
  { n: 4, place: '교량 설계소', title: '실행 · 교량 설계', subject: '기술·가정' },
  { n: 5, place: '교량 공방', title: '개선 · 교량 제작과 실험', subject: '기술·가정' },
  { n: 6, place: '마을 회의장', title: '평가 · 마을 회의', subject: '사회' },
]
export const LESSON_IDS: Lesson[] = [1, 2, 3, 4, 5, 6]
export const lessonOf = (n: number) => LESSONS[n - 1]

/** 마을 배경 그림(1536×1024) 비율. */
export const MAP_RATIO = 3 / 2
/**
 * 학습 공간 영역(배경 그림 기준 %, 좌측 상단 원점). 배경에 맞게 이 한 곳에서만 조정한다.
 * painted: 배경에 건물이 그려져 있음 / 아니면 표지판(art)을 얹는다.
 */
export type Site = { left: number; top: number; w: number; h: number; painted: boolean; art?: string }
export const SITES: Record<Lesson, Site> = {
  1: { left: 14, top: 6, w: 23, h: 29, painted: true },
  2: { left: 23, top: 35, w: 12, h: 13, painted: false, art: ASSETS.resident.elder },
  3: { left: 64, top: 4, w: 25, h: 31, painted: true },
  4: { left: 61, top: 35, w: 10, h: 10, painted: false, art: ASSETS.drive.draw },
  5: { left: 10, top: 49, w: 25, h: 31, painted: true },
  6: { left: 67, top: 45, w: 25, h: 37, painted: true },
}
/** 4·5차시 산출물 제출 시 설치되는 상단·하단 교량(배경의 끊긴 길 높이 %). */
export const BRIDGE_POS = { top: { y: 37 }, bottom: { y: 82 } }
export const BRIDGE_FOR_LESSON: Partial<Record<Lesson, 'top' | 'bottom'>> = { 4: 'top', 5: 'bottom' }

export const IMG = { base: ASSETS.village }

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

/** 판단·인터뷰 기록 추가: 직전 항목과 같으면(재전송·두 번 누름) 원래 배열을 그대로 돌려준다. */
export function appendOnce<T>(list: T[], item: T): T[] {
  const last = list[list.length - 1]
  return last !== undefined && JSON.stringify(last) === JSON.stringify(item) ? list : [...list, item]
}

/** 교사 진행 신호 "L{n}:{stepId}": 실제 수업 단계 id(lessons/data, drive/logic)에서 만든다. */
const stepPhases = (n: Exclude<Lesson, 5>) => LESSON_DEFS[n].steps.map(st => `L${n}:${st.id}`)
export const LESSON_PHASES: Record<Lesson, string[]> = {
  1: stepPhases(1), 2: stepPhases(2), 3: stepPhases(3), 4: stepPhases(4),
  5: DRIVE_STEPS.map(st => st.id), 6: stepPhases(6),
}

export const PHASE_NAMES: Record<string, string> = Object.fromEntries([
  ...([1, 2, 3, 4, 6] as const).flatMap(n => LESSON_DEFS[n].steps.map(st => [`L${n}:${st.id}`, `${n}차시 ${st.title}`])),
  ...DRIVE_STEPS.map(st => [st.id, `5차시 ${st.label}`]),
])
export const phaseName = (p: string) => PHASE_NAMES[p] ?? p
export function parsePhase(p: string): { lesson: Lesson; step: string } | null {
  const m = /^L([1-6]):(.+)$/.exec(p)
  return m ? { lesson: Number(m[1]) as Lesson, step: m[2] } : null
}
