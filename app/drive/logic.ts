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

/** lab은 최초 1회만 복사. draft가 이미 있으면 그대로 우선한다. */
export function pickDraft(lab: Design | undefined, draft: Design | undefined): { draft: Design; from: 'draft' | 'lab' | 'initial' } {
  if (draft) return { draft: clone(draft), from: 'draft' }
  if (lab) return { draft: clone(lab), from: 'lab' }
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

export function stepStatus(rec: { draft?: unknown; first?: unknown; last?: unknown; interpretation: string; justification: string }): string {
  if (rec.last && rec.justification) return 'L5:improve:done'
  if (rec.last) return 'L5:improve'
  if (rec.first && rec.interpretation) return 'L5:improve'
  if (rec.first) return 'L5:drive'
  if (rec.draft) return 'L5:draw'
  return 'L5:prep'
}
