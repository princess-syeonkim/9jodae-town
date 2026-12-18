// 발표 모드의 순수 로직. 화면과 분리해 두어 화면 없이 시험할 수 있다.
import type { Design, Lesson, Point, Record6, Run } from '../shared/contract'
import { comparable, designHash, run as engineRun } from '../shared/engine'
import { MATERIAL_LIMIT_M, VEHICLE_LABEL } from '../shared/config'
import { addEdge, pickDraft, pointId } from '../drive/logic'
import { changeOne, RETEST_OPTIONS } from '../inquiry-hub/retest'
import { whereWord } from '../inquiry-hub/evidence'
import {
  compareVerdict, diffDesign, isNormal, NOTE, notes5Patch, readPlan5, readReason, reasonPatch, targetOf, type Verdict,
} from '../bridge-studio/model'
import { fmtM, fmtPeak, signed } from '../bridge-studio/format'
import { composeFields, draftProposal, goalsFrom, goalsWithoutEvidence, parseFields } from '../lessons/model'

const PT = (x: number, y: number): Point => ({ id: pointId(x, y), x, y })
const filled = (s: string | undefined | null) => (s ?? '').trim() !== ''
const addLesson = (list: Lesson[], n: Lesson): Lesson[] => (list.includes(n) ? list : [...list, n].sort((a, b) => a - b))
const keep = (cur: string | undefined, fallback: string) => (filled(cur) ? (cur as string) : fallback)

// ───────── 5차시 기록 호환 ─────────
// 인애의 BridgeStudio는 개선 계획과 이유를 notes[5]·justification에 쓰고,
// E단계의 6차시 화면은 drivePlan·driveJustification을 읽는다. 둘을 같은 값으로 맞춘다.

export function composePlan(rec: Pick<Record6, 'notes' | 'driveInterpretation'>): string {
  const { where, effect } = readPlan5(rec)
  return [where && `바꿀 위치: ${where}`, effect && `예상 효과: ${effect}`].filter(Boolean).join('\n')
}

/** 새 값이 있고 저장된 값과 다르면 새 값, 학생이 비웠으면 빈 값, 그 밖에는 손대지 않는다(undefined). */
function sync(before: string, after: string, current: string | undefined): string | undefined {
  const now = current ?? ''
  if (after) return after === now ? undefined : after
  return before && now ? '' : undefined
}

/** BridgeStudio가 쓴 변경분에 E단계 호환 필드(drivePlan·driveJustification)를 덧붙인다. 다른 변경은 그대로 둔다. */
export function mirrorOf(rec: Record6, part: Partial<Record6>): Partial<Record6> {
  if (!('notes' in part) && !('justification' in part) && !('driveInterpretation' in part)) return part
  const next: Record6 = { ...rec, ...part }
  const out: Partial<Record6> = { ...part }
  const plan = sync(composePlan(rec), composePlan(next), rec.drivePlan)
  if (plan !== undefined) out.drivePlan = plan
  const reason = sync(readReason(rec), readReason(next), rec.driveJustification)
  if (reason !== undefined) out.driveJustification = reason
  return out
}

// ───────── 처음 설계와 최종 설계 ─────────

/** 재탐구(RetestPanel)로 만든 가정 실험인가: 앞 실험의 설계에 재탐구 선택지 하나만 적용한 결과와 같은 구조다. */
export function fromRetest(prev: Run, cur: Run): boolean {
  if (prev.vehicle !== cur.vehicle) return false
  const target = designHash(cur.design, cur.vehicle)
  return RETEST_OPTIONS.some((o) => {
    const changed = changeOne(prev.design, o.id)
    return !!changed && designHash(changed, prev.vehicle) === target
  })
}

/** blocked: 학생의 마지막 시도가 비교용이 아닐 때(계산 불가·재료 한도 초과) 그 실험. */
export type Trial = { first: Run | null; final: Run | null; retests: Run[]; blocked: Run | null }

/**
 * 5차시의 "처음 실험"과 "학생이 고친 최종 실험". 가정 재탐구는 최종 설계로 치지 않는다.
 * 같은 차량의 실험만 보고, 정상 계산된 것만 비교 대상으로 삼는다. 4차시 버스 실험은 섞지 않는다.
 */
