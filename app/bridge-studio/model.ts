/**
 * BRIDGE STUDIO 순수 로직: 설계 검사·정규화·편집·재료·시작 도면·기록·비교.
 * 공통 계약(app/shared)을 그대로 쓰고 새 공통 타입을 만들지 않는다.
 */
import type { Decision, Design, Edge, Interview, Lesson, Point, Record6, Resident, Run, Vehicle } from '../shared/contract'
import { CELL_M, DECK_XS, FIXED_CROSSBEAMS, MATERIAL_LIMIT_M, WIDTH_M } from '../shared/config'
import { GRID_H, GRID_W, emptyRecord, initialDesign } from '../shared/defaults'
import { materialOf } from '../shared/engine'

export { GRID_H, GRID_W }

export type XY = { x: number; y: number }

export const VEHICLES: Vehicle[] = ['bus', 'ambulance', 'truck']
/** 4차시 공통 실험 차량. 모든 모둠이 같은 차량·하중·지점·배율로 비교한다. */
export const LAB_VEHICLE: Vehicle = 'bus'

const DECK_SET = new Set(DECK_XS.map((x) => `d${x}`))
export const isDeckId = (id: string) => DECK_SET.has(id)
export const LAST_DECK = `d${DECK_XS[DECK_XS.length - 1]}`

/** 도로 절점은 d{x}, 나머지는 n{x}_{y}. */
export const pointId = (x: number, y: number) => (y === 0 && DECK_XS.includes(x) ? `d${x}` : `n${x}_${y}`)
/** 공용 엔진과 같은 정렬 규칙으로 만든 무방향 부재 키. */
export const edgeKey = (a: string, b: string) => (a < b ? `${a}-${b}` : `${b}-${a}`)
export const keyOfEdge = (e: Edge) => edgeKey(e.a, e.b)

const ROAD_KEYS = DECK_XS.slice(1).map((x, i) => edgeKey(`d${DECK_XS[i]}`, `d${x}`))
const ROAD_SET = new Set(ROAD_KEYS)
export const isRoadKey = (k: string) => ROAD_SET.has(k)

export const round3 = (v: number) => Math.round(v * 1000) / 1000
const fmt1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1)

export function cloneDesign(d: Design): Design {
  const out: Design = { nodes: d.nodes.map((n) => ({ id: n.id, x: n.x, y: n.y })), edges: d.edges.map((e) => ({ a: e.a, b: e.b })), ties: d.ties.slice() }
  if (typeof d.color === 'string') out.color = d.color
  return out
}
export const cloneRun = (r: Run): Run => ({ ...r, design: cloneDesign(r.design), profile: r.profile.slice() })
export const baseDesign = (): Design => initialDesign()

// ───────── 저장 형식 검사 ─────────
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isArr = (v: unknown): v is unknown[] => Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const isNum = (v: unknown): v is number => typeof v === 'number'
export const isVehicle = (v: unknown): v is Vehicle => VEHICLES.some((x) => x === v)
const OUTCOMES: Run['outcome'][] = ['compare', 'pass', 'limit', 'unstable', 'invalid']
const isOutcome = (v: unknown): v is Run['outcome'] => OUTCOMES.some((o) => o === v)
const RESIDENTS: Resident[] = ['parent', 'merchant', 'elder', 'river']
const isResident = (v: unknown): v is Resident => RESIDENTS.some((r) => r === v)
export const LESSONS: Lesson[] = [1, 2, 3, 4, 5, 6]
const isLesson = (v: unknown): v is Lesson => LESSONS.some((l) => l === v)
const isSource = (v: unknown): v is 'live' | 'card' => v === 'live' || v === 'card'
const isChoice = (v: unknown): v is Decision['choice'] => v === 'accept' || v === 'hold' || v === 'reject'
const isInterview = (v: unknown): v is Interview => isObj(v) && isResident(v.resident) && isStr(v.ask) && isStr(v.answer) && isSource(v.source)
const isDecision = (v: unknown): v is Decision => isObj(v) && isLesson(v.lesson) && isStr(v.student) && isStr(v.question)
  && isStr(v.evidence) && isChoice(v.choice) && isStr(v.reason) && isStr(v.change) && isSource(v.source)
const isMark = (v: unknown): v is Record6['marks'][number] => isObj(v) && isStr(v.place) && isNum(v.x) && isNum(v.y) && isStr(v.note)

export function isDesignShape(v: unknown): v is Design {
  if (!isObj(v)) return false
  const { nodes, edges, ties, color } = v
  return isArr(nodes) && nodes.every((n) => isObj(n) && isStr(n.id) && isNum(n.x) && isNum(n.y))
    && isArr(edges) && edges.every((e) => isObj(e) && isStr(e.a) && isStr(e.b))
    && isArr(ties) && ties.every(isStr)
    && (color === undefined || isStr(color))
}

export function isRunShape(v: unknown): v is Run {
  if (!isObj(v)) return false
  const { profile } = v
  return isStr(v.id) && isStr(v.model) && isVehicle(v.vehicle) && isDesignShape(v.design) && isNum(v.material)
    && (v.peak === null || isNum(v.peak)) && (v.location === null || isNum(v.location))
    && isOutcome(v.outcome) && isArr(profile) && profile.every(isNum) && isStr(v.conditions)
}

// ───────── 기하 ─────────
const cross = (a: XY, b: XY, p: XY) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)
const dot = (a: XY, b: XY, p: XY) => (b.x - a.x) * (p.x - a.x) + (b.y - a.y) * (p.y - a.y)
const len2 = (a: XY, b: XY) => (b.x - a.x) ** 2 + (b.y - a.y) ** 2
/** p가 선분 ab의 양 끝을 제외한 내부에 정확히 놓이는가(정수 격자라 오차 없음). */
export function interior(p: XY, a: XY, b: XY): boolean {
  if (cross(a, b, p) !== 0) return false
  const t = dot(a, b, p)
  return t > 0 && t < len2(a, b)
}
export const memberLength = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y) * CELL_M
export function distToSegment(p: XY, a: XY, b: XY): number {
  const L = len2(a, b)
  if (L === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, dot(a, b, p) / L))
  return Math.hypot(p.x - (a.x + t * (b.x - a.x)), p.y - (a.y + t * (b.y - a.y)))
}

const okCoord = (n: XY) => Number.isFinite(n.x) && Number.isFinite(n.y)
const inGrid = (n: XY) => Number.isInteger(n.x) && Number.isInteger(n.y) && n.x >= 0 && n.x <= GRID_W && n.y >= 0 && n.y <= GRID_H

