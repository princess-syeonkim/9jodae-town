/**
 * 입체 보기용 순수 기하: 학생의 옆면 설계(x,y)를 양쪽 옆면(z=0, z=WIDTH_M)으로 복제하고
 * 고정 가로보·선택 가로 연결·도로판·차량을 만든 뒤 원근 투영과 화가 알고리즘(먼 것부터)으로 정렬한다.
 * 정적 그림을 쓰지 않으므로 학생이 그린 모양이 그대로 입체에 나타난다(verifyBridge로 검사).
 */
import type { Design, Vehicle } from '../shared/contract'
import { DECK_XS, WIDTH_M } from '../shared/config'
import { isDeckId, isRoadKey, keyOfEdge } from './model'
import type { Disp } from './solver'

export type V3 = { x: number; y: number; z: number }
export type P2 = { x: number; y: number }
export type Face = 0 | 1
export const FACES: Face[] = [0, 1]
export const FACE_Z: [number, number] = [0, WIDTH_M]
export const LANE_Z = WIDTH_M / 2
const LAST_X = DECK_XS[DECK_XS.length - 1]

export type Seg3 = { key: string; a: V3; b: V3; kind: 'member' | 'road' | 'beam' | 'tie'; edge?: string; face?: Face; node?: string }
export type Bridge3 = { segs: Seg3[]; deck: V3[][]; joints: { id: string; face: Face; p: V3 }[] }

/** 설계(+선택 변형)를 입체 부재로 바꾼다. 같은 부재가 두 번 저장돼 있어도 한 번만 만든다. */
export function buildBridge(design: Design, disp?: Disp | null, factor = 0): Bridge3 {
  const pos = new Map<string, { x: number; y: number }>()
  for (const n of design.nodes) {
    if (pos.has(n.id) || !Number.isFinite(n.x) || !Number.isFinite(n.y)) continue
    const d = disp?.[n.id]
    pos.set(n.id, { x: n.x + (d?.dx ?? 0) * factor, y: n.y + (d?.dy ?? 0) * factor })
  }
  const segs: Seg3[] = []
  const used = new Set<string>()
  const seen = new Set<string>()
  for (const e of design.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    const k = keyOfEdge(e)
    if (!a || !b || (a.x === b.x && a.y === b.y) || seen.has(k)) continue
    seen.add(k)
    used.add(e.a); used.add(e.b)
    for (const face of FACES) {
      const z = FACE_Z[face]
      segs.push({ key: `${k}@${face}`, edge: k, face, kind: isRoadKey(k) ? 'road' : 'member', a: { x: a.x, y: a.y, z }, b: { x: b.x, y: b.y, z } })
    }
  }
  for (const x of DECK_XS) {
    const id = `d${x}`
    const p = pos.get(id)
    if (p) segs.push({ key: `beam:${id}`, node: id, kind: 'beam', a: { x: p.x, y: p.y, z: 0 }, b: { x: p.x, y: p.y, z: WIDTH_M } })
  }
  for (const t of new Set(design.ties)) {
    const p = pos.get(t)
    if (!p || isDeckId(t)) continue
    segs.push({ key: `tie:${t}`, node: t, kind: 'tie', a: { x: p.x, y: p.y, z: 0 }, b: { x: p.x, y: p.y, z: WIDTH_M } })
  }
  const deck: V3[][] = []
  for (let i = 0; i < DECK_XS.length - 1; i++) {
    const a = pos.get(`d${DECK_XS[i]}`), b = pos.get(`d${DECK_XS[i + 1]}`)
    if (!a || !b) continue
    deck.push([{ x: a.x, y: a.y, z: 0 }, { x: b.x, y: b.y, z: 0 }, { x: b.x, y: b.y, z: WIDTH_M }, { x: a.x, y: a.y, z: WIDTH_M }])
  }
  const joints: Bridge3['joints'] = []
  for (const [id, p] of pos) {
    if (!used.has(id) && !isDeckId(id)) continue
    for (const face of FACES) joints.push({ id, face, p: { x: p.x, y: p.y, z: FACE_Z[face] } })
  }
  return { segs, deck, joints }
}