export function trialOf(rec: Pick<Record6, 'first' | 'last' | 'history' | 'vehicle'>): Trial {
  const first = rec.first ?? null
  if (!first) return { first: null, final: null, retests: [], blocked: null }
  const target = targetOf(rec)
  const seq: Run[] = [first]
  const push = (r: Run | null | undefined) => {
    if (!r || (target && r.vehicle !== target)) return
    if (seq[seq.length - 1].id === r.id) return
    seq.push(r)
  }
  for (const h of rec.history ?? []) push(h)
  push(rec.last)
  const student: Run[] = [first]
  const retests: Run[] = []
  for (let i = 1; i < seq.length; i++) {
    const r = seq[i]
    if (fromRetest(seq[i - 1], r)) {
      if (!retests.some((x) => x.id === r.id)) retests.push(r)
    } else if (student[student.length - 1].id !== r.id) {
      student.push(r)
    }
  }
  let final: Run | null = null
  for (let i = student.length - 1; i > 0; i--) {
    if (isNormal(student[i])) {
      final = student[i]
      break
    }
  }
  const latest = student.length > 1 ? student[student.length - 1] : null
  return { first, final, retests, blocked: latest && !isNormal(latest) ? latest : null }
}

/** 비교용이 아닌 시도가 왜 비교에 쓰이지 않는지. 결과를 단정하지 않고 이유만 말한다. */
export const blockedNote = (r: Run): string =>
  r.outcome === 'limit'
    ? `마지막 시도는 재료가 한도 ${MATERIAL_LIMIT_M}m를 넘어서 비교에 쓰지 않아요.`
    : '마지막 시도는 계산이 되지 않아서 처짐을 견줄 수 없어요.'

export type FigureStatus = 'none' | 'waiting' | 'failed' | 'unfair' | 'ok'
export type Figures = {
  status: FigureStatus
  note: string
  verdict: Verdict | null
  peak: { a: number | null; b: number | null; delta: number | null; percent: number | null }
  material: { a: number | null; b: number | null; delta: number | null; limit: number; left: number | null }
}

/** 두 실험의 숫자. 비교할 수 없는 경우(실험 전·계산 불가·조건 다름)에는 변화량을 만들지 않는다. */
export function figures(first: Run | null, final: Run | null, blocked: Run | null = null): Figures {
  const material = {
    a: first ? first.material : null,
    b: final ? final.material : null,
    delta: first && final ? final.material - first.material : null,
    limit: MATERIAL_LIMIT_M,
    left: final ? MATERIAL_LIMIT_M - final.material : first ? MATERIAL_LIMIT_M - first.material : null,
  }
  const peak: Figures['peak'] = { a: first?.peak ?? null, b: final?.peak ?? null, delta: null, percent: null }
  const base = { peak, material, verdict: null as Verdict | null }
  if (!first) return { ...base, status: 'none', note: '아직 첫 실험이 없어요. 공방에서 구급차를 먼저 달려 봐요.' }
  if (!final && blocked) return { ...base, status: 'failed', note: blockedNote(blocked) }
  if (!final) return { ...base, status: 'waiting', note: '고친 설계로 다시 실험하면 두 설계를 견줄 수 있어요.' }
  if (!isNormal(first) || !isNormal(final)) {
    return { ...base, status: 'failed', note: '계산이 안 된 실험이 있어요. 처짐이 어떻게 달라졌는지는 말할 수 없어요.' }
  }
  if (!comparable(first, final)) return { ...base, status: 'unfair', note: '차량이 달라서 두 실험을 견줄 수 없어요.' }
  const verdict = compareVerdict(first, final)
  if (!verdict.fair) return { ...base, verdict, status: 'unfair', note: verdict.text }
  if (first.peak !== null && final.peak !== null) {
    peak.delta = final.peak - first.peak
    peak.percent = first.peak > 0 ? (peak.delta / first.peak) * 100 : null
  }
  return { ...base, verdict, status: 'ok', note: first.peak === 0 ? '처음 처짐이 0이라 비율은 구하지 않아요.' : verdict.text }
}

// ───────── 마을에 다리가 놓였는가 ─────────

export type InstallState = 'none' | 'preview' | 'installed'
export type Install = { state: InstallState; reason: string; design: Design | null }

/**
 * 마을 장면에서 다리 자리를 어떻게 보여 줄지 정한다. 실험 기준을 채우고 5차시를 제출했을 때만 "설치"로 본다.
 * 그 밖에는 이유와 함께 "검토 중 설계 미리보기"로 둔다.
 */