/** 유효한 절점(첫 번째 ID만)과 부재(양 끝 존재·길이>0·중복 없음)만 추린다. */
function cleanParts(d: Design) {
  const pos = new Map<string, Point>()
  for (const n of d.nodes) if (okCoord(n) && inGrid(n) && !pos.has(n.id)) pos.set(n.id, n)
  const seen = new Set<string>()
  const edges: Edge[] = []
  for (const e of d.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    if (!a || !b || (a.x === b.x && a.y === b.y)) continue
    const k = keyOfEdge(e)
    if (seen.has(k)) continue
    seen.add(k)
    edges.push(e)
  }
  return { pos, edges }
}

/** d0에서 부재를 따라 닿지 않는 점(연결되지 않은 점). */
export function looseNodes(d: Design): string[] {
  const { pos, edges } = cleanParts(d)
  if (!pos.has('d0')) return [...pos.keys()]
  const adj = new Map<string, string[]>()
  for (const id of pos.keys()) adj.set(id, [])
  for (const e of edges) { adj.get(e.a)?.push(e.b); adj.get(e.b)?.push(e.a) }
  const seen = new Set(['d0'])
  const stack = ['d0']
  for (let cur = stack.pop(); cur !== undefined; cur = stack.pop()) {
    for (const nb of adj.get(cur) ?? []) if (!seen.has(nb)) { seen.add(nb); stack.push(nb) }
  }
  return [...pos.keys()].filter((id) => !seen.has(id))
}

// ───────── 설계 검사 ─────────
export type IssueCode =
  | 'coord' | 'range' | 'dupNode' | 'samePlace' | 'deck' | 'edgeRef' | 'zero' | 'dupEdge' | 'road' | 'tie' | 'orphan'
  | 'loose' | 'overlap' | 'through'
export type Issue = { code: IssueCode; text: string; ids: string[] }
/** 정규화가 고치는 저장 손상. loose·overlap·through는 학생 설계 상태라 그대로 둔다. */
const DAMAGE = new Set<IssueCode>(['coord', 'range', 'dupNode', 'samePlace', 'deck', 'edgeRef', 'zero', 'dupEdge', 'road', 'tie', 'orphan'])
export const isDamage = (i: Issue) => DAMAGE.has(i.code)

export function checkDesign(d: Design): Issue[] {
  const out: Issue[] = []
  const seen = new Map<string, Point>()
  const place = new Map<string, string>()
  for (const n of d.nodes) {
    if (!okCoord(n)) { out.push({ code: 'coord', text: `${n.id} 좌표가 숫자가 아니에요`, ids: [n.id] }); continue }
    if (!inGrid(n)) { out.push({ code: 'range', text: `${n.id}이(가) 격자 밖에 있어요`, ids: [n.id] }); continue }
    if (seen.has(n.id)) { out.push({ code: 'dupNode', text: `이름이 같은 점 ${n.id}이(가) 두 번 있어요`, ids: [n.id] }); continue }
    seen.set(n.id, n)
    const pk = `${n.x},${n.y}`
    const other = place.get(pk)
    if (other) out.push({ code: 'samePlace', text: `${other}와 ${n.id}가 같은 자리에 겹쳐 있어요`, ids: [other, n.id] })
    else place.set(pk, n.id)
  }
  for (const x of DECK_XS) {
    const n = seen.get(`d${x}`)
    if (!n || n.x !== x || n.y !== 0) out.push({ code: 'deck', text: `도로 점 d${x}이(가) ${n ? '제자리에 없어요' : '없어요'}`, ids: [`d${x}`] })
  }
  const keys = new Set<string>()
  const valid: [Point, Point, string][] = []
  for (const e of d.edges) {
    const a = seen.get(e.a), b = seen.get(e.b)
    const k = keyOfEdge(e)
    if (!a || !b) { out.push({ code: 'edgeRef', text: `부재 ${k}의 끝점이 없어요`, ids: [k] }); continue }
    if (a.x === b.x && a.y === b.y) { out.push({ code: 'zero', text: `부재 ${k}의 길이가 0이에요`, ids: [k] }); continue }
    if (keys.has(k)) { out.push({ code: 'dupEdge', text: `부재 ${k}이(가) 두 번 있어요`, ids: [k] }); continue }
    keys.add(k)
    valid.push([a, b, k])
  }
  for (const k of ROAD_KEYS) if (!keys.has(k)) out.push({ code: 'road', text: `도로 부재 ${k}이(가) 없어요`, ids: [k] })
  const used = new Set<string>()
  for (const [a, b] of valid) { used.add(a.id); used.add(b.id) }
  for (const n of seen.values()) if (!isDeckId(n.id) && !used.has(n.id)) out.push({ code: 'orphan', text: `${n.id}에 이어진 부재가 없어요`, ids: [n.id] })
  const tieSeen = new Set<string>()
  for (const t of d.ties) {
    if (!seen.has(t) || isDeckId(t) || tieSeen.has(t)) out.push({ code: 'tie', text: `가로 연결 ${t}을(를) 쓸 수 없어요`, ids: [t] })
    tieSeen.add(t)
  }
  const loose = looseNodes(d)
  if (loose.length) out.push({ code: 'loose', text: `연결되지 않은 점 ${loose.length}개`, ids: loose })
  for (let i = 0; i < valid.length; i++) {
    const [a, b, k] = valid[i]
    for (const n of seen.values()) if (interior(n, a, b)) out.push({ code: 'through', text: `부재 ${k}이(가) ${n.id} 위를 지나지만 연결되지 않았어요`, ids: [k, n.id] })
    for (let j = i + 1; j < valid.length; j++) {
      const [c, e, k2] = valid[j]
      if (cross(a, b, c) === 0 && cross(a, b, e) === 0 && overlapLen(a, b, c, e) > 0) out.push({ code: 'overlap', text: `부재 ${k}와 ${k2}가 겹쳐요`, ids: [k, k2] })
    }
  }
  return out
}

function overlapLen(a: XY, b: XY, c: XY, e: XY): number {
  const L = len2(a, b)
  const t1 = dot(a, b, c) / L, t2 = dot(a, b, e) / L
  return Math.min(1, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2))
}

