/**
 * 독립 검증용 2D 핀 트러스 해석기.
 * 공식 결과는 항상 호스트의 props.run(공용 엔진)을 쓴다. 이 파일은
 *  (1) 공용 엔진 없이 돌리는 개발용 확인 화면, (2) 하중 위치별 변형 재생, (3) 흔들리는 점 힌트에만 쓴다.
 * 정상 경로의 조립·부분 피벗 소거 순서를 공용 엔진과 똑같이 맞춰 같은 값을 낸다(solver.test.ts 비교).
 */
import type { Design, Run, Vehicle } from '../shared/contract'
import {
  COMPARISON_NOTE, DECK_XS, DISPLACEMENT_UNIT, EA, ENGINE_VERSION, LOAD_NODE_XS,
  MATERIAL_LIMIT_M, PASS_PEAK_THRESHOLD, SINGULAR_TOLERANCE, VEHICLE_LOAD,
} from '../shared/config'
import { designHash, materialOf } from '../shared/engine'
import { checkDesign, LAST_DECK } from './model'

export type SolveStatus = 'ok' | 'input' | 'disconnected' | 'mechanism' | 'singular' | 'nan'
export const STATUS_TEXT: Record<SolveStatus, string> = {
  ok: '계산 완료',
  input: '입력 오류: 점이나 부재 정보가 올바르지 않아요',
  disconnected: '연결되지 않은 점이 있어요',
  mechanism: '부재 수가 부족해 모양이 흔들려요',
  singular: '부재 수는 충분하지만 배치 때문에 흔들리는 부분이 있어요',
  nan: '계산 값이 숫자가 아니에요',
}
export type Disp = Record<string, { dx: number; dy: number }>
export type Solution = {
  status: SolveStatus
  /** x=0,2,…,12 처짐(아래 양수). 계산 불가면 []. */
  profile: number[]
  peak: number | null
  /** 최대 처짐 x 좌표(인덱스 아님). */
  location: number | null
  /** LOAD_NODE_XS 순서의 하중 위치별 절점 변위. 정상일 때만 채운다. */
  steps: { x: number; disp: Disp }[]
  /** 기구 모드에서 움직이는 점과 상대 크기(0~1). */
  moving: { id: string; amount: number }[]
  counts: { members: number; joints: number; reactions: number }
  issues: string[]
}

const REACTIONS = 3

/** 공용 엔진 validate와 같은 조건만 계산 불가로 본다(겹친 위치·가로 연결 오류는 엔진도 계산한다). */
function engineIssues(d: Design): { input: string[]; loose: string[] } {
  const issues = checkDesign(d)
  const input = issues.filter((i) => i.code === 'coord' || i.code === 'range' || i.code === 'dupNode' || i.code === 'deck'
    || i.code === 'edgeRef' || i.code === 'zero' || i.code === 'dupEdge').map((i) => i.text)
  const loose = issues.find((i) => i.code === 'loose')?.ids ?? []
  return { input, loose }
}