export function installState(rec: Record6): Install {
  const { first, final, blocked } = trialOf(rec)
  if (!first) return { state: 'none', reason: '아직 5차시 실험 기록이 없어요.', design: null }
  const preview = (reason: string): Install => ({ state: 'preview', reason, design: (final ?? first).design })
  if (!final) return preview(blocked ? blockedNote(blocked) : '아직 고친 설계로 다시 실험하지 않았어요.')
  if (rec.vehicle && first.vehicle !== rec.vehicle) return preview(`처음 정한 차량(${VEHICLE_LABEL[rec.vehicle]})으로 실험하지 않았어요.`)
  if (!isNormal(first) || !isNormal(final)) return preview('계산이 안 된 실험이 있어요.')
  if (!comparable(first, final)) return preview('차량이 달라서 두 실험을 견줄 수 없어요.')
  const verdict = compareVerdict(first, final)
  if (!verdict.fair) return preview(verdict.text)
  if (final.material > MATERIAL_LIMIT_M) return preview(`재료 한도 ${MATERIAL_LIMIT_M}m를 넘었어요.`)
  if (first.peak === null || final.peak === null || !(final.peak < first.peak)) return preview('처짐이 줄어들지 않았어요.')
  if (!rec.completed.includes(5)) return preview('기준은 채웠어요. 5차시를 제출하면 다리가 놓여요.')
  return { state: 'installed', reason: '같은 조건에서 처짐을 줄이고 재료 한도 안에서 썼어요.', design: final.design }
}

// ───────── 6차시 제안서 ─────────

const STATEMENT_KEY = '제안 한 문장'
const DRAFT_KEY = '제안서 초안'

export const statementOf = (rec: Pick<Record6, 'notes'>): string => parseFields(rec.notes[6] ?? '')[STATEMENT_KEY] ?? ''

/** notes[n] 안의 항목 하나만 바꾼다. 다른 항목은 그대로 둔다. */
export function noteFieldPatch(rec: Pick<Record6, 'notes'>, lesson: Lesson, key: string, value: string): Pick<Record6, 'notes'> {
  const map = parseFields(rec.notes[lesson] ?? '')
  if (filled(value)) map[key] = value
  else delete map[key]
  return { notes: { ...rec.notes, [lesson]: composeFields(Object.entries(map)) } }
}

export const statementPatch = (rec: Pick<Record6, 'notes'>, text: string) => noteFieldPatch(rec, 6, STATEMENT_KEY, text)

/** 평가 기준 하나에 붙일 실험 근거 한 줄. 판단(충족/일부/부족)은 학생이 하므로 숫자만 보여 준다. */
export function goalFact(criterion: string, rec: Record6): string {
  const t = trialOf(rec)
  const f = figures(t.first, t.final)
  if (f.status !== 'ok' || !t.first) return ''
  const peak = f.peak.delta !== null ? `최대 상대 처짐 ${fmtPeak(f.peak.a)} → ${fmtPeak(f.peak.b)} (${signed(f.peak.delta, 2)})` : ''
  const mat = f.material.a !== null && f.material.b !== null
    ? `재료 ${fmtM(f.material.a)} → ${fmtM(f.material.b)} (한도 ${f.material.limit}m, 남은 ${fmtM(f.material.left ?? 0)})`
    : ''
  const wantsPeak = /처짐|휘|흔들/.test(criterion)
  const wantsMat = /재료|길이|\d\s*m\b/.test(criterion)
  const parts = wantsPeak && !wantsMat ? [peak] : wantsMat && !wantsPeak ? [mat] : [peak, mat]
  return `같은 ${VEHICLE_LABEL[t.first.vehicle]} 실험: ${parts.filter(Boolean).join(' · ')}`
}

/** 제안서를 확정하기 위해 아직 빠진 것. 비어 있으면 확정할 수 있다. */
export function readiness(rec: Record6): { ok: boolean; missing: string[] } {
  const t = trialOf(rec)
  const missing: string[] = []
  if (figures(t.first, t.final).status !== 'ok') missing.push('같은 조건으로 견준 두 설계의 실험')
  const goals = goalsFrom(rec)
  if (!goals.length) missing.push('성공 기준')
  else if (goalsWithoutEvidence(goals).length) missing.push('목표 판단과 근거')
  if (!filled(rec.sdg)) missing.push('SDG 연결')
  if (!filled(rec.limits)) missing.push('남은 한계')
  if (!filled(statementOf(rec))) missing.push('우리 모둠의 제안 한 문장')
  return { ok: !missing.length, missing }
}