/** 손상된 저장 설계를 계산 가능한 모양으로 고친다. 학생이 만든 미완성·불안정 구조는 바꾸지 않는다. */
export function normalizeDesign(d: Design): { design: Design; fixes: Issue[] } {
  const fixes = checkDesign(d).filter(isDamage)
  if (!fixes.length) return { design: cloneDesign(d), fixes }
  const ids = new Set<string>()
  const nodes: Point[] = []
  const rename = new Map<string, string>()
  const fresh = (x: number, y: number) => {
    const base = pointId(x, y)
    let id = base
    for (let i = 2; ids.has(id); i++) id = `${base}_${i}`
    return id
  }
  for (const n of d.nodes) {
    if (!okCoord(n) || !inGrid(n) || ids.has(n.id)) continue
    const same = nodes.find((m) => m.x === n.x && m.y === n.y)
    if (same) { rename.set(n.id, same.id); continue }
    const misplacedDeck = isDeckId(n.id) && (n.x !== Number(n.id.slice(1)) || n.y !== 0)
    const id = misplacedDeck ? fresh(n.x, n.y) : n.id
    if (id !== n.id) rename.set(n.id, id)
    ids.add(id)
    nodes.push({ id, x: n.x, y: n.y })
  }
  for (const x of DECK_XS) {
    const id = `d${x}`
    if (ids.has(id)) continue
    const same = nodes.find((m) => m.x === x && m.y === 0)
    if (same) {
      for (const [from, to] of rename) if (to === same.id) rename.set(from, id)
      rename.set(same.id, id)
      ids.delete(same.id)
      same.id = id
    } else nodes.push({ id, x, y: 0 })
    ids.add(id)
  }
  const map = (id: string) => rename.get(id) ?? id
  const pos = new Map(nodes.map((n) => [n.id, n]))
  const seen = new Set<string>()
  const edges: Edge[] = []
  for (const e of d.edges) {
    const a = map(e.a), b = map(e.b)
    const pa = pos.get(a), pb = pos.get(b)
    if (!pa || !pb || (pa.x === pb.x && pa.y === pb.y)) continue
    const k = edgeKey(a, b)
    if (seen.has(k)) continue
    seen.add(k)
    edges.push({ a, b })
  }
  for (const [i, x] of DECK_XS.slice(1).entries()) {
    const a = `d${DECK_XS[i]}`, b = `d${x}`
    if (!seen.has(edgeKey(a, b))) { edges.push({ a, b }); seen.add(edgeKey(a, b)) }
  }
  const used = new Set<string>()
  for (const e of edges) { used.add(e.a); used.add(e.b) }
  const kept = nodes.filter((n) => isDeckId(n.id) || used.has(n.id))
  const ties = [...new Set(d.ties.map(map))].filter((t) => used.has(t) && !isDeckId(t))
  const out: Design = { nodes: kept, edges, ties }
  if (typeof d.color === 'string') out.color = d.color
  return { design: out, fixes }
}

// ───────── 편집 ─────────
export type Edit = { design: Design; changed: boolean; text: string; level: 'ok' | 'info' | 'warn'; focus: string[] }
const keep = (d: Design, text: string, level: Edit['level'] = 'info', focus: string[] = []): Edit => ({ design: d, changed: false, text, level, focus })

/** 점을 놓을 수 없는 이유. 도로(y=0)에는 정해진 도로 점만 쓴다. */
export function placeError(x: number, y: number): string | null {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return '격자 점에만 이을 수 있어요'
  if (x < 0 || x > GRID_W || y < 0 || y > GRID_H) return '격자 밖이에요'
  if (y === 0 && !DECK_XS.includes(x)) return '도로 위에서는 동그란 도로 점에만 이을 수 있어요'
  return null
}
export const nodeAt = (d: Design, x: number, y: number) => d.nodes.find((n) => n.x === x && n.y === y)
const nodeById = (d: Design, id: string) => d.nodes.find((n) => n.id === id)
const hasEdge = (d: Design, k: string) => d.edges.some((e) => keyOfEdge(e) === k)

function freshId(d: Design, x: number, y: number): string {
  const base = pointId(x, y)
  let id = base
  for (let i = 2; d.nodes.some((n) => n.id === id); i++) id = `${base}_${i}`
  return id
}

function pruneOrphans(d: Design): string[] {
  const used = new Set<string>()
  for (const e of d.edges) { used.add(e.a); used.add(e.b) }
  const gone = d.nodes.filter((n) => !isDeckId(n.id) && !used.has(n.id)).map((n) => n.id)
  if (gone.length) {
    d.nodes = d.nodes.filter((n) => !gone.includes(n.id))
    d.ties = d.ties.filter((t) => !gone.includes(t))
  }
  return gone
}

/**
 * 한 직선 위의 두 부재만 만나는 점은 핀 트러스에서 저절로 흔들리는 관절이 된다.
 * 도로 점·가로 연결 점이 아니면 곧은 부재 하나로 합친다. 합친 부재 키를 돌려준다.
 */
function mergeStraight(d: Design, id: string): string | null {
  if (isDeckId(id) || d.ties.includes(id)) return null
  const n = nodeById(d, id)
  const es = d.edges.filter((e) => e.a === id || e.b === id)
  if (!n || es.length !== 2) return null
  const p = nodeById(d, es[0].a === id ? es[0].b : es[0].a)
  const q = nodeById(d, es[1].a === id ? es[1].b : es[1].a)
  if (!p || !q || !interior(n, p, q)) return null
  d.edges = d.edges.filter((e) => !es.includes(e))
  d.nodes = d.nodes.filter((x) => x.id !== id)
  const k = edgeKey(p.id, q.id)
  if (!hasEdge(d, k)) d.edges.push({ a: p.id, b: q.id })
  return k
}

/**
 * 두 격자점 사이에 직선 부재를 더한다. 새 선분이 기존 점을 지나면 그 점에서 나누고,
 * 새 점이 기존 부재 한가운데 놓이면 그 부재를 명시적으로 나눠 연결한다. 교차만으로는 잇지 않는다.
 */
export function addMember(src: Design, p: XY, q: XY): Edit {
  const bad = placeError(p.x, p.y) ?? placeError(q.x, q.y)
  if (bad) return keep(src, bad, 'warn')
  if (p.x === q.x && p.y === q.y) return keep(src, '같은 점이에요. 다른 점까지 이어요')
  const d = cloneDesign(src)
  const notes: string[] = []
  const touched = new Set<string>()
  const ensure = (pt: XY): string => {
    const hit = nodeAt(d, pt.x, pt.y)
    if (hit) return hit.id
    const id = freshId(d, pt.x, pt.y)
    d.nodes.push({ id, x: pt.x, y: pt.y })
    for (const e of d.edges.slice()) {
      const a = nodeById(d, e.a), b = nodeById(d, e.b)
      if (a && b && interior(pt, a, b)) {
        d.edges = d.edges.filter((x) => x !== e)
        d.edges.push({ a: e.a, b: id }, { a: id, b: e.b })
        touched.add(id)
        notes.push(`${keyOfEdge(e)} 부재를 ${id}에서 나눠 연결했어요`)
      }
    }
    return id
  }
  const ia = ensure(p), ib = ensure(q)
  const mids = d.nodes.filter((n) => interior(n, p, q)).sort((m, n) => dot(p, q, m) - dot(p, q, n))
  const chain = [ia, ...mids.map((m) => m.id), ib]
  const added: string[] = []
  let grow = 0
  for (let i = 0; i < chain.length - 1; i++) {
    const k = edgeKey(chain[i], chain[i + 1])
    if (hasEdge(d, k)) continue
    d.edges.push({ a: chain[i], b: chain[i + 1] })
    added.push(k)
    touched.add(chain[i]); touched.add(chain[i + 1])
    const a = nodeById(d, chain[i]), b = nodeById(d, chain[i + 1])
    if (a && b) grow += memberLength(a, b)
  }
  if (!added.length) return keep(src, '이미 있는 부재예요')
  if (mids.length) notes.push(`지나는 점 ${mids.map((m) => m.id).join(', ')}에서 나눠 이었어요`)
  const merged: string[] = []
  for (const id of touched) { const k = mergeStraight(d, id); if (k) merged.push(k) }
  if (merged.length) notes.push('곧게 이어진 부재를 하나로 합쳤어요')
  const focus = [...added.filter((k) => hasEdge(d, k)), ...merged.filter((k) => hasEdge(d, k))]
  const head = `부재 ${added.length}개 추가 · 재료 +${fmt1(grow * 2)}m(양쪽 옆면)`
  return { design: d, changed: true, text: [head, ...notes].join(' · '), level: notes.length ? 'info' : 'ok', focus }
}