export type BridgeCheck = { ok: boolean; expected: number; members: number; problems: string[] }
/** 입체가 설계를 정확히 반영하는지 검사: 유효한 부재마다 두 옆면, 끝점 좌표 일치, 고정 가로보 7개, 가로 연결 일치. */
export function verifyBridge(design: Design, bridge: Bridge3): BridgeCheck {
  const problems: string[] = []
  const pos = new Map<string, { x: number; y: number }>()
  for (const n of design.nodes) if (!pos.has(n.id)) pos.set(n.id, n)
  const valid = new Map<string, [{ x: number; y: number }, { x: number; y: number }]>()
  for (const e of design.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    if (a && b && (a.x !== b.x || a.y !== b.y)) valid.set(keyOfEdge(e), [a, b])
  }
  const members = bridge.segs.filter((s) => s.kind === 'member' || s.kind === 'road')
  const near = (p: V3, q: { x: number; y: number }, z: number) => Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9 && Math.abs(p.z - z) < 1e-9
  for (const [k, [a, b]] of valid) {
    for (const face of FACES) {
      const s = members.find((m) => m.edge === k && m.face === face)
      const z = FACE_Z[face]
      if (!s) problems.push(`${k} ${face ? '앞' : '뒤'} 옆면 부재가 없어요`)
      else if (!((near(s.a, a, z) && near(s.b, b, z)) || (near(s.a, b, z) && near(s.b, a, z)))) problems.push(`${k} 위치가 설계와 달라요`)
    }
  }
  for (const m of members) if (!m.edge || !valid.has(m.edge)) problems.push(`설계에 없는 부재 ${m.key}`)
  const beams = bridge.segs.filter((s) => s.kind === 'beam')
  if (beams.length !== DECK_XS.length) problems.push(`고정 가로보 ${beams.length}/${DECK_XS.length}개`)
  const want = new Set([...new Set(design.ties)].filter((t) => pos.has(t) && !isDeckId(t)))
  const ties = bridge.segs.filter((s) => s.kind === 'tie')
  for (const t of ties) if (!t.node || !want.has(t.node)) problems.push(`설계에 없는 가로 연결 ${t.node ?? ''}`)
  if (ties.length !== want.size) problems.push(`가로 연결 ${ties.length}/${want.size}개`)
  return { ok: problems.length === 0, expected: valid.size * 2, members: members.length, problems }
}

/** 차량 바퀴가 따라갈 도로 높이(변형 포함). 다리 밖은 진입로 높이 0. */
export function roadY(bridge: Bridge3, x: number): number {
  if (!bridge.deck.length || x <= bridge.deck[0][0].x || x >= bridge.deck[bridge.deck.length - 1][1].x) return 0
  for (const q of bridge.deck) {
    const a = q[0], b = q[1]
    if (x >= a.x && x <= b.x) return b.x === a.x ? a.y : a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y)
  }
  return 0
}

// ───────── 카메라 ─────────
export type Camera = { yaw: number; pitch: number; zoom: number }
export type ViewName = 'top' | 'front' | 'iso' | 'other'
export const VIEWS: Record<ViewName, { yaw: number; pitch: number; label: string }> = {
  top: { yaw: 0, pitch: 89, label: '상단' },
  front: { yaw: 0, pitch: 0, label: '정면' },
  iso: { yaw: -35, pitch: 25, label: '입체' },
  other: { yaw: 145, pitch: 20, label: '다른 각도' },
}
export const HOME: Camera = { yaw: VIEWS.iso.yaw, pitch: VIEWS.iso.pitch, zoom: 1 }
export const STAGE = { w: 960, h: 540 }
const TARGET: V3 = { x: LAST_X / 2, y: 1.2, z: LANE_Z }
const DIST = 26
const FOCAL = 1250
const NEAR = 2

const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const clampCam = (c: Camera): Camera => ({ yaw: wrap(c.yaw), pitch: clamp(c.pitch, -10, 89), zoom: clamp(c.zoom, 0.6, 2.6) })

export type Proj = { x: number; y: number; depth: number; scale: number }
/** 원근 투영. depth는 카메라에서의 거리(클수록 멀다), scale은 1m가 몇 px인지. */
export function project(p: V3, cam: Camera): Proj {
  const yaw = (cam.yaw * Math.PI) / 180, pitch = (cam.pitch * Math.PI) / 180
  const x0 = p.x - TARGET.x, y0 = p.y - TARGET.y, z0 = p.z - TARGET.z
  const x1 = x0 * Math.cos(yaw) - z0 * Math.sin(yaw)
  const z1 = x0 * Math.sin(yaw) + z0 * Math.cos(yaw)
  const y2 = y0 * Math.cos(pitch) - z1 * Math.sin(pitch)
  const z2 = y0 * Math.sin(pitch) + z1 * Math.cos(pitch)
  const depth = Math.max(NEAR, DIST - z2)
  const scale = (FOCAL * cam.zoom) / depth
  return { x: STAGE.w / 2 + x1 * scale, y: STAGE.h * 0.54 - y2 * scale, depth, scale }
}