export function proposalText(rec: Record6): string {
  return [composeFields([['우리 모둠의 제안', statementOf(rec).trim()]]), draftProposal(rec)].filter(Boolean).join('\n')
}

/** 제안서 확정 변경분. 조건이 모자라면 null. 6차시 화면의 "확정됨" 판정(proposal === 초안)과 같은 값으로 맞춘다. */
export function confirmPatch(rec: Record6): Partial<Record6> | null {
  if (!readiness(rec).ok) return null
  const p = noteFieldPatch(rec, 6, DRAFT_KEY, proposalText(rec))
  const saved = parseFields(p.notes[6] ?? '')[DRAFT_KEY] ?? ''
  return { ...p, proposal: saved.trim() }
}

export function proposalConfirmed(rec: Record6): boolean {
  const saved = (parseFields(rec.notes[6] ?? '')[DRAFT_KEY] ?? '').trim()
  return filled(rec.proposal) && rec.proposal.trim() === saved
}

/** 확정 뒤에 내용을 고치면 다시 "작성 중"으로 돌려 놓는다. */
export const unconfirm = (rec: Record6, part: Partial<Record6>): Partial<Record6> => (filled(rec.proposal) ? { ...part, proposal: '' } : part)

// ───────── 예시 문장과 사전 예시 ─────────

export const EXAMPLE_PREDICTION = '가운데가 가장 많이 처질 것 같아요. 가운데가 가장 길게 비어 있으니까요.'
export const EXAMPLE_LIMITS = '교육용 상대 비교라서 실제 안전 인증은 아니에요. 가로 연결과 부재가 끊어지는 순간은 계산하지 않았어요.'

const josa = (word: string) => (word === '가운데' ? { subject: '가', object: '를' } : { subject: '이', object: '을' })

export function interpretationExample(rec: Pick<Record6, 'first'>): string {
  const w = whereWord(rec.first?.location ?? null) ?? '가운데'
  const j = josa(w)
  return `${w}${j.subject} 가장 많이 처졌어요. ${w}${j.object} 보강해 보고 싶어요.`
}

export function planExample(rec: Pick<Record6, 'first'>): { where: string; effect: string } {
  const w = whereWord(rec.first?.location ?? null) ?? '가운데'
  const j = josa(w)
  return {
    where: `${w}${j.object} 받치는 막대를 하나 더 잇기`,
    effect: `${w}${j.subject} 덜 처지고, 재료는 ${MATERIAL_LIMIT_M}m 안에서 쓸 수 있을 것 같아요.`,
  }
}

/** 실험 결과에 맞춘 이유 예시. 결과가 없거나 비교할 수 없으면 결과를 단정하지 않는다. */
export function reasonExample(rec: Record6): string {
  const t = trialOf(rec)
  const f = figures(t.first, t.final)
  if (f.status !== 'ok' || !t.first || !t.final || f.peak.delta === null) return '바꾼 막대와 실험 결과를 보고, 어느 설계가 더 좋은지 판단했어요.'
  const d = diffDesign(t.first.design, t.final.design)
  const change = d.removed.length ? `막대 ${d.added.length}개를 더하고 ${d.removed.length}개를 빼 보니` : `막대 ${d.added.length}개를 더했더니`
  const peak = f.peak.delta < 0 ? '처짐이 줄었고' : f.peak.delta > 0 ? '처짐이 늘었고' : '처짐이 같았고'
  const mat = t.final.material <= MATERIAL_LIMIT_M ? '재료는 한도 안에 들어왔어요' : '재료는 한도를 넘었어요'
  return `${change} 같은 ${VEHICLE_LABEL[t.first.vehicle]} 실험에서 ${peak}, ${mat}.`
}

/** 한 문장 제안 예시. 아직 개선이 확인되지 않았다면 효과를 말하지 않는다. */
export function statementExample(rec: Record6): string {
  const veh = VEHICLE_LABEL[rec.vehicle ?? 'ambulance']
  const who = rec.vehicle === 'ambulance' || !rec.vehicle ? '병원에 가야 하는 어르신과 응급 상황의 주민' : '다리를 건너야 하는 마을 주민'
  return `우리 모둠은 ${who}을 위해, ${veh} 기준으로 실험해 확인한 다리 길을 제안합니다. 실험 숫자와 남은 한계를 함께 적었어요.`
}