/** 곡선 획을 순서대로 이은 직선 부재들로 추가한다(한 번의 되돌리기 단위). */
export function addPolyline(src: Design, pts: XY[]): Edit {
  if (pts.length < 2) return keep(src, '두 점 이상 필요해요')
  let d = src
  let n = 0
  const focus: string[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const r = addMember(d, pts[i], pts[i + 1])
    if (r.level === 'warn') return keep(src, r.text, 'warn')
    if (r.changed) { d = r.design; n++; focus.push(...r.focus) }
  }
  if (!n) return keep(src, '이미 있는 부재예요')
  const grow = materialOf(d) - materialOf(src)
  return { design: d, changed: true, text: `곡선을 직선 부재 ${pts.length - 1}개로 나눠 그렸어요 · 재료 +${fmt1(grow)}m`, level: 'info', focus: focus.filter((k) => hasEdge(d, k)) }
}

export function removeMember(src: Design, key: string): Edit {
  if (isRoadKey(key)) return keep(src, '도로 부재는 지울 수 없어요', 'warn', [key])
  const gone = src.edges.find((e) => keyOfEdge(e) === key)
  if (!gone) return keep(src, '이미 없는 부재예요')
  const d = cloneDesign(src)
  d.edges = d.edges.filter((e) => keyOfEdge(e) !== key)
  const merged = [gone.a, gone.b].map((id) => mergeStraight(d, id)).filter((k): k is string => k !== null)
  const orphans = pruneOrphans(d)
  const cut = round3(materialOf(src) - materialOf(d))
  const extra = [merged.length ? '곧게 남은 부재를 하나로 합쳤어요' : '', orphans.length ? `혼자 남은 점 ${orphans.join(', ')}도 정리했어요` : ''].filter(Boolean)
  return { design: d, changed: true, text: [`부재를 지웠어요 · 재료 -${fmt1(cut)}m`, ...extra].join(' · '), level: 'ok', focus: merged }
}

export function removePoint(src: Design, id: string): Edit {
  if (isDeckId(id)) return keep(src, '도로 점은 지울 수 없어요', 'warn', [id])
  if (!nodeById(src, id)) return keep(src, '이미 없는 점이에요')
  const d = cloneDesign(src)
  const lost = d.edges.filter((e) => e.a === id || e.b === id)
  const nbs = lost.map((e) => (e.a === id ? e.b : e.a))
  d.nodes = d.nodes.filter((x) => x.id !== id)
  d.edges = d.edges.filter((e) => e.a !== id && e.b !== id)
  d.ties = d.ties.filter((t) => t !== id)
  const merged = nbs.map((n) => mergeStraight(d, n)).filter((k): k is string => k !== null)
  pruneOrphans(d)
  return { design: d, changed: true, text: `점 ${id}와 연결된 부재 ${lost.length}개를 지웠어요`, level: 'ok', focus: merged }
}

export function toggleTie(src: Design, id: string): Edit {
  if (isDeckId(id)) return keep(src, '도로 가로보는 이미 자동으로 있어요', 'info', [id])
  if (!nodeById(src, id)) return keep(src, '없는 점이에요', 'warn')
  const d = cloneDesign(src)
  const on = d.ties.includes(id)
  d.ties = on ? d.ties.filter((t) => t !== id) : [...d.ties, id]
  return { design: d, changed: true, text: on ? `${id} 가로 연결을 풀었어요 · 재료 -${fmt1(WIDTH_M)}m` : `${id}을(를) 반대편과 이었어요 · 재료 +${fmt1(WIDTH_M)}m`, level: 'ok', focus: [id] }
}

/** 교차하지만 접합되지 않은 두 부재의 교차점(끝점 공유·겹침 제외). */
export function crossings(d: Design): XY[] {
  const { pos, edges } = cleanParts(d)
  const out: XY[] = []
  for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
    const a = pos.get(edges[i].a), b = pos.get(edges[i].b), c = pos.get(edges[j].a), e = pos.get(edges[j].b)
    if (!a || !b || !c || !e) continue
    const d1 = cross(a, b, c), d2 = cross(a, b, e), d3 = cross(c, e, a), d4 = cross(c, e, b)
    if (d1 * d2 < 0 && d3 * d4 < 0) {
      const t = d3 / (d3 - d4)
      out.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
    }
  }
  return out
}

const snap = (p: XY): XY => ({ x: Math.round(p.x), y: Math.round(p.y) })
/**
 * 드래그 획을 격자점 목록으로 바꾼다. 거의 곧으면 시작·끝 두 점(직선 부재 하나),
 * 크게 휘면 획이 지나간 격자점을 순서대로 이어 직선 부재 여러 개로 명시적으로 나눈다.
 */
export function strokePoints(path: XY[], start: XY, end: XY): { pts: XY[]; curve: boolean } {
  const straight = { pts: [start, end], curve: false }
  if (start.x === end.x && start.y === end.y) return straight
  const bend = path.reduce((m, p) => Math.max(m, distToSegment(p, start, end)), 0)
  if (bend < 0.8) return straight
  const pts: XY[] = [start]
  for (const p of path) {
    const g = snap(p)
    if (Math.hypot(p.x - g.x, p.y - g.y) > 0.32 || placeError(g.x, g.y)) continue
    const back = pts.findIndex((q) => q.x === g.x && q.y === g.y)
    if (back >= 0) { pts.length = back + 1; continue }
    pts.push(g)
  }
  const back = pts.findIndex((q) => q.x === end.x && q.y === end.y)
  if (back >= 0) pts.length = back + 1
  else pts.push(end)
  for (let i = 1; i < pts.length - 1;) {
    if (interior(pts[i], pts[i - 1], pts[i + 1])) pts.splice(i, 1)
    else i++
  }
  return pts.length > 2 ? { pts, curve: true } : straight
}

