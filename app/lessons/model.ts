import type { Assessment, Criterion, Decision, Design, Edge, Interview, Lesson, Point, Record6, Resident, Run, Vehicle } from '../shared/contract'
import { CELL_M, FIXED_CROSSBEAMS, MATERIAL_LIMIT_M, WIDTH_M } from '../shared/config.ts'

/* ───────── 격자 규약: 좌하단 원점, x 0~12, y 0~5 정수 ───────── */

export const GRID_W = 12
export const GRID_H = 5
export const ROAD_X = [0, 2, 4, 6, 8, 10, 12] as const
export const ROAD_IDS: string[] = ROAD_X.map((x) => `d${x}`)
/** 수업 설정값: 한쪽 트러스 부재 길이 합의 학급 예산(m, 도로 포함). 공통 한도(MATERIAL_LIMIT_M 150m, 양쪽+가로보)보다 엄격한 화면 안내용이며 실험을 막지 않는다. */
export const SIDE_BUDGET = 48

export type XY = { x: number; y: number }

export function pointId(x: number, y: number): string {
  return y === 0 && x % 2 === 0 ? `d${x}` : `n${x}_${y}`
}

export function parseId(id: string): XY | null {
  const d = /^d(\d{1,2})$/.exec(id)
  if (d) {
    const x = Number(d[1])
    return x % 2 === 0 && x >= 0 && x <= GRID_W ? { x, y: 0 } : null
  }
  const n = /^n(\d{1,2})_(\d)$/.exec(id)
  if (!n) return null
  const x = Number(n[1])
  const y = Number(n[2])
  if (x < 0 || x > GRID_W || y < 0 || y > GRID_H) return null
  if (y === 0 && x % 2 === 0) return null
  return { x, y }
}

export const isRoadId = (id: string) => ROAD_IDS.includes(id)

function cmpId(a: string, b: string) {
  const p = parseId(a)!
  const q = parseId(b)!
  return p.x - q.x || p.y - q.y
}

export function edgeKey(e: Edge): string {
  return cmpId(e.a, e.b) <= 0 ? `${e.a}|${e.b}` : `${e.b}|${e.a}`
}

export function isRoadEdge(e: Edge): boolean {
  const p = parseId(e.a)
  const q = parseId(e.b)
  return !!p && !!q && isRoadId(e.a) && isRoadId(e.b) && Math.abs(p.x - q.x) === 2
}

const ROAD_EDGES: Edge[] = ROAD_IDS.slice(0, -1).map((a, i) => ({ a, b: ROAD_IDS[i + 1] }))

export function baseDesign(): Design {
  return normalizeDesign({ nodes: [], edges: [], ties: [] })
}

/** 좌표는 ID에서 다시 계산하고 중복·잘못된 연결을 걸러, 같은 도면이면 같은 결과를 낸다. */
export function normalizeDesign(d: Design): Design {
  const seen = new Set<string>()
  const edges: Edge[] = []
  for (const e of [...ROAD_EDGES, ...(Array.isArray(d.edges) ? d.edges : [])]) {
    if (!e || typeof e.a !== 'string' || typeof e.b !== 'string') continue
    if (e.a === e.b || !parseId(e.a) || !parseId(e.b)) continue
    const key = edgeKey(e)
    if (seen.has(key)) continue
    seen.add(key)
    const [a, b] = key.split('|')
    edges.push({ a, b })
  }
  edges.sort((p, q) => cmpId(p.a, q.a) || cmpId(p.b, q.b))
  const ids = new Set<string>(ROAD_IDS)
  for (const e of edges) {
    ids.add(e.a)
    ids.add(e.b)
  }
  const nodes: Point[] = [...ids].sort(cmpId).map((id) => ({ id, ...parseId(id)! }))
  const ties = [...new Set((Array.isArray(d.ties) ? d.ties : []).filter((t) => typeof t === 'string' && ids.has(t) && !isRoadId(t)))].sort(cmpId)
  const out: Design = { nodes, edges, ties }
  if (typeof d.color === 'string' && d.color) out.color = d.color
  return out
}

export function addEdge(d: Design, a: string, b: string): Design {
  if (a === b || !parseId(a) || !parseId(b)) return d
  const key = edgeKey({ a, b })
  if (d.edges.some((e) => edgeKey(e) === key)) return d
  return normalizeDesign({ ...d, edges: [...d.edges, { a, b }] })
}

