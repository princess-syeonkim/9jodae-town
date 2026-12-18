import type { Design, Run, Vehicle } from './contract'
import {
  CELL_M, COMPARISON_NOTE, DECK_XS, DISPLACEMENT_UNIT, ENGINE_VERSION, EA, FIXED_CROSSBEAMS,
  LOAD_NODE_XS, MATERIAL_LIMIT_M, PASS_PEAK_THRESHOLD, SINGULAR_TOLERANCE, VEHICLE_LOAD, WIDTH_M,
} from './config'
import { GRID_H, GRID_W } from './defaults'

const cache = new Map<string, Run>()

function canonical(d: Design, v: Vehicle): string {
  const nodes = d.nodes.map(n => `${n.id}:${n.x},${n.y}`).sort().join(';')
  const edges = d.edges.map(e => [e.a, e.b].sort().join('-')).sort().join(';')
  const ties = [...d.ties].sort().join(',')
  return `${ENGINE_VERSION}|${v}|${nodes}|${edges}|${ties}`
}

function hash(s: string): string {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0 }
  return h.toString(36)
}

/** 도형 해시: 모델·차량·설계가 같을 때만 같은 값. 비교 가능성 판단에 쓴다. */
export function designHash(d: Design, v: Vehicle): string {
  return hash(canonical(d, v))
}

/** 재료량(m): 두 옆면 부재 길이 합 + 고정 가로보 7개 + 선택 가로보. 중복·미등록 ID는 제외. */
export function materialOf(d: Design): number {
  const pos = new Map(d.nodes.map(n => [n.id, n]))
  const seen = new Set<string>()
  let side = 0
  for (const e of d.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    if (!a || !b || e.a === e.b) continue
    const key = [e.a, e.b].sort().join('-')
    if (seen.has(key)) continue
    seen.add(key)
    side += Math.hypot(a.x - b.x, a.y - b.y) * CELL_M
  }
  const fixed = new Set(DECK_XS.map(x => `d${x}`))
  const ties = new Set(d.ties.filter(t => pos.has(t) && !fixed.has(t)))
  const total = 2 * side + FIXED_CROSSBEAMS * WIDTH_M + ties.size * WIDTH_M
  return Math.round(total * 1000) / 1000
}

function validate(d: Design): string | null {
  const ids = new Set<string>()
  for (const n of d.nodes) {
    if (!Number.isFinite(n.x) || !Number.isFinite(n.y)) return '좌표가 숫자가 아니에요'
    if (!Number.isInteger(n.x) || !Number.isInteger(n.y) || n.x < 0 || n.x > GRID_W || n.y < 0 || n.y > GRID_H) return '격자 밖 절점이 있어요'
    if (ids.has(n.id)) return '중복된 절점 ID가 있어요'
    ids.add(n.id)
  }
  for (const x of DECK_XS) {
    const n = d.nodes.find(p => p.id === `d${x}`)
    if (!n) return `도로 절점 d${x}가 없어요`
    if (n.x !== x || n.y !== 0) return `도로 절점 d${x}의 위치가 달라요`
  }
  const pos = new Map(d.nodes.map(n => [n.id, n]))
  const seen = new Set<string>()
  for (const e of d.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    if (!a || !b) return '등록되지 않은 절점을 잇는 부재가 있어요'
    if (a.x === b.x && a.y === b.y) return '길이가 0인 부재가 있어요'
    const key = [e.a, e.b].sort().join('-')
    if (seen.has(key)) return '중복된 부재가 있어요'
    seen.add(key)
  }
  const adj = new Map<string, string[]>()
  for (const n of d.nodes) adj.set(n.id, [])
  for (const e of d.edges) { adj.get(e.a)!.push(e.b); adj.get(e.b)!.push(e.a) }
  const visit = new Set<string>(['d0'])
  const stack = ['d0']
  while (stack.length) for (const nb of adj.get(stack.pop()!)!) if (!visit.has(nb)) { visit.add(nb); stack.push(nb) }
  if (visit.size !== d.nodes.length) return '연결이 끊긴 절점이 있어요'
  return null
}

