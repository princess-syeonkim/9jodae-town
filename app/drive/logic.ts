import type { Design, Edge, Point, Run } from '../shared/contract'
import { initialDesign } from '../shared/defaults'
import { DECK_XS } from '../shared/config'
import { run as engineRun } from '../shared/engine'

export const STEPS = [
  { id: 'L5:prep', label: '복원·준비', min: 3 },
  { id: 'L5:draw', label: 'DRAW', min: 10 },
  { id: 'L5:connect', label: 'CONNECT', min: 5 },
  { id: 'L5:create', label: 'CREATE', min: 7 },
  { id: 'L5:drive', label: 'DRIVE', min: 13 },
  { id: 'L5:improve', label: '개선·비교', min: 7 },
] as const

export const GRID_MAX_X = 12
export const GRID_MAX_Y = 5

export const edgeKey = (e: Edge) => [e.a, e.b].sort().join('-')
export const pointId = (x: number, y: number) => (y === 0 && x % 2 === 0 ? `d${x}` : `n${x}_${y}`)

export const clone = <T,>(v: T): T => structuredClone(v)

export type DraftFrom = 'draft' | 'labDraft' | 'lab' | 'idea' | 'initial'
export const DRAFT_FROM_TEXT: Record<DraftFrom, string> = {
  draft: '저장된 5차시 작업 도면',
  labDraft: '4차시 최신 도면',
  lab: '4차시 정상 실험 도면',
  idea: '3차시 선택 대안',
  initial: '기본 도로',
}

/**
 * 5차시 시작 도면. 저장된 5차시 draft > 4차시 최신 도면 > 4차시 정상 실험 도면 > 3차시 선택안 > 기본 도로.
 * 언제나 복사본을 돌려주므로 앞 차시 원본은 바뀌지 않는다.
 */
export function pickDraft(rec: { draft?: Design; labDraft?: Design; lab?: Design; ideas?: Design[] }): { draft: Design; from: DraftFrom } {
  if (rec.draft) return { draft: clone(rec.draft), from: 'draft' }
  if (rec.labDraft) return { draft: clone(rec.labDraft), from: 'labDraft' }
  if (rec.lab) return { draft: clone(rec.lab), from: 'lab' }
  if (rec.ideas?.[0]) return { draft: clone(rec.ideas[0]), from: 'idea' }
  return { draft: initialDesign(), from: 'initial' }
}

export function pruneOrphans(d: Design): Design {
  const used = new Set<string>()
  d.edges.forEach(e => { used.add(e.a); used.add(e.b) })
  const nodes = d.nodes.filter(n => /^d\d+$/.test(n.id) || used.has(n.id))
  const ids = new Set(nodes.map(n => n.id))
  return { ...d, nodes, ties: d.ties.filter(t => ids.has(t)) }
}

export function addEdge(d: Design, p: Point, q: Point): Design {
  if (p.x === q.x && p.y === q.y) return d
  const e: Edge = { a: p.id, b: q.id }
  if (d.edges.some(x => edgeKey(x) === edgeKey(e))) return d
  const nodes = clone(d.nodes)
  for (const pt of [p, q]) if (!nodes.some(n => n.id === pt.id)) nodes.push({ ...pt })
  return { ...d, nodes, edges: [...d.edges, e] }
}

export function removeEdge(d: Design, key: string): Design {
  return pruneOrphans({ ...d, edges: d.edges.filter(e => edgeKey(e) !== key) })
}

export function toggleTie(d: Design, id: string): Design {
  if (/^d\d+$/.test(id)) return d
  return { ...d, ties: d.ties.includes(id) ? d.ties.filter(t => t !== id) : [...d.ties, id] }
}

export function diffDesigns(a: Design, b: Design): { added: string[]; removed: string[]; tiesAdded: string[]; tiesRemoved: string[]; count: number } {
  const ka = new Set(a.edges.map(edgeKey)), kb = new Set(b.edges.map(edgeKey))
  const added = [...kb].filter(k => !ka.has(k)).sort()
  const removed = [...ka].filter(k => !kb.has(k)).sort()
  const ta = new Set(a.ties), tb = new Set(b.ties)
  const tiesAdded = [...tb].filter(k => !ta.has(k)).sort()
  const tiesRemoved = [...ta].filter(k => !tb.has(k)).sort()
  return { added, removed, tiesAdded, tiesRemoved, count: added.length + removed.length + tiesAdded.length + tiesRemoved.length }
}

/** 3D 좌표를 SVG에 회전·투영한다. 실제 물리 3D가 아니라 표현용 투영. */
export function project(x: number, y: number, z: number, view: 'front' | 'top' | 'iso', yawDeg: number): { sx: number; sy: number } {
  if (view === 'front') return { sx: x, sy: -y }
  if (view === 'top') return { sx: x, sy: z }
  const t = (yawDeg * Math.PI) / 180
  const cx = x - 6, cz = z - 1
  const rx = cx * Math.cos(t) - cz * Math.sin(t)
  const rz = cx * Math.sin(t) + cz * Math.cos(t)
  return { sx: rx, sy: -y * 0.95 + rz * 0.45 }
}

export function bridgeSegments(d: Design): { a: [number, number, number]; b: [number, number, number]; kind: 'member' | 'tie' | 'fixed' }[] {
  const pos = new Map(d.nodes.map(n => [n.id, n]))
  const out: { a: [number, number, number]; b: [number, number, number]; kind: 'member' | 'tie' | 'fixed' }[] = []
  for (const e of d.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    if (!a || !b) continue
    for (const z of [0, 2]) out.push({ a: [a.x, a.y, z], b: [b.x, b.y, z], kind: 'member' })
  }
  for (const x of DECK_XS) out.push({ a: [x, 0, 0], b: [x, 0, 2], kind: 'fixed' })
  for (const t of d.ties) {
    const p = pos.get(t)
    if (p) out.push({ a: [p.x, p.y, 0], b: [p.x, p.y, 2], kind: 'tie' })
  }
  return out
}

export function runLast(d: Design, v: Run['vehicle'], run: typeof engineRun = engineRun): Run { return run(d, v) }

/** 5차시 진행 위치. 5차시 전용 해석·근거(driveInterpretation·driveJustification)로만 판단한다. */
export function stepStatus(rec: { draft?: unknown; first?: unknown; last?: unknown; driveInterpretation?: string; driveJustification?: string }): string {
  if (rec.last && rec.driveJustification?.trim()) return 'L5:improve:done'
  if (rec.last) return 'L5:improve'
  if (rec.first && rec.driveInterpretation?.trim()) return 'L5:improve'
  if (rec.first) return 'L5:drive'
  if (rec.draft) return 'L5:draw'
  return 'L5:prep'
}