// ───────── 재료 ─────────
export type Material = {
  total: number; limit: number; remaining: number; over: number
  side: number; fixed: number; ties: number; tieM: number
  members: number; extra: number
  /** 한도 안으로 돌아가려면 한쪽 옆면에서 줄일 길이(m). 옆면 1m = 전체 2m. */
  cutSide: number
  /** 그린 순서대로 더했을 때 한도를 넘긴 부재 키와 가로 연결(tie:ID). */
  overflow: string[]
}

export function materialInfo(d: Design): Material {
  const { pos, edges } = cleanParts(d)
  const fixed = FIXED_CROSSBEAMS * WIDTH_M
  let side = 0
  let running = fixed
  const overflow: string[] = []
  for (const e of edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    if (!a || !b) continue
    const L = memberLength(a, b)
    side += L
    running += 2 * L
    if (running > MATERIAL_LIMIT_M + 1e-9 && !isRoadKey(keyOfEdge(e))) overflow.push(keyOfEdge(e))
  }
  const ties = [...new Set(d.ties)].filter((t) => pos.has(t) && !isDeckId(t))
  for (const t of ties) {
    running += WIDTH_M
    if (running > MATERIAL_LIMIT_M + 1e-9) overflow.push(`tie:${t}`)
  }
  const total = materialOf(d)
  const over = Math.max(0, round3(total - MATERIAL_LIMIT_M))
  return {
    total, limit: MATERIAL_LIMIT_M, remaining: round3(MATERIAL_LIMIT_M - total), over,
    side: round3(side), fixed, ties: ties.length, tieM: ties.length * WIDTH_M,
    members: edges.length, extra: edges.filter((e) => !isRoadKey(keyOfEdge(e))).length,
    cutSide: round3(over / 2), overflow: over > 0 ? overflow : [],
  }
}

// ───────── 시작 도면 ─────────
export type Source = 'draft' | 'lab' | 'labRun' | 'idea' | 'base'
export const SOURCE_LABEL: Record<Source, string> = {
  draft: '5차시 작업본', lab: '4차시 설계', labRun: '4차시 실험 도면', idea: '3차시 선택안', base: '기본 도로',
}
/** 화면이 다시 쓸 수 있는 기록 필드. 읽지 못한 원본은 덮어쓰기 전에 보관함에 남긴다. */
export type KeptField = 'labRun' | 'first' | 'last' | 'history' | 'bridgeName' | 'drivePrediction' | 'driveInterpretation'
  | 'interpretation' | 'plan' | 'justification' | 'vehicle' | 'notes'
export type BackupFrom = Source | KeptField
export const BACKUP_LABEL: Record<BackupFrom, string> = {
  ...SOURCE_LABEL, first: '최초 정상 계산', last: '최근 재실험', history: '시험 기록', bridgeName: '다리 이름',
  drivePrediction: '5차시 예상', driveInterpretation: '5차시 해석', interpretation: '4차시 해석', plan: '개선 계획',
  justification: '최종 이유', vehicle: '목표 차량', notes: '차시 메모',
}
const KEPT: KeptField[] = ['labRun', 'first', 'last', 'history', 'bridgeName', 'drivePrediction', 'driveInterpretation', 'interpretation', 'plan', 'justification', 'vehicle', 'notes']
/** 4차시 화면과 5차시 화면이 각각 다시 쓰는 필드(설계 후보 제외). */
export const L4_KEPT: KeptField[] = ['labRun', 'interpretation', 'plan', 'notes']
export const L5_KEPT: KeptField[] = ['first', 'last', 'history', 'bridgeName', 'drivePrediction', 'driveInterpretation', 'justification', 'vehicle', 'notes']
const BACKUP_FROM: BackupFrom[] = ['draft', 'lab', 'idea', 'base', ...KEPT]
export const isBackupFrom = (v: unknown): v is BackupFrom => BACKUP_FROM.some((x) => x === v)
export type Backup = { from: BackupFrom; raw: string; reason: string }
export type Start = { design: Design; source: Source; fixes: Issue[]; skipped: Source[]; backups: Backup[] }

const safeJson = (v: unknown) => {
  try { return JSON.stringify(v) ?? String(v) } catch { return String(v) }
}

/** 저장소에서 읽은 값은 실행 중 손상됐을 수 있어 모든 후보를 unknown으로 받고 직접 검사한다. Record6도 그대로 넘길 수 있다. */
export type StartInput = { draft?: unknown; lab?: unknown; labRun?: unknown; ideas?: unknown; strategy?: unknown }

/** 저장소에서 받은 그대로의 값(손상 가능)에서 시작점 후보만 꺼낸다. */
export function startInputOf(raw: unknown): StartInput {
  if (!isObj(raw)) return {}
  return { draft: raw.draft, lab: raw.lab, labRun: raw.labRun, ideas: raw.ideas, strategy: raw.strategy }
}

/**
 * 3차시 선택안. 공통 기록에 선택 ID가 없어 3차시 화면이 고른 안을 ideas[0]으로 옮겨 두는 규칙을 따른다.
 * 대안이 하나뿐이거나 선택 근거(strategy)가 있을 때만 정규화된 선택으로 본다.
 */
export function chosenIdea(r: StartInput): unknown {
  const ideas = r.ideas
  if (!isArr(ideas) || !ideas.length) return undefined
  if (ideas.length === 1 || (isStr(r.strategy) && r.strategy.trim())) return ideas[0]
  return undefined
}

function pick(cands: [Source, unknown][]): Start {
  const skipped: Source[] = []
  const backups: Backup[] = []
  for (const [from, raw] of cands) {
    if (raw === undefined || raw === null) continue
    if (!isDesignShape(raw)) {
      backups.push({ from, raw: safeJson(raw), reason: '저장 형식이 손상돼 읽을 수 없어요' })
      skipped.push(from)
      continue
    }
    const { design, fixes } = normalizeDesign(raw)
    if (fixes.length) backups.push({ from, raw: safeJson(raw), reason: fixes.slice(0, 3).map((f) => f.text).join(' / ') })
    return { design, source: from, fixes, skipped, backups }
  }
  return { design: baseDesign(), source: 'base', fixes: [], skipped, backups }
}

/** 4차시 편집 시작점: 이미 편집한 lab → 3차시 선택안 → 기본 도로. 깊은 복사. */
export function startLab(r: StartInput): Start {
  return pick([['lab', r.lab], ['idea', chosenIdea(r)]])
}