export function removeEdge(d: Design, key: string): Design {
  const target = d.edges.find((e) => edgeKey(e) === key)
  if (!target || isRoadEdge(target)) return d
  return normalizeDesign({ ...d, edges: d.edges.filter((e) => edgeKey(e) !== key) })
}

export function toggleTie(d: Design, id: string): Design {
  if (isRoadId(id) || !d.nodes.some((n) => n.id === id)) return d
  const ties = d.ties.includes(id) ? d.ties.filter((t) => t !== id) : [...d.ties, id]
  return normalizeDesign({ ...d, ties })
}

export function edgeLength(e: Edge): number {
  const p = parseId(e.a)
  const q = parseId(e.b)
  if (!p || !q) return 0
  return Math.hypot(p.x - q.x, p.y - q.y)
}

const r2 = (v: number) => Math.round(v * 100) / 100

export type Material = {
  members: number; side: number; both: number; crossbeams: number; budget: number; remaining: number
  /** 공통 재료량(m): 엔진 materialOf와 같은 식(양쪽 옆면 + 고정 가로보 14m + 선택 가로보 2m씩) */
  common: number
  /** 공통 재료 한도(m) */
  limit: number
}

/** 반대편 복제를 가정한 재료 환산. 가로보는 길이 대신 개수로 따로 센다. */
export function material(d: Design): Material {
  const side = d.edges.reduce((s, e) => s + edgeLength(e), 0)
  const ties = d.ties.filter((t) => !isRoadId(t)).length
  const common = 2 * side * CELL_M + (FIXED_CROSSBEAMS + ties) * WIDTH_M
  return {
    members: d.edges.length,
    side: r2(side),
    both: r2(side * 2),
    crossbeams: ROAD_IDS.length + d.ties.length,
    budget: SIDE_BUDGET,
    remaining: r2(SIDE_BUDGET - side),
    common: Math.round(common * 1000) / 1000,
    limit: MATERIAL_LIMIT_M,
  }
}

/** 계산이 아니라 연결 확인 안내용: 한쪽만 이어진 점. */
export function loosePoints(d: Design): string[] {
  const deg = new Map<string, number>()
  for (const e of d.edges) {
    deg.set(e.a, (deg.get(e.a) ?? 0) + 1)
    deg.set(e.b, (deg.get(e.b) ?? 0) + 1)
  }
  return d.nodes.filter((n) => !isRoadId(n.id) && (deg.get(n.id) ?? 0) < 2).map((n) => n.id)
}

export const extraMembers = (d: Design) => d.edges.filter((e) => !isRoadEdge(e)).length

export function serializeDesign(d: Design): string {
  return JSON.stringify(normalizeDesign(d))
}

export function parseDesign(input: unknown): Design | null {
  let v: unknown = input
  if (typeof input === 'string') {
    try {
      v = JSON.parse(input)
    } catch {
      return null
    }
  }
  if (!v || typeof v !== 'object') return null
  const o = v as Partial<Design>
  if (!Array.isArray(o.edges) || !Array.isArray(o.nodes)) return null
  return normalizeDesign({ nodes: o.nodes, edges: o.edges, ties: Array.isArray(o.ties) ? o.ties : [], color: o.color })
}

export const cloneDesign = (d: Design): Design => parseDesign(serializeDesign(d)) ?? baseDesign()
export const sameDesign = (a?: Design, b?: Design) => !!a && !!b && serializeDesign(a) === serializeDesign(b)

/* ───────── 실행취소·다시실행 ───────── */

export type History = { past: Design[]; present: Design; future: Design[] }
export const initHistory = (d: Design): History => ({ past: [], present: normalizeDesign(d), future: [] })
export function commit(h: History, d: Design): History {
  if (sameDesign(h.present, d)) return h
  return { past: [...h.past, h.present].slice(-50), present: d, future: [] }
}
export function undo(h: History): History {
  if (!h.past.length) return h
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] }
}
export function redo(h: History): History {
  if (!h.future.length) return h
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) }
}

/* ───────── 1차시 지도 표시: 좌상단 원점 0~1 ───────── */

export type Mark = Record6['marks'][number]
export const PLACES = ['학교', '병원', '시장', '공장', '막힌 길', '돌아가는 길', '기타'] as const

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000 : 0)

export function addMark(marks: Mark[], place: string, x: number, y: number, note = ''): Mark[] {
  return [...marks, { place, x: clamp01(x), y: clamp01(y), note }]
}
export function updateMark(marks: Mark[], i: number, p: Partial<Mark>): Mark[] {
  return marks.map((m, j) => (j === i ? { ...m, ...p, x: clamp01(p.x ?? m.x), y: clamp01(p.y ?? m.y) } : m))
}
export const removeMark = (marks: Mark[], i: number) => marks.filter((_, j) => j !== i)

