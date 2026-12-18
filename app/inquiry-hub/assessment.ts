import type { Record6 } from '../shared/contract'
import { emptyRecord } from '../shared/defaults'
import { VEHICLE_LABEL } from '../shared/config'
import type { TeacherFeedback } from './feedback'
import { describeExperiment, experimentsOf } from './evidence'

export type Level3 = 'full' | 'partial' | 'lack'
export const LEVEL_LABEL: Record<Level3, string> = { full: '충족', partial: '일부', lack: '부족' }
export const TEACHER_LEVEL_LABEL: Record<Level3, string> = { full: '충분', partial: '일부', lack: '지원 필요' }

export const TEACHER_ELEMENTS = [
  { id: 'problem', label: '문제 정의' },
  { id: 'principle', label: '구조 원리 적용' },
  { id: 'evidence', label: '근거 기반 개선과 판단' },
  { id: 'social', label: '사회적 타당성' },
] as const
export type ElementId = (typeof TEACHER_ELEMENTS)[number]['id']

export type SelfItem = { criterion: string; level: Level3 | null; evidence: string }
export type ThoughtShift = { before: string; after: string }
export type PeerReview = { target: number; question: string; improvement: string }
export type TeacherEval = Partial<Record<ElementId, { level: Level3; note: string }>>
export type TeacherDirect = { feedback: string }
/** 학생이 확정하는 제안서의 직접 입력 칸. 성취 기준과 실험 결과는 기록에서 가져와 보여 준다. */
export type ProposalDraft = { target: string; resource: string; sdg: string; limits: string; audience: string; opinion: string }
export type Assessments = { self: SelfItem[]; shift: ThoughtShift; peer: PeerReview | null; teacher: TeacherEval; direct: TeacherDirect; proposal: ProposalDraft }

export const emptyProposal = (): ProposalDraft => ({ target: '', resource: '', sdg: '', limits: '', audience: '', opinion: '' })
export const emptyAssessments = (): Assessments => ({ self: [], shift: { before: '', after: '' }, peer: null, teacher: {}, direct: { feedback: '' }, proposal: emptyProposal() })

/** 저장 중 비어 있는 칸이 있는 옛 평가 기록도 안전하게 읽는다. */
export const restoreAssessments = (x: Partial<Assessments> | null | undefined): Assessments => ({ ...emptyAssessments(), ...(x ?? {}), proposal: { ...emptyProposal(), ...(x?.proposal ?? {}) } })

/** 옛 본선 레코드(필드 일부 없음)를 현재 계약의 기본값으로 채운다. 있는 값은 그대로 둔다. */
export function restoreRecord(old: Partial<Record6> | null | undefined): Record6 {
  const base = emptyRecord()
  const o = old ?? {}
  return {
    ...base, ...o,
    marks: Array.isArray(o.marks) ? o.marks : base.marks,
    interviews: Array.isArray(o.interviews) ? o.interviews : base.interviews,
    criteria: Array.isArray(o.criteria) ? o.criteria : base.criteria,
    ideas: Array.isArray(o.ideas) ? o.ideas : base.ideas,
    decisions: Array.isArray(o.decisions) ? o.decisions : [],
    reflection: Array.isArray(o.reflection) ? o.reflection : base.reflection,
    notes: o.notes && typeof o.notes === 'object' ? o.notes : {},
    completed: Array.isArray(o.completed) ? o.completed : [],
  }
}

/** 자기평가 칸: 2차시 성공 기준마다 하나. 기준이 없으면 비어 있다. */
export function selfItemsFor(rec: Record6, saved: SelfItem[] = []): SelfItem[] {
  return rec.criteria.filter((c) => c.trim()).map((c) => saved.find((s) => s.criterion === c) ?? { criterion: c, level: null, evidence: '' })
}