/** 5차시 시작점: 유효한 draft → 최신 lab(불안정 포함) → labRun.design → 3차시 선택안 → 기본 도로. 깊은 복사. */
export function startDrive(r: StartInput): Start {
  const run = r.labRun
  return pick([['draft', r.draft], ['lab', r.lab], ['labRun', isObj(run) ? run.design : undefined], ['idea', chosenIdea(r)]])
}

// ───────── 기록 복원 ─────────
type TextKey = 'problem' | 'needs' | 'priority' | 'strategy' | 'prediction' | 'interpretation' | 'plan' | 'justification' | 'sdg' | 'proposal' | 'limits' | 'action'
const TEXT_KEYS: TextKey[] = ['problem', 'needs', 'priority', 'strategy', 'prediction', 'interpretation', 'plan', 'justification', 'sdg', 'proposal', 'limits', 'action']

/** 옛 본선 기록·누락 필드를 기본값으로 채워 읽는다. 손상된 선택 필드는 버리고 목록에 남긴다. 저장소에 다시 쓰지 않는다. */
export function withDefaults(raw: unknown): { record: Record6; filled: string[] } {
  const out = emptyRecord()
  if (!isObj(raw)) return { record: out, filled: ['전체'] }
  const filled: string[] = []
  for (const k of TEXT_KEYS) { const v = raw[k]; if (isStr(v)) out[k] = v; else filled.push(k) }
  const list = <T,>(k: string, ok: (v: unknown) => v is T): T[] | null => {
    const v = raw[k]
    if (isArr(v) && v.every(ok)) return v.filter(ok)
    filled.push(k)
    return null
  }
  out.criteria = list('criteria', isStr) ?? out.criteria
  out.reflection = list('reflection', isStr) ?? out.reflection
  out.ideas = list('ideas', isDesignShape) ?? out.ideas
  out.marks = list('marks', isMark) ?? out.marks
  out.interviews = list('interviews', isInterview) ?? out.interviews
  out.decisions = list('decisions', isDecision) ?? out.decisions
  out.completed = list('completed', isLesson) ?? out.completed
  const v = raw.vehicle
  if (v === null || isVehicle(v)) out.vehicle = v
  else filled.push('vehicle')
  const notes = raw.notes
  if (isObj(notes)) { for (const l of LESSONS) { const t = notes[String(l)]; if (isStr(t)) out.notes[l] = t } } else filled.push('notes')
  const bad = (k: string) => filled.push(`${k}(손상)`)
  const { lab, draft, labRun, first, last, history, bridgeName, drivePrediction, driveInterpretation } = raw
  if (isDesignShape(lab)) out.lab = lab; else if (lab !== undefined) bad('lab')
  if (isDesignShape(draft)) out.draft = draft; else if (draft !== undefined) bad('draft')
  if (isRunShape(labRun)) out.labRun = labRun; else if (labRun !== undefined) bad('labRun')
  if (isRunShape(first)) out.first = first; else if (first !== undefined) bad('first')
  if (isRunShape(last)) out.last = last; else if (last !== undefined) bad('last')
  if (isArr(history) && history.every(isRunShape)) out.history = history.filter(isRunShape); else if (history !== undefined) bad('history')
  if (isStr(bridgeName)) out.bridgeName = bridgeName; else if (bridgeName !== undefined) bad('bridgeName')
  if (isStr(drivePrediction)) out.drivePrediction = drivePrediction; else if (drivePrediction !== undefined) bad('drivePrediction')
  if (isStr(driveInterpretation)) out.driveInterpretation = driveInterpretation; else if (driveInterpretation !== undefined) bad('driveInterpretation')
  return { record: out, filled }
}

/**
 * withDefaults가 읽지 못했거나 일부만 읽은 필드의 원본. 화면이 그 필드에 새 값을 쓰기 전에 보관함에 남긴다.
 * 설계 후보(draft·lab·선택안)는 startLab·startDrive가 따로 남긴다.
 */
export function lostBackups(raw: unknown, fields: KeptField[] = KEPT): Backup[] {
  if (!isObj(raw)) return []
  const { record } = withDefaults(raw)
  const out: Backup[] = []
  for (const k of fields) {
    const v = raw[k]
    if (v === undefined || (v === null && k === 'vehicle')) continue
    const kept = safeJson(record[k])
    const was = safeJson(v)
    if (kept !== was) out.push({ from: k, raw: was, reason: '저장 형식이 맞지 않아 읽지 못한 원본이에요' })
  }
  return out
}

// ───────── 실험 상태와 기록 ─────────
export type RunState = 'waiting' | 'input' | 'unstable' | 'normal' | 'limit'
export function stateOf(run?: Run | null): RunState {
  if (!run) return 'waiting'
  if (run.outcome === 'invalid') return 'input'
  if (run.outcome === 'unstable') return 'unstable'
  if (run.outcome === 'limit') return 'limit'
  return 'normal'
}
export const STATE_INFO: Record<RunState, { label: string; mark: string; tone: 'muted' | 'warn' | 'bad' | 'good' }> = {
  waiting: { label: '실험 전', mark: '…', tone: 'muted' },
  input: { label: '입력 오류 · 계산 불가', mark: '!', tone: 'warn' },
  unstable: { label: '모형 한계 초과 · 계산 불가', mark: '△', tone: 'bad' },
  normal: { label: '계산 완료 · 비교용', mark: '✓', tone: 'good' },
  limit: { label: '재료 한도 초과', mark: '▲', tone: 'warn' },
}
export const isNormal = (r?: Run | null): r is Run => !!r && (r.outcome === 'compare' || r.outcome === 'pass')

/** 같은 실험 ID가 연달아 들어오면(두 번 누르기 등) 한 번만 남긴다. 실패한 시도도 모두 남긴다. */
export function appendAttempt(list: Run[] | undefined, run: Run): Run[] {
  const prev = list ?? []
  if (prev.length && prev[prev.length - 1].id === run.id) return prev.slice()
  return [...prev, cloneRun(run)]
}

/** 5차시 목표 차량: 최초 정상 계산이 있으면 그 차량으로 고정, 없으면 2차시 선택. */
export function targetOf(r: Pick<Record6, 'vehicle' | 'first'>): Vehicle | null {
  return r.first?.vehicle ?? r.vehicle ?? null
}

/**
 * 5차시 주행 결과를 기록 패치로 바꾼다. 4차시 필드(lab·labRun·interpretation·plan)는 쓰지 않는다.
 * first: 목표 차량의 최초 정상 계산(저장 후 불변), last: 그 뒤 목표 차량의 최신 정상 재실험, history: 모든 시도.
 */
export function drivePatch(r: Pick<Record6, 'history' | 'first' | 'vehicle'>, run: Run): Pick<Record6, 'history'> & Partial<Pick<Record6, 'first' | 'last'>> {
  const history = appendAttempt(r.history, run)
  if (!isNormal(run) || run.vehicle !== targetOf(r)) return { history }
  if (!r.first) return { history, first: cloneRun(run) }
  return { history, last: cloneRun(run) }
}