/* ───────── 계약에 칸이 없는 세부 입력은 이름표를 붙인 문자열로 묶어 저장 ───────── */

export function composeFields(pairs: [string, string][]): string {
  return pairs
    .filter(([, v]) => v.trim())
    .map(([k, v]) => `■ ${k}\n${v.trim().replace(/^■ /gm, '• ')}`)
    .join('\n')
}

export function parseFields(text: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!text) return out
  for (const part of text.split(/^■ /m).slice(1)) {
    const nl = part.indexOf('\n')
    const key = (nl < 0 ? part : part.slice(0, nl)).trim()
    out[key] = nl < 0 ? '' : part.slice(nl + 1).trim()
  }
  return out
}

export function notePatch(r: Record6, lesson: Lesson, text: string): Pick<Record6, 'notes'> {
  return { notes: { ...r.notes, [lesson]: text } }
}

/* ───────── 2차시 ───────── */

export const RESIDENTS: Resident[] = ['parent', 'merchant', 'elder', 'river']
export const VEHICLES: Vehicle[] = ['bus', 'ambulance', 'truck']

/** 측정 가능한지 살피는 안내용 검사. 채점에 쓰지 않는다. */
export function looksMeasurable(c: string): boolean {
  return /\d|이내|이하|이상|미만|초과|번|회|대|분|명|%|배/.test(c)
}

export function cleanCriteria(list: string[]): string[] {
  return list.map((c) => c.trim()).filter(Boolean).slice(0, 3)
}

export const interviewsOf = (list: Interview[], r: Resident) => list.filter((v) => v.resident === r)

/* ───────── 3차시 ───────── */

/** 고른 대안을 맨 앞으로 옮긴다. 대안은 지우지 않는다. */
export function pickIdea(ideas: Design[], i: number): Design[] {
  if (i <= 0 || i >= ideas.length) return ideas.slice()
  return [ideas[i], ...ideas.slice(0, i), ...ideas.slice(i + 1)]
}

export type StartFrom = 'labDraft' | 'lab' | 'idea' | 'base'
export const START_TEXT: Record<StartFrom, string> = {
  labDraft: '4차시 최신 도면',
  lab: '4차시 정상 실험 도면',
  idea: '3차시 선택 대안',
  base: '기본 도로',
}

/** 4차시 시작 도면의 출처: 최신 작업 도면 > 정상 실험 도면 > 3차시 선택안 > 기본 도로. */
export function startFrom(r: Pick<Record6, 'lab' | 'ideas' | 'labDraft'>): StartFrom {
  if (r.labDraft) return 'labDraft'
  if (r.lab) return 'lab'
  if (r.ideas[0]) return 'idea'
  return 'base'
}

/** 4차시 첫 편집 도면. 계산에 실패한 최신 도면도 그대로 이어서 고칠 수 있다. */
export function startDesign(r: Pick<Record6, 'lab' | 'ideas' | 'labDraft'>): Design {
  const from = startFrom(r)
  if (from === 'labDraft') return cloneDesign(r.labDraft!)
  if (from === 'lab') return cloneDesign(r.lab!)
  if (from === 'idea') return cloneDesign(r.ideas[0])
  return baseDesign()
}

/* ───────── 4차시 ───────── */

export type RunState = { status: 'ok'; run: Run } | { status: 'waiting'; message: string }

const OUTCOMES: Run['outcome'][] = ['compare', 'pass', 'limit', 'unstable', 'invalid']

export function isRun(v: unknown): v is Run {
  if (!v || typeof v !== 'object') return false
  const o = v as Run
  return typeof o.id === 'string' && OUTCOMES.includes(o.outcome) && Array.isArray(o.profile) && !!o.design
}

/** 주입받은 run만 호출한다. 실패·미연결이면 계산 대기. */
export function runSafely(run: ((d: Design, v: Vehicle) => Run) | undefined, d: Design, v: Vehicle): RunState {
  if (typeof run !== 'function') return { status: 'waiting', message: '공용 계산이 아직 연결되지 않았어요. 계산 대기 중입니다.' }
  try {
    const out = run(cloneDesign(d), v)
    if (!isRun(out)) return { status: 'waiting', message: '계산 결과 형식을 확인하는 중이에요. 계산 대기 중입니다.' }
    return { status: 'ok', run: out }
  } catch {
    return { status: 'waiting', message: '공용 계산이 아직 응답하지 않아요. 계산 대기 중입니다.' }
  }
}