// ───────── 장면 ─────────
export type Prim =
  | { t: 'poly'; id: string; pts: P2[]; depth: number; fill: string; stroke: string; sw: number }
  | { t: 'line'; id: string; a: P2; b: P2; depth: number; stroke: string; sw: number; dash?: string; edge?: string; face?: Face; kind: Seg3['kind'] | 'spoke' | 'envelope' }
  | { t: 'circle'; id: string; c: P2; r: number; depth: number; fill: string; stroke: string; sw: number }

export const VEHICLE_BOX: Record<Vehicle, { len: number; wid: number; hgt: number; body: string; roof: string }> = {
  bus: { len: 2.6, wid: 1.1, hgt: 1.15, body: '#e9a83a', roof: '#f6d48c' },
  ambulance: { len: 2.1, wid: 1.0, hgt: 1.05, body: '#fbf6ec', roof: '#ce6251' },
  truck: { len: 2.8, wid: 1.15, hgt: 1.25, body: '#3d6f99', roof: '#8fb4cf' },
}
export const WHEEL_R = 0.28
const AXLE = 0.62

export type SceneInput = {
  design: Design
  cam: Camera
  disp?: Disp | null
  factor?: number
  memberColor: string
  roadColor: string
  vehicle?: { type: Vehicle; x: number } | null
  /** 주행 뒤 보여 줄 최대 처짐 분포(DECK_XS 순서, 아래 양수, 이미 과장 배율 곱함). 실시간 변형과 다르게 점선으로 그린다. */
  envelope?: number[] | null
  /** 강조할 부재 키(예: 흔들리는 점에 닿은 부재). */
  hot?: Set<string>
}

const hex = (c: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(c)
  const n = m ? parseInt(m[1], 16) : 0x888888
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
/** 두 색을 섞는다(t=0 → a, t=1 → b). 먼 부재를 하늘색 쪽으로 옅게 해 깊이를 보인다. */
export function mix(a: string, b: string, t: number): string {
  const p = hex(a), q = hex(b)
  const k = clamp(t, 0, 1)
  return `#${p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')}`
}
const FOG = '#e6eef0'

const avg = (ps: Proj[]) => ps.reduce((s, p) => s + p.depth, 0) / ps.length
/** 화면 위 다각형의 부호 있는 넓이(화면 y는 아래로). 양수면 카메라를 향한다(바깥에서 반시계 정점 순서 기준). */
const signedArea = (pts: P2[]) => {
  let s = 0
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y }
  return -s / 2
}

/**
 * 상자(차량·강둑)를 면 단위로 만든다. 뒷면은 버린다.
 * 정점 i: k=i%4에서 k=1,2면 x 큰 쪽, k≥2면 z 큰 쪽(앞), i≥4면 위. 각 면은 바깥에서 봤을 때 반시계(오른손 법선이 바깥).
 */
export const BOX_FACES: [string, number[]][] = [
  ['top', [4, 7, 6, 5]], ['bottom', [0, 1, 2, 3]], ['front', [3, 2, 6, 7]], ['back', [0, 4, 5, 1]],
  ['left', [0, 3, 7, 4]], ['right', [1, 5, 6, 2]],
]
function boxFaces(id: string, c: (i: number) => V3, cam: Camera, fill: (face: string) => string, bias = 0): Prim[] {
  const faces = BOX_FACES
  const P = Array.from({ length: 8 }, (_, i) => project(c(i), cam))
  const out: Prim[] = []
  for (const [name, idx] of faces) {
    const pts = idx.map((i) => ({ x: P[i].x, y: P[i].y }))
    if (signedArea(pts) <= 1e-6) continue
    out.push({ t: 'poly', id: `${id}:${name}`, pts, depth: avg(idx.map((i) => P[i])) + bias, fill: fill(name), stroke: 'rgba(32,60,80,.35)', sw: 1 })
  }
  return out
}

/** 축 정렬 상자: x0..x1, y0..y1, z0..z1. */
const aabb = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => (i: number): V3 => {
  const top = i >= 4
  const k = i % 4
  return { x: k === 1 || k === 2 ? x1 : x0, y: top ? y1 : y0, z: k >= 2 ? z1 : z0 }
}