/** 목표 차량으로 한 첫 시도(실패 포함). 최초 정상 계산(first)과 구별해 보여 준다. */
export function firstAttempt(r: Pick<Record6, 'history' | 'first' | 'vehicle'>): Run | undefined {
  const t = targetOf(r)
  return (r.history ?? []).find((h) => h.vehicle === t)
}

export function labPatch(design: Design, run: Run): { lab: Design; labRun: Run } {
  return { lab: cloneDesign(design), labRun: cloneRun(run) }
}

// ───────── 비교 ─────────
function coordEdges(d: Design): Map<string, string> {
  const pos = new Map(d.nodes.map((n) => [n.id, n]))
  const m = new Map<string, string>()
  for (const e of d.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    if (!a || !b) continue
    const p = `${a.x},${a.y}`, q = `${b.x},${b.y}`
    m.set(p < q ? `${p}|${q}` : `${q}|${p}`, keyOfEdge(e))
  }
  return m
}
function coordTies(d: Design): Map<string, string> {
  const pos = new Map(d.nodes.map((n) => [n.id, n]))
  const m = new Map<string, string>()
  for (const t of d.ties) { const n = pos.get(t); if (n && !isDeckId(t)) m.set(`${n.x},${n.y}`, t) }
  return m
}

export type Diff = { added: string[]; removed: string[]; tiesAdded: string[]; tiesRemoved: string[]; color: boolean; count: number }
/** 좌표 기준 구조 차이(added는 b의 키, removed는 a의 키). 색상 변경은 개선으로 세지 않는다. */
export function diffDesign(a: Design, b: Design): Diff {
  const ea = coordEdges(a), eb = coordEdges(b), ta = coordTies(a), tb = coordTies(b)
  const added = [...eb].filter(([c]) => !ea.has(c)).map(([, k]) => k)
  const removed = [...ea].filter(([c]) => !eb.has(c)).map(([, k]) => k)
  const tiesAdded = [...tb].filter(([c]) => !ta.has(c)).map(([, k]) => k)
  const tiesRemoved = [...ta].filter(([c]) => !tb.has(c)).map(([, k]) => k)
  return { added, removed, tiesAdded, tiesRemoved, color: (a.color ?? '') !== (b.color ?? ''), count: added.length + removed.length + tiesAdded.length + tiesRemoved.length }
}

export type Factor = 'model' | 'vehicle' | 'load' | 'span' | 'support' | 'scale' | 'structure'
export const FACTOR_LABEL: Record<Factor, string> = {
  model: '모델 버전', vehicle: '차량', load: '하중', span: '경간', support: '지지 조건', scale: '표시 배율', structure: '구조',
}
const loadOf = (r: Run) => r.conditions.match(/하중\s*([\d.]+)/)?.[1] ?? r.conditions
function spanOf(d: Design): string {
  const xs = d.nodes.filter((n) => n.y === 0 && isDeckId(n.id)).map((n) => n.x)
  return xs.length ? `${Math.min(...xs)}~${Math.max(...xs)}` : '-'
}
function supportsOf(d: Design): string {
  return ['d0', LAST_DECK].map((id) => { const n = d.nodes.find((p) => p.id === id); return n ? `${n.x},${n.y}` : '-' }).join('/')
}

/** 두 실험 사이에 바뀐 요소. */
export function factorDiff(a: Run, b: Run, scaleA = 1, scaleB = 1): Factor[] {
  const out: Factor[] = []
  if (a.model !== b.model) out.push('model')
  if (a.vehicle !== b.vehicle) out.push('vehicle')
  if (loadOf(a) !== loadOf(b)) out.push('load')
  if (spanOf(a.design) !== spanOf(b.design)) out.push('span')
  if (supportsOf(a.design) !== supportsOf(b.design)) out.push('support')
  if (scaleA !== scaleB) out.push('scale')
  if (diffDesign(a.design, b.design).count > 0) out.push('structure')
  return out
}

export type Verdict = { factors: Factor[]; fair: boolean; many: boolean; text: string }
/** 구조 외 요소가 다르면 차이의 원인을 설계로 단정하지 않는다. 두 요소 이상 바뀌면 안내하되 탐색은 막지 않는다. */
export function compareVerdict(a: Run, b: Run, scaleA = 1, scaleB = 1): Verdict {
  const factors = factorDiff(a, b, scaleA, scaleB)
  const other = factors.filter((f) => f !== 'structure')
  const many = factors.length >= 2
  if (!factors.length) return { factors, fair: true, many, text: '설계와 조건이 같아서 결과도 같아요.' }
  if (other.length) {
    const names = factors.map((f) => FACTOR_LABEL[f]).join('·')
    return { factors, fair: false, many, text: `${names}이(가) 함께 달라요. 차이가 설계 때문이라고 단정할 수 없어요. 조건을 맞춰 다시 비교해요.` }
  }
  return { factors, fair: true, many, text: '조건은 같고 구조만 바뀌었어요. 바꾼 부재를 차이의 근거로 쓸 수 있어요.' }
}

export type ChangeSummary = { text: string; diff: Diff | null; materialDelta: number | null; peakDelta: number | null; verdict: Verdict | null }
/** 6차시로 넘길 변화 요약(최초 정상 계산 → 최신 재실험). */
export function changeSummary(first?: Run, last?: Run): ChangeSummary {
  if (!first || !last) return { text: first ? '재실험 기록이 아직 없어요.' : '최초 실험 기록이 없어요.', diff: null, materialDelta: null, peakDelta: null, verdict: null }
  const diff = diffDesign(first.design, last.design)
  const materialDelta = round3(last.material - first.material)
  const peakDelta = first.peak !== null && last.peak !== null ? round3(last.peak - first.peak) : null
  const verdict = compareVerdict(first, last)
  const parts = [`부재 추가 ${diff.added.length}개`, `삭제 ${diff.removed.length}개`]
  if (diff.tiesAdded.length || diff.tiesRemoved.length) parts.push(`가로 연결 +${diff.tiesAdded.length}/-${diff.tiesRemoved.length}`)
  parts.push(`재료 ${materialDelta >= 0 ? '+' : ''}${fmt1(materialDelta)}m`)
  if (peakDelta !== null) parts.push(`최대 처짐 ${peakDelta >= 0 ? '+' : ''}${peakDelta.toFixed(2)}`)
  return { text: parts.join(' · '), diff, materialDelta, peakDelta, verdict }
}

/** 6차시가 그대로 쓸 수 있는 모형 한계 안내. */
export const MODEL_LIMITS = [
  '교육용 2D 핀 트러스 상대 비교예요. 실제 안전 인증이나 홍수 저항 시험이 아니에요.',
  '양쪽 옆면은 같은 모양으로 복제되고, 가로 연결의 입체 효과는 계산하지 않아요.',
  '차량 하중은 실제 제원이 아닌 상대 값이고, 부재가 끊어지는 시점은 계산하지 않아요.',
]