/** 부분 피벗 가우스 소거. 특이하면 null. 오른쪽 변 여러 개를 동시에 푼다. */
function solve(A: number[][], B: number[][]): number[][] | null {
  const n = A.length
  const m = B[0]?.length ?? 0
  let scale = 0
  for (let i = 0; i < n; i++) scale = Math.max(scale, Math.abs(A[i][i]))
  if (!(scale > 0)) return null
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    if (!(Math.abs(A[p][c]) > SINGULAR_TOLERANCE * scale)) return null
    if (p !== c) { [A[p], A[c]] = [A[c], A[p]];[B[p], B[c]] = [B[c], B[p]] }
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c]
      if (f === 0) continue
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]
      for (let k = 0; k < m; k++) B[r][k] -= f * B[c][k]
    }
  }
  const X = Array.from({ length: n }, () => new Array<number>(m).fill(0))
  for (let k = 0; k < m; k++) {
    for (let r = n - 1; r >= 0; r--) {
      let s = B[r][k]
      for (let c = r + 1; c < n; c++) s -= A[r][c] * X[c][k]
      X[r][k] = s / A[r][r]
    }
  }
  return X
}

function conditions(v: Vehicle): string {
  return `${ENGINE_VERSION} · 차량 ${v} 상대 하중 ${VEHICLE_LOAD[v]} · EA=${EA} · ${DISPLACEMENT_UNIT} · ${COMPARISON_NOTE}`
}

function make(d: Design, v: Vehicle, outcome: Run['outcome'], peak: number | null, location: number | null, profile: number[]): Run {
  const key = canonical(d, v)
  return {
    id: `run-${hash(key)}`, model: ENGINE_VERSION, vehicle: v, design: structuredClone(d),
    material: materialOf(d), peak, location, outcome, profile, conditions: conditions(v),
  }
}

function compute(d: Design, v: Vehicle): Run {
  const err = validate(d)
  if (err) return make(d, v, 'invalid', null, null, [])
  const idx = new Map(d.nodes.map((n, i) => [n.id, i]))
  const N = d.nodes.length
  const K = Array.from({ length: 2 * N }, () => new Array<number>(2 * N).fill(0))
  for (const e of d.edges) {
    const i = idx.get(e.a)!, j = idx.get(e.b)!
    const a = d.nodes[i], b = d.nodes[j]
    const L = Math.hypot(b.x - a.x, b.y - a.y)
    const c = (b.x - a.x) / L, s = (b.y - a.y) / L
    const k = EA / L
    const m = [[c * c, c * s], [c * s, s * s]]
    const dof = [2 * i, 2 * i + 1, 2 * j, 2 * j + 1]
    for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) {
      const sign = (r < 2) === (q < 2) ? 1 : -1
      K[dof[r]][dof[q]] += sign * k * m[r % 2][q % 2]
    }
  }
  const fixed = new Set<number>([2 * idx.get('d0')!, 2 * idx.get('d0')! + 1, 2 * idx.get('d12')! + 1])
  const free: number[] = []
  for (let i = 0; i < 2 * N; i++) if (!fixed.has(i)) free.push(i)
  const A = free.map(r => free.map(c => K[r][c]))
  const loadDofs = LOAD_NODE_XS.map(x => 2 * idx.get(`d${x}`)! + 1)
  const B = free.map(r => loadDofs.map(ld => (r === ld ? -VEHICLE_LOAD[v] : 0)))
  const X = solve(A, B)
  if (!X) return make(d, v, 'unstable', null, null, [])
  const pos = new Map(free.map((f, i) => [f, i]))
  const profile = DECK_XS.map(x => {
    const dof = 2 * idx.get(`d${x}`)! + 1
    const row = pos.get(dof)
    if (row === undefined) return 0
    let worst = -Infinity
    for (let k = 0; k < loadDofs.length; k++) worst = Math.max(worst, -X[row][k])
    return worst
  })
  if (profile.some(p => !Number.isFinite(p))) return make(d, v, 'invalid', null, null, [])
  let best = 0
  for (let i = 1; i < profile.length; i++) if (profile[i] > profile[best]) best = i
  const peak = profile[best]
  const location = DECK_XS[best]
  const mat = materialOf(d)
  let outcome: Run['outcome'] = 'compare'
  if (mat > MATERIAL_LIMIT_M) outcome = 'limit'
  else if (PASS_PEAK_THRESHOLD !== null && peak <= PASS_PEAK_THRESHOLD) outcome = 'pass'
  return make(d, v, outcome, peak, location, profile)
}

/** 설계 해시와 설정으로 캐시되는 순수 계산. 애니메이션과 무관. */
export function run(d: Design, v: Vehicle): Run {
  const key = canonical(d, v)
  const hit = cache.get(key)
  if (hit) return structuredClone(hit)
  const r = compute(d, v)
  cache.set(key, r)
  return structuredClone(r)
}

export function overLimit(d: Design): boolean {
  return materialOf(d) > MATERIAL_LIMIT_M
}

/** 모델·차량·경간·지점·EA·하중이 같을 때만 비교 가능. */
export function comparable(a: Run, b: Run): boolean {
  return a.model === b.model && a.vehicle === b.vehicle
}