/** lab과 labRun은 항상 함께 저장. 5차시가 원본을 그대로 쓰도록 복사본을 넣는다. */
export function labPatch(d: Design, run: Run): Pick<Record6, 'lab' | 'labRun'> {
  return { lab: cloneDesign(d), labRun: { ...run, design: cloneDesign(run.design), profile: run.profile.slice() } }
}

export const labRunStale = (r: Pick<Record6, 'lab' | 'labRun'>) => !!r.labRun && !!r.lab && !sameDesign(r.lab, r.labRun.design)

const copyRun = (run: Run): Run => ({ ...run, design: cloneDesign(run.design), profile: run.profile.slice() })

/**
 * 공통 실험 한 번의 저장. 최신 도면(labDraft)과 마지막 시도(labTry)는 계산 결과와 무관하게 남기고,
 * 정상 계산일 때만 lab·labRun을 함께 갱신한다(실패한 시도가 정상 실험 기록을 덮지 않음).
 */
export function labTryPatch(d: Design, run: Run): Partial<Record6> {
  const base = { labDraft: cloneDesign(d), labTry: copyRun(run) }
  return comparable(run) ? { ...base, ...labPatch(d, run) } : base
}

/** 지금 도면의 실험 결과: 도면이 같은 마지막 시도, 없으면 도면이 같은 정상 실험. */
export function runFor(r: Pick<Record6, 'labTry' | 'labRun'>, d: Design): Run | undefined {
  if (r.labTry && sameDesign(r.labTry.design, d)) return r.labTry
  if (r.labRun && sameDesign(r.labRun.design, d)) return r.labRun
  return undefined
}

/** 실험 상태 4가지 + 실험 전. 계산 대기는 공용 계산 미연결·오류일 때. */
export type LabState = 'waiting' | 'none' | 'invalid' | 'unstable' | 'ok'
export const LAB_STATE_TEXT: Record<LabState, string> = {
  waiting: '계산 대기',
  none: '실험 전',
  invalid: '도면 확인 필요',
  unstable: '불안정 — 연결 확인 필요',
  ok: '정상 계산',
}
export function labState(run: Run | undefined, waiting: boolean): LabState {
  if (waiting) return 'waiting'
  if (!run) return 'none'
  if (run.outcome === 'invalid') return 'invalid'
  if (run.outcome === 'unstable') return 'unstable'
  return 'ok'
}

export const OUTCOME_TEXT: Record<Run['outcome'], string> = {
  compare: '비교 기록',
  pass: '통과',
  limit: '한계에 닿음',
  unstable: '불안정 — 연결 확인 필요',
  invalid: '도면 확인 필요',
}

export const runLabel = (run?: Run) => (run ? OUTCOME_TEXT[run.outcome] : '미실험')
export const comparable = (run?: Run) => !!run && run.outcome !== 'unstable' && run.outcome !== 'invalid'

/** profile은 도로 0~12 구간을 고르게 나눈 처짐 값으로 보고, 아래 방향을 양수로 맞춘다. */
export function downward(profile: number[]): number[] {
  const sum = profile.reduce((s, v) => s + v, 0)
  return sum < 0 ? profile.map((v) => -v) : profile.slice()
}

export function sharedScale(runs: (Run | undefined)[]): number {
  let m = 0
  for (const r of runs) if (comparable(r)) for (const v of r!.profile) m = Math.max(m, Math.abs(v))
  return m
}

/* ───────── 6차시 ───────── */

export const LEVELS = ['충족', '일부', '부족'] as const
export type Level = (typeof LEVELS)[number]

export const SDG_TARGETS = [
  { id: '11.2', text: '누구나 안전하고 부담 없이 이용하는 교통' },
  { id: '11.3', text: '주민이 함께 참여하는 마을 계획' },
  { id: '11.5', text: '재난으로 인한 피해 줄이기' },
  { id: '11.b', text: '재난에 대비하는 마을 정책' },
] as const

export type Goal = { criterion: string; level: Level | ''; evidence: string }

export function goalsFrom(r: Pick<Record6, 'criteria' | 'justification'>): Goal[] {
  const f = parseFields(r.justification)
  return r.criteria.map((criterion, i) => {
    const level = f[`기준${i + 1} 판정`] as Level
    return { criterion, level: LEVELS.includes(level) ? level : '', evidence: f[`기준${i + 1} 근거`] ?? '' }
  })
}