function environment(cam: Camera, roadColor: string): Prim[] {
  const out: Prim[] = []
  const W = WIDTH_M
  const bank = (name: string) => (name === 'top' ? '#f7f1e3' : name === 'front' || name === 'back' ? '#c9b08a' : '#b89a72')
  out.push(...boxFaces('bank-l', aabb(-9, 0, -2.2, 0, -7, 9), cam, bank, 40))
  out.push(...boxFaces('bank-r', aabb(LAST_X, LAST_X + 9, -2.2, 0, -7, 9), cam, bank, 40))
  const water = [{ x: 0, y: -1.7, z: -7 }, { x: LAST_X, y: -1.7, z: -7 }, { x: LAST_X, y: -1.7, z: 9 }, { x: 0, y: -1.7, z: 9 }].map((p) => project(p, cam))
  out.push({ t: 'poly', id: 'river', pts: water.map((p) => ({ x: p.x, y: p.y })), depth: 1e6, fill: '#68b7cd', stroke: '#5aa5ba', sw: 1 })
  const roads: { id: string; x0: number; x1: number }[] = [{ id: 'road-l', x0: -9, x1: 0 }, { id: 'road-r', x0: LAST_X, x1: LAST_X + 9 }]
  for (const { id, x0, x1 } of roads) {
    const q = [{ x: x0, y: 0.01, z: 0 }, { x: x1, y: 0.01, z: 0 }, { x: x1, y: 0.01, z: W }, { x: x0, y: 0.01, z: W }].map((p) => project(p, cam))
    out.push({ t: 'poly', id, pts: q.map((p) => ({ x: p.x, y: p.y })), depth: avg(q) + 20, fill: roadColor, stroke: 'rgba(32,60,80,.3)', sw: 1 })
  }
  return out
}

/** 눈 덮인 나무(화면을 향하는 삼각형). 마을 분위기용 장식이며 계산과 무관. */
function trees(cam: Camera): Prim[] {
  const spots: V3[] = [{ x: -4, y: 0, z: -3 }, { x: -6.5, y: 0, z: 4.5 }, { x: LAST_X + 3.5, y: 0, z: -2.5 }, { x: LAST_X + 6, y: 0, z: 5 }, { x: -2.2, y: 0, z: 6.5 }]
  const out: Prim[] = []
  spots.forEach((s, i) => {
    const base = project(s, cam)
    const top = project({ ...s, y: s.y + 2.6 }, cam)
    const half = 0.9 * base.scale
    const h = Math.max(4, Math.hypot(top.x - base.x, top.y - base.y))
    const by = base.y, bx = base.x
    out.push({ t: 'poly', id: `tree${i}`, pts: [{ x: bx, y: by - h }, { x: bx + half, y: by }, { x: bx - half, y: by }], depth: base.depth, fill: '#2f7a66', stroke: '#22675b', sw: 1 })
    out.push({ t: 'poly', id: `tree${i}-snow`, pts: [{ x: bx, y: by - h }, { x: bx + half * 0.38, y: by - h * 0.62 }, { x: bx - half * 0.38, y: by - h * 0.62 }], depth: base.depth - 0.01, fill: '#fffdf6', stroke: 'none', sw: 0 })
  })
  return out
}

export type VehiclePose = { wheels: { id: string; c: V3 }[]; corner: (i: number) => V3; tilt: number }
/** 바퀴 두 축이 (변형된) 도로 위에 정확히 닿고, 차체는 두 접점을 잇는 기울기를 따른다. */
export function vehiclePose(bridge: Bridge3, v: { type: Vehicle; x: number }): VehiclePose {
  const box = VEHICLE_BOX[v.type]
  const half = box.len / 2
  const wr = v.x - half * AXLE, wf = v.x + half * AXLE
  const yr = roadY(bridge, wr), yf = roadY(bridge, wf)
  const slope = (yf - yr) / (wf - wr)
  const yAt = (x: number) => yr + (x - wr) * slope
  const z0 = LANE_Z - box.wid / 2, z1 = LANE_Z + box.wid / 2
  const corner = (i: number): V3 => {
    const k = i % 4
    const x = k === 1 || k === 2 ? v.x + half : v.x - half
    const base = yAt(x) + WHEEL_R * 1.2
    return { x, y: i >= 4 ? base + box.hgt : base, z: k >= 2 ? z1 : z0 }
  }
  const wheels: VehiclePose['wheels'] = []
  for (const [i, wx] of [wr, wf].entries()) {
    for (const z of [z0 - 0.02, z1 + 0.02]) wheels.push({ id: `wheel${i}${z < LANE_Z ? 'b' : 'f'}`, c: { x: wx, y: yAt(wx) + WHEEL_R, z } })
  }
  return { wheels, corner, tilt: Math.atan(slope) }
}