export function validateSelf(items: SelfItem[], shift?: ThoughtShift): { ok: boolean; missing: string[] } {
  const missing: string[] = []
  for (const i of items) {
    if (!i.level) missing.push(`${i.criterion}: 수준`)
    else if (!i.evidence.trim()) missing.push(`${i.criterion}: 근거`)
  }
  if (shift && (!shift.before.trim() || !shift.after.trim())) missing.push('생각 변화: 실험 전·후')
  return { ok: items.length > 0 && missing.length === 0, missing }
}

/** 동료평가가 볼 수 있는 것은 다른 모둠의 공개 제안서뿐이다. */
export function peerSources(groups: Partial<Record<number, Record6>>, me: number): { group: number; proposal: string }[] {
  return Object.entries(groups)
    .map(([g, r]) => ({ group: Number(g), proposal: (r?.proposal ?? '').trim() }))
    .filter((x) => x.group !== me && x.proposal)
}

export function validatePeer(p: PeerReview | null, me: number, allowed: number[]): { ok: boolean; reasons: string[] } {
  const reasons: string[] = []
  if (!p) return { ok: false, reasons: ['empty'] }
  if (p.target === me) reasons.push('own-group')
  if (!allowed.includes(p.target)) reasons.push('target-not-public')
  const q = p.question.trim()
  if (!q) reasons.push('question-empty')
  else if ((q.match(/[?？]/g) ?? []).length !== 1) reasons.push('question-count')
  if (!p.improvement.trim()) reasons.push('improvement-empty')
  return { ok: reasons.length === 0, reasons }
}

export type Slot = { team: number; startSec: number; talkSec: number; qaSec: number; moveSec: number }

/** 8팀이 15분 안에 끝나도록 1분 발표, 질의응답, 자리 바꿈 시간을 나눈다. 시간이 모자라면 ok=false. */
export function presentationPlan(teams = 8, totalMin = 15, talkSec = 60, moveSec = 5): { ok: boolean; slots: Slot[]; qaSec: number; endSec: number } {
  const per = Math.floor((totalMin * 60) / teams)
  const qaSec = per - talkSec - moveSec
  const slots: Slot[] = Array.from({ length: teams }, (_, i) => ({ team: i + 1, startSec: i * per, talkSec, qaSec, moveSec }))
  const endSec = teams * per
  return { ok: qaSec >= 20 && endSec <= totalMin * 60, slots, qaSec, endSec }
}

/** 교사 평가는 교사 입력만 저장한다. AI가 채우는 경로는 없다. */
export function setTeacherLevel(t: TeacherEval, el: ElementId, level: Level3, note: string): TeacherEval {
  return { ...t, [el]: { level, note: note.trim() } }
}

export function validateTeacherEval(t: TeacherEval): { ok: boolean; missing: string[] } {
  const missing = TEACHER_ELEMENTS.filter((e) => !t[e.id]).map((e) => e.label)
  const noNote = TEACHER_ELEMENTS.filter((e) => t[e.id] && !t[e.id]!.note.trim()).map((e) => `${e.label}: 근거`)
  return { ok: missing.length === 0 && noNote.length === 0, missing: [...missing, ...noNote] }
}

export const PROPOSAL_LABEL: Record<keyof ProposalDraft, string> = {
  target: '복구 대상', resource: '자원 사용', sdg: 'SDG 11 연결', limits: '남은 한계', audience: '의견을 낼 사람', opinion: '전할 의견',
}

/** 제안서에 필요한 칸 확인. 성취 기준과 실험 결과가 기록에 없으면 확정할 수 없다. */
export function validateProposal(rec: Record6, d: ProposalDraft): { ok: boolean; missing: string[] } {
  const missing: string[] = (Object.keys(PROPOSAL_LABEL) as (keyof ProposalDraft)[]).filter((k) => !d[k].trim()).map((k) => PROPOSAL_LABEL[k])
  if (!rec.criteria.some((c) => c.trim())) missing.push('성공 기준(2차시)')
  if (experimentsOf(rec).length === 0) missing.push('실험 결과')
  return { ok: missing.length === 0, missing }
}