// ───────── 세부 입력 묶음(notes·plan) ─────────
/**
 * 공통 Record6에 칸이 없는 세부 입력은 app/lessons와 같은 '■ 이름\n값' 묶음으로 둔다.
 * 모르는 이름·순서·이름표 없는 머리글은 그대로 두고, 값 안의 줄머리 '■ '는 '• '로 바꿔 경계를 지킨다.
 */
export const NOTE = { pick: '처진 곳', where: '바꿀 위치', effect: '예상 효과', reason: '최종 이유', road: '도로 색' }
export type NoteDoc = { head: string; fields: [string, string][] }

export function parseNote(text: string | undefined): NoteDoc {
  const parts = (text ?? '').split(/^■ /m)
  const fields: [string, string][] = []
  for (const part of parts.slice(1)) {
    const nl = part.indexOf('\n')
    const key = (nl < 0 ? part : part.slice(0, nl)).trim()
    const value = nl < 0 ? '' : part.slice(nl + 1).trim()
    const i = fields.findIndex(([k]) => k === key)
    if (i >= 0) fields[i] = [key, value]
    else fields.push([key, value])
  }
  return { head: parts[0].trim(), fields }
}
export const noteField = (text: string | undefined, key: string) => parseNote(text).fields.find(([k]) => k === key)?.[1] ?? ''

function composeNote(doc: NoteDoc): string {
  const body = doc.fields.filter(([, v]) => v.trim()).map(([k, v]) => `■ ${k}\n${v.trim().replace(/^■ /gm, '• ')}`).join('\n')
  return [doc.head, body].filter((s) => s.length > 0).join('\n')
}

/** 지정한 이름만 바꾸고 나머지는 보존한다. 빈 값은 그 이름을 지운다. dropHead면 이름표 없는 옛 글을 버린다. */
export function setNoteFields(text: string | undefined, pairs: [string, string][], dropHead = false): string {
  const doc = parseNote(text)
  const fields = doc.fields.slice()
  for (const [k, v] of pairs) {
    const i = fields.findIndex(([key]) => key === k)
    if (i >= 0) fields[i] = [k, v]
    else fields.push([k, v])
  }
  return composeNote({ head: dropHead ? '' : doc.head, fields })
}

/** 처진 곳 표시는 옛 4차시 화면과 같이 'x=6' 형식. */
export function readPick(text: string | undefined): number | null {
  const m = /x\s*=\s*(\d+)/.exec(noteField(text, NOTE.pick))
  const x = m ? Number(m[1]) : NaN
  return DECK_XS.includes(x) ? x : null
}
export const pickText = (x: number | null) => (x === null ? '' : `x=${x}`)

export type Plan = { where: string; effect: string }
const lineOf = (t: string, k: string) => t.match(new RegExp(`^${k}\\s*:\\s*(.*)$`, 'm'))?.[1]?.trim()

/** 4차시 plan(■ 바꿀 위치/예상 효과). 이름표 없는 옛 글은 바꿀 위치로 읽는다. */
export function readPlan4(plan: string | undefined): Plan {
  const doc = parseNote(plan)
  const get = (k: string) => doc.fields.find(([key]) => key === k)?.[1]
  const where = get(NOTE.where), effect = get(NOTE.effect)
  if (where !== undefined || effect !== undefined) return { where: where ?? '', effect: effect ?? '' }
  return { where: doc.head, effect: '' }
}
export const writePlan4 = (plan: string | undefined, p: Plan) => {
  const doc = parseNote(plan)
  const migrated = !doc.fields.some(([k]) => k === NOTE.where || k === NOTE.effect)
  return setNoteFields(plan, [[NOTE.where, p.where], [NOTE.effect, p.effect]], migrated)
}

/**
 * 5차시 개선 계획(notes[5]의 ■ 바꿀 위치/예상 효과). 옛 'key: 값' 줄 형식과 이름표 없는 글도 읽는다.
 * 옛 5차시 화면이 notes[5]에 해석 글을 그대로 넣은 경우(driveInterpretation과 같음)는 계획으로 보지 않는다.
 */
export function readPlan5(r: Pick<Record6, 'notes' | 'driveInterpretation'>): Plan {
  const doc = parseNote(r.notes[5])
  const get = (k: string) => doc.fields.find(([key]) => key === k)?.[1]
  const where = get(NOTE.where), effect = get(NOTE.effect)
  if (where !== undefined || effect !== undefined) return { where: where ?? '', effect: effect ?? '' }
  const head = doc.head
  if (!head || head === (r.driveInterpretation ?? '').trim()) return { where: '', effect: '' }
  const lw = lineOf(head, NOTE.where), le = lineOf(head, NOTE.effect)
  if (lw !== undefined || le !== undefined) return { where: lw ?? '', effect: le ?? '' }
  return { where: head, effect: '' }
}

/** 5차시 세부 입력 패치. 다른 차시 칸(plan·interpretation)은 건드리지 않는다. */
export function notes5Patch(r: Pick<Record6, 'notes' | 'driveInterpretation'>, pairs: [string, string][]): Pick<Record6, 'notes'> {
  const doc = parseNote(r.notes[5])
  const hasPlan = doc.fields.some(([k]) => k === NOTE.where || k === NOTE.effect)
  const touchesPlan = pairs.some(([k]) => k === NOTE.where || k === NOTE.effect)
  // 이름표 없는 옛 계획 글은 readPlan5가 바꿀 위치로 옮겨 보여 주므로, 계획을 처음 저장할 때 머리글을 정리한다.
  const drop = touchesPlan && !hasPlan
  return { notes: { ...r.notes, 5: setNoteFields(r.notes[5], pairs, drop) } }
}

/**
 * 5차시 최종 이유: 공통 justification(평문)이 원본이고 notes[5] '최종 이유'에 사본을 둔다.
 * justification에 이미 ■ 묶음(6차시 기준 판정 등)이 있으면 덮어쓰지 않고 사본에만 쓴다.
 */
export function readReason(r: Pick<Record6, 'justification' | 'notes'>): string {
  const j = r.justification ?? ''
  if (j.trim() && !parseNote(j).fields.length) return j
  return noteField(r.notes[5], NOTE.reason)
}
export function reasonPatch(r: Pick<Record6, 'justification' | 'notes'>, reason: string): Partial<Pick<Record6, 'justification' | 'notes'>> {
  const notes = { ...r.notes, 5: setNoteFields(r.notes[5], [[NOTE.reason, reason]]) }
  if (parseNote(r.justification).fields.length) return { notes }
  return { justification: reason, notes }
}