/** 공용 엔진과 같은 부분 피벗 가우스 소거. 특이하면 null. */
function eliminate(A: number[][], B: number[][]): number[][] | null {
  const n = A.length
  const m = B[0]?.length ?? 0
  let scale = 0
  for (let i = 0; i < n; i++) scale = Math.max(scale, Math.abs(A[i][i]))
  if (!(scale > 0)) return null
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    if (!(Math.abs(A[p][c]) > SINGULAR_TOLERANCE * scale)) return null
    if (p !== c) { [A[p], A[c]] = [A[c], A[p]]; [B[p], B[c]] = [B[c], B[p]] }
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

/** 계수 행렬의 영공간 기저(행 축약). 특이할 때 어떤 자유도가 힘 없이 움직이는지 찾는다. */
export function nullBasis(A: number[][]): number[][] {
  const n = A.length
  const M = A.map((r) => r.slice())
  let scale = 0
  for (let i = 0; i < n; i++) scale = Math.max(scale, Math.abs(M[i][i]))
  const tol = SINGULAR_TOLERANCE * (scale > 0 ? scale : 1)
  const piv: number[] = []
  let row = 0
  for (let c = 0; c < n && row < n; c++) {
    let p = row
    for (let r = row + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (!(Math.abs(M[p][c]) > tol)) { for (let r = row; r < n; r++) M[r][c] = 0; continue }
    if (p !== row) [M[p], M[row]] = [M[row], M[p]]
    for (let r = 0; r < n; r++) {
      if (r === row) continue
      const f = M[r][c] / M[row][c]
      if (f === 0) continue
      for (let k = c; k < n; k++) M[r][k] -= f * M[row][k]
    }
    piv.push(c)
    row++
  }
  const isPiv = new Set(piv)
  const out: number[][] = []
  for (let f = 0; f < n; f++) {
    if (isPiv.has(f)) continue
    const x = new Array<number>(n).fill(0)
    x[f] = 1
    piv.forEach((pc, r) => { x[pc] = -M[r][f] / M[r][pc] })
    out.push(x)
  }
  return out
}

const empty = (status: SolveStatus, counts: Solution['counts'], issues: string[] = [], moving: Solution['moving'] = []): Solution =>
  ({ status, profile: [], peak: null, location: null, steps: [], moving, counts, issues })

export function solve(d: Design, v: Vehicle): Solution {
  const counts = { members: d.edges.length, joints: d.nodes.length, reactions: REACTIONS }
  const { input, loose } = engineIssues(d)
  if (input.length) return empty('input', counts, input)
  if (loose.length) return empty('disconnected', counts, [`연결되지 않은 점: ${loose.join(', ')}`], loose.map((id) => ({ id, amount: 1 })))

  const idx = new Map(d.nodes.map((n, i) => [n.id, i]))
  const at = (id: string) => idx.get(id) ?? -1
  const N = d.nodes.length
  const K = Array.from({ length: 2 * N }, () => new Array<number>(2 * N).fill(0))
  for (const e of d.edges) {
    const i = at(e.a), j = at(e.b)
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
  const fixed = new Set<number>([2 * at('d0'), 2 * at('d0') + 1, 2 * at(LAST_DECK) + 1])
  const free: number[] = []
  for (let i = 0; i < 2 * N; i++) if (!fixed.has(i)) free.push(i)
  const A = free.map((r) => free.map((c) => K[r][c]))
  const loadDofs = LOAD_NODE_XS.map((x) => 2 * at(`d${x}`) + 1)
  const B = free.map((r) => loadDofs.map((ld) => (r === ld ? -VEHICLE_LOAD[v] : 0)))
  const X = eliminate(A.map((r) => r.slice()), B)
  if (!X) {
    const basis = nullBasis(A)
    const amount = new Map<string, number>()
    for (const vec of basis) {
      const top = vec.reduce((mx, x) => Math.max(mx, Math.abs(x)), 0) || 1
      free.forEach((g, r) => {
        const id = d.nodes[Math.floor(g / 2)].id
        amount.set(id, Math.max(amount.get(id) ?? 0, Math.abs(vec[r]) / top))
      })
    }
    const moving = [...amount].filter(([, a]) => a > 0.05).map(([id, a]) => ({ id, amount: Math.round(a * 1000) / 1000 })).sort((p, q) => q.amount - p.amount)
    const status: SolveStatus = d.edges.length + REACTIONS < 2 * N ? 'mechanism' : 'singular'
    return empty(status, counts, [STATUS_TEXT[status]], moving)
  }
  const row = new Map(free.map((g, i) => [g, i]))
  const val = (g: number, k: number) => { const r = row.get(g); return r === undefined ? 0 : X[r][k] }
  const profile = DECK_XS.map((x) => {
    const g = 2 * at(`d${x}`) + 1
    const r = row.get(g)
    if (r === undefined) return 0
    let worst = -Infinity
    for (let k = 0; k < loadDofs.length; k++) worst = Math.max(worst, -X[r][k])
    return worst
  })
  if (profile.some((p) => !Number.isFinite(p))) return empty('nan', counts, [STATUS_TEXT.nan])
  let best = 0
  for (let i = 1; i < profile.length; i++) if (profile[i] > profile[best]) best = i
  const steps = LOAD_NODE_XS.map((x, k) => {
    const disp: Disp = {}
    d.nodes.forEach((n, i) => { disp[n.id] = { dx: val(2 * i, k), dy: val(2 * i + 1, k) } })
    return { x, disp }
  })
  return { status: 'ok', profile, peak: profile[best], location: DECK_XS[best], steps, moving: [], counts, issues: [] }
}

/** 공용 엔진 없이 돌릴 때만 쓰는 독립 검증용 결과. 모델 이름이 달라 공용 결과와 섞여 비교되지 않는다. */
export const LOCAL_MODEL = `local-check:${ENGINE_VERSION}`

export function localRun(d: Design, v: Vehicle): Run {
  const sol = solve(d, v)
  const material = materialOf(d)
  let outcome: Run['outcome'] = 'compare'
  if (sol.status === 'input' || sol.status === 'disconnected' || sol.status === 'nan') outcome = 'invalid'
  else if (sol.status === 'mechanism' || sol.status === 'singular') outcome = 'unstable'
  else if (material > MATERIAL_LIMIT_M) outcome = 'limit'
  else if (PASS_PEAK_THRESHOLD !== null && sol.peak !== null && sol.peak <= PASS_PEAK_THRESHOLD) outcome = 'pass'
  return {
    id: `run-local-${designHash(d, v)}`, model: LOCAL_MODEL, vehicle: v,
    design: { nodes: d.nodes.map((n) => ({ ...n })), edges: d.edges.map((e) => ({ ...e })), ties: d.ties.slice(), ...(d.color === undefined ? {} : { color: d.color }) },
    material, peak: sol.peak, location: sol.location, outcome, profile: sol.profile,
    conditions: `${LOCAL_MODEL} · 독립 검증용 근사 · 차량 ${v} 상대 하중 ${VEHICLE_LOAD[v]} · EA=${EA} · ${DISPLACEMENT_UNIT} · ${COMPARISON_NOTE}`,
  }
}

/**
 * 호스트 결과와 같은 모델·같은 포락선일 때만 하중 위치별 변형을 재생한다.
 * 다르면 null을 돌려주고, 화면은 주행 후 포락선만 정적으로 보여 준다.
 */
export function stepsFor(run: Run): { x: number; disp: Disp }[] | null {
  if (run.model !== ENGINE_VERSION && run.model !== LOCAL_MODEL) return null
  if (run.outcome !== 'compare' && run.outcome !== 'pass') return null
  const sol = solve(run.design, run.vehicle)
  if (sol.status !== 'ok' || sol.profile.length !== run.profile.length) return null
  const tol = 1e-9 * Math.max(1, ...run.profile.map(Math.abs))
  return sol.profile.every((p, i) => Math.abs(p - run.profile[i]) <= tol) ? sol.steps : null
}

/**
 * 차량 중심 x에서의 변형. 인접한 두 하중 위치의 결과를 선형 보간한다(선형 모델의 중첩과 같다).
 * 지점(x=0, x=12) 위와 다리 밖에서는 변형이 0이다.
 */
export function dispAt(steps: { x: number; disp: Disp }[], x: number): Disp | null {
  const last = DECK_XS[DECK_XS.length - 1]
  if (!steps.length || x <= 0 || x >= last) return null
  const pts: { x: number; disp: Disp | null }[] = [{ x: 0, disp: null }, ...steps, { x: last, disp: null }]
  let i = 0
  while (i < pts.length - 2 && pts[i + 1].x < x) i++
  const a = pts[i], b = pts[i + 1]
  const t = (x - a.x) / (b.x - a.x)
  const out: Disp = {}
  const ids = new Set([...Object.keys(a.disp ?? {}), ...Object.keys(b.disp ?? {})])
  for (const id of ids) {
    const p = a.disp?.[id], q = b.disp?.[id]
    out[id] = { dx: (p?.dx ?? 0) * (1 - t) + (q?.dx ?? 0) * t, dy: (p?.dy ?? 0) * (1 - t) + (q?.dy ?? 0) * t }
  }
  return out
}