export function composeGoals(goals: Goal[]): string {
  return composeFields(goals.flatMap((g, i) => [[`기준${i + 1} 판정`, g.level], [`기준${i + 1} 근거`, g.evidence]] as [string, string][]))
}

/** 앞 차시에서 가져올 근거 중 비어 있는 것. */
export function missingEvidence(r: Record6): string[] {
  const out: string[] = []
  if (!r.marks.length) out.push('1차시 지도 표시')
  if (!r.problem.trim()) out.push('1차시 문제 한 줄')
  if (!r.criteria.length) out.push('2차시 성공 기준')
  if (!r.vehicle) out.push('2차시 차량 선택')
  if (!r.labRun) out.push(r.labTry ? '4차시 정상 실험(실패한 시도만 있음)' : '4차시 실험(미실험)')
  if (!r.first) out.push('5차시 최초 실험(미실험)')
  if (!r.last) out.push('5차시 재실험(미실험)')
  return out
}

/** 판정 또는 근거가 빈 목표 번호. */
export const goalsWithoutEvidence = (goals: Goal[]) => goals.flatMap((g, i) => (!g.level || !g.evidence.trim() ? [i] : []))

export const VEHICLE_TEXT: Record<Vehicle, string> = { bus: '마을버스', ambulance: '구급차', truck: '화물 트럭' }

/** 공청회 전 초안. 학생 기록만 모으고 빈 곳은 그대로 드러낸다. */
export function draftProposal(r: Record6): string {
  const miss = '(미작성)'
  const goals = goalsFrom(r)
  const mat = (run?: Run) => (run ? `${Math.round(run.material * 10) / 10}m` : '—')
  return composeFields([
    ['문제', r.problem || miss],
    ['우선순위', r.priority || miss],
    ['시험 차량', r.vehicle ? VEHICLE_TEXT[r.vehicle] : miss],
    ['성공 기준과 판정', goals.length ? goals.map((g) => `- ${g.criterion}: ${g.level || '판정 전'}`).join('\n') : miss],
    ['우리 다리', r.bridgeName || miss],
    ['실험 결과', `4차시 ${runLabel(r.labRun ?? r.labTry)} / 5차시 최초 ${runLabel(r.first)} → 재실험 ${runLabel(r.last)} (재료 ${mat(r.first)} → ${mat(r.last)})`],
    ['개선 계획', [r.plan && `4차시: ${r.plan}`, r.drivePlan && `5차시: ${r.drivePlan}`].filter(Boolean).join('\n') || miss],
    ['개선 근거', r.driveJustification || miss],
    ['남은 한계', r.limits || miss],
  ])
}

export const ACTION_KEYS = ['제안 대상', '제안 내용', '전달 방법'] as const
export const REFLECTION_PROMPTS = ['내 생각이 바뀐 순간', '주민의 목소리에서 배운 점', '우리 동네에서 해 보고 싶은 일'] as const

/* ───────── 교사 평가 근거(과정중심평가) ───────── */

const oneLine = (t?: string) => (t && t.trim() ? t.trim().replace(/\s*\n\s*/g, ' · ') : '—')

/** 공통 평가 요소별 관찰 근거. 학생 기록에서만 모으고 점수는 매기지 않는다(판단은 교사). */
export function evidenceOf(r: Record6): Record<Criterion, string[]> {
  const goals = goalsFrom(r)
  const d = r.decisions
  const grounded = d.filter((x) => x.evidence.trim() && x.reason.trim()).length
  const count = (c: Decision['choice']) => d.filter((x) => x.choice === c).length
  return {
    problem: [
      `1차시 문제: ${oneLine(r.problem)} (지도 표시 ${r.marks.length}곳)`,
      `2차시 주민 인터뷰 ${r.interviews.length}회 · 우선순위: ${oneLine(r.priority)}`,
      `성공 기준: ${r.criteria.join(' / ') || '—'} · 시험 차량: ${r.vehicle ? VEHICLE_TEXT[r.vehicle] : '—'}`,
    ],
    principle: [
      `3차시 선택 근거: ${oneLine(r.strategy)}`,
      `4차시 해석: ${oneLine(r.interpretation)}`,
      `5차시 해석: ${oneLine(r.driveInterpretation)}`,
    ],
    evidence: [
      `실험: 4차시 ${runLabel(r.labRun ?? r.labTry)} · 5차시 ${runLabel(r.first)}→${runLabel(r.last)} (${r.history?.length ?? 0}회)`,
      `4차시 개선 계획: ${oneLine(r.plan)}`,
      `5차시 개선 계획: ${oneLine(r.drivePlan)} · 근거: ${oneLine(r.driveJustification)}`,
      `AI 질문 판단 ${d.length}건(근거 갖춤 ${grounded}) · 수용 ${count('accept')} · 보류 ${count('hold')} · 거부 ${count('reject')}`,
    ],
    social: [
      `목표 판정(자기평가): ${goals.length ? goals.map((g) => g.level || '미판정').join(', ') : '—'}`,
      `SDG ${oneLine(r.sdg)} · 제안서 ${r.proposal.trim() ? '확정' : '미확정'} · 우리 동네 제안 ${r.action.trim() ? '작성' : '—'}`,
      `남은 한계: ${oneLine(r.limits)}`,
      `공청회 받은 질문(동료평가): ${oneLine(parseFields(r.notes[6])['받은 질문'])}`,
    ],
  }
}