/** 제안서 문서와 레코드에 되돌려 줄 필드. 호스트는 patch로 저장한다. */
export function composeProposal(rec: Record6, d: ProposalDraft): { text: string; patch: Pick<Record6, 'proposal' | 'sdg' | 'limits' | 'action'> } {
  const ex = experimentsOf(rec)
  const result = ex.length ? ex.map((e) => `${e.lessonLabel} ${describeExperiment(e, false)}`).join(' / ') : '실험 기록 없음'
  const text = [
    `복구 대상: ${d.target.trim()}`,
    `성공 기준: ${rec.criteria.filter((c) => c.trim()).join(' / ')}`,
    `실험 결과: ${result}`,
    `자원 사용: ${d.resource.trim()}`,
    `SDG 11: ${d.sdg.trim().replace(/^SDG\s*11\s*[:\-–]?\s*/i, '') || d.sdg.trim()}`,
    `남은 한계: ${d.limits.trim()}`,
    `의견 전달: ${d.audience.trim()}에게 ${d.opinion.trim()}`,
  ].join('\n')
  return { text, patch: { proposal: text, sdg: d.sdg.trim(), limits: d.limits.trim(), action: `${d.audience.trim()}에게 ${d.opinion.trim()}` } }
}

/** 실명 없는 A·B·C 개인 성찰. 이름 칸이 없고 위치만 바꿔 저장한다. */
export const REFLECTION_SLOTS = ['A', 'B', 'C'] as const
export function setReflection(list: string[], index: number, text: string): string[] {
  const out = [...list]
  while (out.length < REFLECTION_SLOTS.length) out.push('')
  if (index < 0 || index >= REFLECTION_SLOTS.length) return out
  out[index] = text
  return out
}

export type Audience = 'teacher' | 'public'
export type PortfolioRow = { label: string; text: string | null; private?: boolean; runId?: string }
export type PortfolioSection = { lesson: number; title: string; rows: PortfolioRow[] }

const txt = (s: string | undefined | null) => (s && s.trim() ? s.trim() : null)
const CHOICE_LABEL = { accept: '생각이 바뀌었어요', hold: '더 확인할래요', reject: '제 생각은 달라요' } as const

/**
 * 누적 포트폴리오(차시는 Record6 계약을 따른다). 쓰지 않은 칸은 null로 남기고, 공개용에서는 인터뷰 원문·개별 판단·
 * 교사 메모·개인 성찰·교사 평가·교사 발문을 아예 만들지 않는다. 실험 결과는 공통 엔진 출력의 요약이다.
 */