function vehiclePrims(bridge: Bridge3, v: { type: Vehicle; x: number }, cam: Camera): Prim[] {
  const box = VEHICLE_BOX[v.type]
  const pose = vehiclePose(bridge, v)
  const out = boxFaces(`veh-${v.type}`, pose.corner, cam, (f) => (f === 'top' ? box.roof : f === 'front' || f === 'back' ? box.body : mix(box.body, '#203c50', 0.18)))
  const spin = v.x / WHEEL_R
  for (const w of pose.wheels) {
    const c = project(w.c, cam)
    const r = WHEEL_R * c.scale
    out.push({ t: 'circle', id: w.id, c: { x: c.x, y: c.y }, r, depth: c.depth - 0.02, fill: '#203c50', stroke: '#11222e', sw: 1 })
    for (const k of [0, 1]) {
      const ang = spin + (k * Math.PI) / 2
      out.push({ t: 'line', id: `${w.id}s${k}`, kind: 'spoke', a: { x: c.x - Math.cos(ang) * r * 0.8, y: c.y - Math.sin(ang) * r * 0.8 }, b: { x: c.x + Math.cos(ang) * r * 0.8, y: c.y + Math.sin(ang) * r * 0.8 }, depth: c.depth - 0.03, stroke: '#c9d3da', sw: Math.max(1, r * 0.18) })
    }
  }
  return out
}

export type Scene = { prims: Prim[]; bridge: Bridge3 }
export function buildScene(s: SceneInput): Scene {
  const bridge = buildBridge(s.design, s.disp, s.factor ?? 0)
  const cam = clampCam(s.cam)
  const env = environment(cam, s.roadColor).concat(trees(cam))
  const parts: Prim[] = []
  bridge.deck.forEach((q, i) => {
    const P = q.map((p) => project(p, cam))
    parts.push({ t: 'poly', id: `deck${i}`, pts: P.map((p) => ({ x: p.x, y: p.y })), depth: avg(P) + 0.6, fill: s.roadColor, stroke: 'rgba(32,60,80,.35)', sw: 1 })
  })
  const span = { near: Infinity, far: -Infinity }
  const projected = bridge.segs.map((g) => ({ g, a: project(g.a, cam), b: project(g.b, cam) }))
  for (const { a, b } of projected) { span.near = Math.min(span.near, a.depth, b.depth); span.far = Math.max(span.far, a.depth, b.depth) }
  const fogOf = (d: number) => (span.far > span.near ? ((d - span.near) / (span.far - span.near)) * 0.45 : 0)
  for (const { g, a, b } of projected) {
    const depth = (a.depth + b.depth) / 2
    const thick = g.kind === 'beam' ? 0.1 : g.kind === 'tie' ? 0.09 : g.kind === 'road' ? 0.16 : 0.13
    const base = g.kind === 'tie' ? '#d9952b' : g.kind === 'beam' ? '#6b5a48' : g.kind === 'road' ? mix(s.roadColor, '#203c50', 0.25) : s.memberColor
    const hot = !!g.edge && !!s.hot?.has(g.edge)
    parts.push({
      t: 'line', id: g.key, kind: g.kind, edge: g.edge, face: g.face,
      a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y },
      depth: depth + (g.kind === 'beam' ? 0.55 : 0),
      stroke: hot ? '#ce6251' : mix(base, FOG, fogOf(depth)),
      sw: Math.max(1.2, thick * ((a.scale + b.scale) / 2)),
    })
  }
  for (const j of bridge.joints) {
    const p = project(j.p, cam)
    parts.push({ t: 'circle', id: `j:${j.id}@${j.face}`, c: { x: p.x, y: p.y }, r: Math.max(1.6, 0.1 * p.scale), depth: p.depth - 0.05, fill: '#fffdf6', stroke: mix('#203c50', FOG, fogOf(p.depth)), sw: 1 })
  }
  if (s.vehicle) parts.push(...vehiclePrims(bridge, s.vehicle, cam))
  env.sort((p, q) => q.depth - p.depth)
  parts.sort((p, q) => q.depth - p.depth)
  const overlay: Prim[] = []
  if (s.envelope && s.envelope.length === DECK_XS.length) {
    const pts = DECK_XS.map((x, i) => project({ x, y: -(s.envelope?.[i] ?? 0), z: WIDTH_M + 0.02 }, cam))
    for (let i = 0; i < pts.length - 1; i++) {
      overlay.push({ t: 'line', id: `env${i}`, kind: 'envelope', a: { x: pts[i].x, y: pts[i].y }, b: { x: pts[i + 1].x, y: pts[i + 1].y }, depth: 0, stroke: '#ce6251', sw: 2.5, dash: '7 5' })
    }
  }
  return { prims: [...env, ...parts, ...overlay], bridge }
}