export type ExampleFill = { ok: true; patch: Partial<Record6> } | { ok: false; reason: string }

/**
 * 사전 예시: 8모둠의 끊긴 설계를 (5,3)→(6,0)으로 잇고, 다시 (3,3)→(6,0)을 더한 두 실험을 엔진으로 계산해 채운다.
 * 실험 기록이 이미 있거나 작업 중인 설계가 있으면 덮어쓰지 않고, 학생이 쓴 글은 지키고 빈 칸만 채운다.
 */
export function exampleFill(rec: Record6): ExampleFill {
  if (rec.first) return { ok: false, reason: '이미 5차시 실험 기록이 있어서 예시로 덮어쓰지 않아요.' }
  const seed = pickDraft({ ...rec, draft: undefined }).draft
  if (rec.draft && designHash(rec.draft, 'bus') !== designHash(seed, 'bus')) {
    return { ok: false, reason: '작업 중인 설계가 있어서 예시로 덮어쓰지 않아요. 공방에서 이어서 해 봐요.' }
  }
  const vehicle = rec.vehicle ?? 'ambulance'
  const start = addEdge(structuredClone(seed), PT(5, 3), PT(6, 0))
  const better = addEdge(structuredClone(start), PT(3, 3), PT(6, 0))
  const first = engineRun(start, vehicle)
  const final = engineRun(better, vehicle)
  if (!isNormal(first) || !isNormal(final) || first.peak === null || final.peak === null || !(final.peak < first.peak) || final.material > MATERIAL_LIMIT_M) {
    return { ok: false, reason: '이 기록으로는 예시 실험을 만들 수 없어요. 공방에서 직접 해 봐요.' }
  }
  const patch: Partial<Record6> = {
    ...(rec.vehicle ? {} : { vehicle }),
    first, last: final, history: [first, final], draft: structuredClone(better),
    drivePrediction: keep(rec.drivePrediction, EXAMPLE_PREDICTION),
    driveInterpretation: keep(rec.driveInterpretation, interpretationExample({ first })),
    completed: addLesson(rec.completed, 5),
  }
  let cur: Record6 = { ...rec, ...patch }
  const have = readPlan5(cur)
  const plan = planExample(cur)
  const p1 = notes5Patch(cur, [[NOTE.where, keep(have.where, plan.where)], [NOTE.effect, keep(have.effect, plan.effect)]])
  cur = { ...cur, ...p1 }
  const p2 = reasonPatch(cur, keep(readReason(cur), reasonExample(cur)))
  return { ok: true, patch: mirrorOf(rec, { ...patch, ...p1, ...p2 }) }
}

/**
 * 5차시 공방을 열 때 작업본이 비어 있으면 끊긴 4차시 작업본(labDraft)에서 시작하게 한다.
 * BridgeStudio는 작업본이 없으면 정상이던 4차시 설계(lab)부터 시작하기 때문이다.
 */
export function workshopSeed(rec: Record6): Partial<Record6> | null {
  if (rec.draft) return null
  return { draft: pickDraft(rec).draft }
}

/** 학생이 공방에서 실제로 손댄 흔적이 있는가. 복원해 둔 시작 설계만 있는 경우는 시작한 것으로 보지 않는다. */
export function workStarted(rec: Record6): boolean {
  if (rec.first || (rec.drivePrediction ?? '').trim() || (rec.driveInterpretation ?? '').trim()) return true
  if (!rec.draft) return false
  return designHash(rec.draft, 'bus') !== designHash(pickDraft({ ...rec, draft: undefined }).draft, 'bus')
}

/** 2차시에서 정한 주민의 필요를 항목별로 읽는다. 칸 구분이 없는 글은 그대로 한 항목으로 둔다. */
export function needItems(rec: Pick<Record6, 'needs'>): { label: string; text: string }[] {
  const text = (rec.needs ?? '').trim()
  if (!text) return []
  const items = Object.entries(parseFields(text)).filter(([, v]) => v.trim()).map(([label, v]) => ({ label, text: v.trim() }))
  return items.length ? items : [{ label: '', text }]
}