export function buildPortfolio(rec: Record6, a: Assessments, fb: TeacherFeedback[], audience: Audience): PortfolioSection[] {
  const T = audience === 'teacher'
  const ex = experimentsOf(rec)
  const exRow = (label: string, e: (typeof ex)[number] | undefined): PortfolioRow => ({ label, text: e ? describeExperiment(e, T) : null, runId: e?.id })
  const lab = ex.find((e) => e.stage === 'lab')
  const first = ex.find((e) => e.stage === 'first')
  const tries = ex.filter((e) => e.stage === 'trial')
  const retests = ex.filter((e) => e.stage === 'retest')
  const fbRows = (lesson: number): PortfolioRow[] =>
    !T ? [] : fb.filter((f) => (f.lesson >= 1 && f.lesson <= 6 ? f.lesson : 5) === lesson).map((f) => ({ label: '교사 발문과 학생 답', text: `${f.body} → ${f.studentReply?.text ?? '답 미작성'}`, private: true }))
  const decisionRows: PortfolioRow[] = !T ? [] : (rec.decisions ?? []).map((d) => ({
    label: `${d.lesson}차시 AI 질문에 대한 판단(${CHOICE_LABEL[d.choice]})`, text: `${d.reason} / 근거: ${d.evidence}`, private: true,
  }))
  const reflection = rec.reflection ?? []
  const self: PortfolioRow[] = a.self.map((s) => ({ label: `자기평가: ${s.criterion}`, text: s.level ? `${LEVEL_LABEL[s.level]} — ${s.evidence || '근거 미작성'}` : null, private: true }))

  return [
    { lesson: 1, title: '문제 발견(피해 지도)', rows: [{ label: '피해 지도 표시', text: rec.marks?.length ? rec.marks.map((m) => `${m.place}${m.note.trim() ? `: ${m.note.trim()}` : ''}`).join(' / ') : null }] },
    {
      lesson: 2, title: '이해와 기준',
      rows: [
        { label: '문제 한 줄', text: txt(rec.problem) },
        { label: '필요', text: txt(rec.needs) },
        { label: '우선순위', text: txt(rec.priority) },
        { label: '성공 기준', text: rec.criteria.some((c) => c.trim()) ? rec.criteria.filter((c) => c.trim()).join(' / ') : null },
        { label: '선택한 차량', text: rec.vehicle ? VEHICLE_LABEL[rec.vehicle] : null },
        ...(T ? (rec.interviews ?? []).map((i) => ({ label: '인터뷰 원문(가상 주민)', text: `${i.ask} → ${i.answer}`, private: true })) : []),
        ...fbRows(2),
      ],
    },
    { lesson: 3, title: '대안 설계', rows: [{ label: '후보 설계', text: rec.ideas?.length ? `${rec.ideas.length}개` : null }, { label: '우리 모둠 전략', text: txt(rec.strategy) }, { label: '예측', text: txt(rec.prediction) }, ...fbRows(3)] },
    { lesson: 4, title: '시험과 해석', rows: [exRow('평면 실험 결과', lab), { label: '해석', text: txt(rec.interpretation) }, { label: '고칠 계획', text: txt(rec.plan) }, ...fbRows(4)] },
    {
      lesson: 5, title: '입체 개선과 재실험',
      rows: [
        { label: '예측', text: txt(rec.drivePrediction) },
        exRow('최초 실험', first),
        ...tries.map((e) => exRow('중간 시도', e)),
        ...(retests.length ? retests.map((e) => exRow('재실험', e)) : [exRow('재실험', undefined)]),
        { label: '다리 이름', text: txt(rec.bridgeName) },
        { label: '해석', text: txt(rec.driveInterpretation) },
        ...decisionRows,
        ...fbRows(5),
      ],
    },
    {
      lesson: 6, title: '제안과 평가',
      rows: [
        { label: '제안서', text: txt(rec.proposal) },
        { label: 'SDG 11 연결', text: txt(rec.sdg) },
        { label: '근거와 정당화', text: txt(rec.justification) },
        { label: '남은 한계', text: txt(rec.limits) },
        { label: '실천 의견', text: txt(rec.action) },
        ...fbRows(6),
        ...(T ? [
          ...REFLECTION_SLOTS.map((k, i) => ({ label: `개인 성찰 ${k}`, text: txt(reflection[i]), private: true })),
          { label: '교사 메모', text: txt(rec.notes?.[6]), private: true },
          ...self,
          { label: '생각 변화', text: a.shift.before.trim() || a.shift.after.trim() ? `실험 전: ${a.shift.before.trim() || '미작성'} → 실험 후: ${a.shift.after.trim() || '미작성'}` : null, private: true },
          { label: '동료평가', text: a.peer ? `${a.peer.target}모둠 제안서에 질문: ${a.peer.question} / 개선 의견: ${a.peer.improvement}` : null, private: true },
          ...TEACHER_ELEMENTS.map((e) => ({ label: `교사평가: ${e.label}`, text: a.teacher[e.id] ? `${TEACHER_LEVEL_LABEL[a.teacher[e.id]!.level]}${a.teacher[e.id]!.note ? ` — ${a.teacher[e.id]!.note}` : ''}` : null, private: true })),
          { label: '교사 직접 피드백', text: txt(a.direct.feedback), private: true },
        ] : []),
      ],
    },
  ]
}