export type AssessStatus = { self: string; peer: string; teacher: string }

/** 자기·동료·교사 평가의 진행 상태(교사 화면 요약용). */
export function assessStatus(r: Record6, a?: Assessment): AssessStatus {
  const goals = goalsFrom(r)
  const judged = goals.filter((g) => g.level && g.evidence.trim()).length
  const refl = r.reflection.filter((t) => t.trim()).length
  const heard = parseFields(r.notes[6])['받은 질문']?.trim()
  const n = a ? Object.values(a.levels).filter(Boolean).length : 0
  return {
    self: `${goals.length ? `목표 판정 ${judged}/${goals.length}` : '성공 기준 없음'} · 성찰 ${refl}/3`,
    peer: heard ? '공청회 질문·답 기록됨' : '공청회 기록 없음',
    teacher: n ? `공통 요소 ${n}/4 판단${a?.note.trim() ? ' · 메모 있음' : ''}` : '판단 전',
  }
}

/* ───────── 차시별 완료 조건 ───────── */

export function lessonMissing(lesson: Lesson, r: Record6): string[] {
  const out: string[] = []
  const need = (ok: boolean, label: string) => {
    if (!ok) out.push(label)
  }
  if (lesson === 1) {
    need(r.marks.length >= 2, '지도 표시 2개 이상')
    need(r.marks.every((m) => m.note.trim()), '표시마다 설명')
    need(!!r.problem.trim(), '문제 한 줄')
  }
  if (lesson === 2) {
    need(r.interviews.length > 0, '주민 인터뷰 1회 이상')
    need(!!r.needs.trim(), '요구·충돌 표')
    need(!!r.priority.trim(), '우선순위')
    need(!!r.vehicle, '시험 차량')
    need(r.criteria.length >= 2, '성공 기준 2~3개')
  }
  if (lesson === 3) {
    need(r.ideas.filter((d) => extraMembers(d) > 0).length >= 2, '대안 2개 이상')
    need(!!r.strategy.trim(), '선택 근거')
    need(!!r.prediction.trim(), '예상')
  }
  if (lesson === 4) {
    // 계산에 실패한 도면도 탐구 결과로 제출할 수 있다(5차시에서 고쳐 다시 실험).
    const latest = r.labDraft ?? r.lab
    need(!!latest && extraMembers(latest) > 0, '도면 저장')
    need(!!r.labRun || !!r.labTry, '공통 실험')
    need(!!r.interpretation.trim(), '해석')
    need(!!r.plan.trim(), '바꿀 위치와 예상 효과')
  }
  if (lesson === 6) {
    const goals = goalsFrom(r)
    need(goals.length > 0 && goalsWithoutEvidence(goals).length === 0, '목표별 판정과 근거')
    need(!!r.sdg, 'SDG 세부목표')
    need(!!r.proposal.trim(), '제안서 확정')
    need(!!r.limits.trim(), '남은 한계')
    need(ACTION_KEYS.every((k) => parseFields(r.action)[k]?.trim()), '우리 동네 제안')
    need(r.reflection.filter((t) => t.trim()).length === 3, '성찰 3칸')
  }
  return out
}

export function emptyRecord(): Record6 {
  return {
    marks: [], problem: '', interviews: [], needs: '', priority: '', criteria: [], vehicle: null, ideas: [], strategy: '', prediction: '',
    interpretation: '', plan: '', decisions: [], justification: '', sdg: '', proposal: '', limits: '', action: '', reflection: [], notes: {}, completed: [],
  }
}
