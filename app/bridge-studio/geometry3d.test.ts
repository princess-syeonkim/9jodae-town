import { describe, expect, it } from 'vitest'
import type { Design } from '../shared/contract'
import { DECK_XS, WIDTH_M } from '../shared/config'
import { warren } from '../shared/fixtures'
import {
  BOX_FACES, buildBridge, buildScene, clampCam, FACE_Z, mix, project, roadY, vehiclePose, verifyBridge, VIEWS, WHEEL_R,
  type Camera, type Prim, type ViewName,
} from './geometry3d'
import { addMember, keyOfEdge } from './model'
import { dispAt, solve } from './solver'

const cam = (v: ViewName): Camera => ({ yaw: VIEWS[v].yaw, pitch: VIEWS[v].pitch, zoom: 1 })
const tied = (): Design => ({ ...warren(), ties: ['n5_3', 'n7_3'] })
const lines = (ps: Prim[]) => ps.flatMap((p) => (p.t === 'line' ? [p] : []))
const sceneOf = (d: Design, v: ViewName, extra: Partial<Parameters<typeof buildScene>[0]> = {}) =>
  buildScene({ design: d, cam: cam(v), memberColor: '#8a6a46', roadColor: '#56636e', ...extra })

describe('설계 → 입체 모형', () => {
  it('유효한 부재마다 양쪽 옆면에 하나씩, 고정 가로보 7개, 고른 가로 연결만 만든다', () => {
    const d = tied()
    const b = buildBridge(d)
    const sides = b.segs.filter((s) => s.kind === 'member' || s.kind === 'road')
    expect(sides.length).toBe(d.edges.length * 2)
    for (const s of sides) expect([s.a.z, s.b.z]).toEqual(s.face === 1 ? [WIDTH_M, WIDTH_M] : [0, 0])
    expect(b.segs.filter((s) => s.kind === 'beam').length).toBe(DECK_XS.length)
    expect(b.segs.filter((s) => s.kind === 'tie').map((s) => s.node).sort()).toEqual(['n5_3', 'n7_3'])
    expect(b.deck.length).toBe(DECK_XS.length - 1)
    expect(verifyBridge(d, b)).toMatchObject({ ok: true, expected: d.edges.length * 2, members: d.edges.length * 2 })
  })

  it('학생이 더한 부재가 입체에 그대로 나타난다', () => {
    const r = addMember(warren(), { x: 6, y: 0 }, { x: 6, y: 3 })
    const b = buildBridge(r.design)
    const keys = new Set(b.segs.map((s) => s.edge))
    for (const e of r.design.edges) expect(keys.has(keyOfEdge(e))).toBe(true)
    expect(keys.has('n5_3-n7_3')).toBe(false)
    expect(verifyBridge(r.design, b).ok).toBe(true)
  })

  it('중복 부재·없는 점·길이 0 부재는 만들지 않는다', () => {
    const d = warren()
    d.edges.push({ ...d.edges[8] }, { a: 'n1_3', b: 'ghost' }, { a: 'n3_3', b: 'n3_3' })
    const b = buildBridge(d)
    expect(b.segs.filter((s) => s.kind === 'member' || s.kind === 'road').length).toBe(warren().edges.length * 2)
    expect(verifyBridge(d, b).ok).toBe(true)
  })

  it('검사기는 빠진 부재·옮겨진 끝점·없는 부재·가로보·가로 연결 변조를 잡는다', () => {
    const d = tied()
    const fresh = () => buildBridge(d)
    const missing = fresh()
    missing.segs.splice(missing.segs.findIndex((s) => s.kind === 'member'), 1)
    expect(verifyBridge(d, missing).problems.join()).toContain('옆면 부재가 없어요')
    const moved = fresh()
    const m = moved.segs.find((s) => s.kind === 'member')
    if (!m) throw new Error('부재 없음')
    m.b = { ...m.b, y: m.b.y + 1 }
    expect(verifyBridge(d, moved).problems.join()).toContain('위치가 설계와 달라요')
    const extra = fresh()
    extra.segs.push({ key: 'x@0', edge: 'd0-n9_9', face: 0, kind: 'member', a: { x: 0, y: 0, z: 0 }, b: { x: 3, y: 3, z: 0 } })
    expect(verifyBridge(d, extra).problems.join()).toContain('설계에 없는 부재')
    const beams = fresh()
    beams.segs.splice(beams.segs.findIndex((s) => s.kind === 'beam'), 1)
    expect(verifyBridge(d, beams).problems.join()).toContain('고정 가로보 6/7개')
    const ties = fresh()
    ties.segs = ties.segs.filter((s) => s.kind !== 'tie')
    expect(verifyBridge(d, ties).problems.join()).toContain('가로 연결 0/2개')
  })

  it('변형은 점마다 같은 배율로 반영되고 바퀴는 변형된 도로 위에 닿는다', () => {
    const d = warren()
    const steps = solve(d, 'bus').steps
    const disp = dispAt(steps, 6)
    if (!disp) throw new Error('변형 없음')
    const f = 0.03
    const b = buildBridge(d, disp, f)
    const j = b.joints.find((p) => p.id === 'd6' && p.face === 1)
    expect(j?.p.y).toBeCloseTo(disp.d6.dy * f, 12)
    expect(j?.p.x).toBeCloseTo(6 + disp.d6.dx * f, 12)
    expect(disp.d6.dy).toBeLessThan(0)
    const y4 = disp.d4.dy * f, y6 = disp.d6.dy * f
    const x4 = 4 + disp.d4.dx * f, x6 = 6 + disp.d6.dx * f
    expect(roadY(b, x6)).toBeCloseTo(y6, 12)
    expect(roadY(b, 5)).toBeCloseTo(y4 + ((5 - x4) / (x6 - x4)) * (y6 - y4), 12)
    expect(roadY(b, -3)).toBe(0)
    expect(roadY(b, 15)).toBe(0)
    const pose = vehiclePose(b, { type: 'truck', x: 6 })
    for (const w of pose.wheels) expect(w.c.y - WHEEL_R).toBeCloseTo(roadY(b, w.c.x), 12)
    expect(pose.wheels.length).toBe(4)
  })
})

describe('카메라와 화면', () => {
  it('정면 보기는 학생 도면을 왜곡 없이(같은 가로·세로 배율로) 보여 준다', () => {
    const d = tied()
    const front = cam('front')
    const o = project({ x: 0, y: 0, z: WIDTH_M }, front)
    const u = project({ x: 1, y: 1, z: WIDTH_M }, front)
    const sx = u.x - o.x, sy = o.y - u.y
    expect(sx).toBeGreaterThan(0)
    expect(sy).toBeCloseTo(sx, 9)
    const pos = new Map(d.nodes.map((n) => [n.id, n]))
    const near = lines(sceneOf(d, 'front').prims).filter((p) => p.face === 1 && (p.kind === 'member' || p.kind === 'road'))
    expect(near.length).toBe(d.edges.length)
    for (const p of near) {
      const [ia, ib] = (p.edge ?? '').split('-')
      const a = pos.get(ia), b = pos.get(ib)
      if (!a || !b) throw new Error(`없는 점 ${p.edge}`)
      const want = (q: { x: number; y: number }) => ({ x: o.x + q.x * sx, y: o.y - q.y * sy })
      const ok = (s: { x: number; y: number }, q: { x: number; y: number }) => Math.abs(s.x - want(q).x) < 1e-9 && Math.abs(s.y - want(q).y) < 1e-9
      expect((ok(p.a, a) && ok(p.b, b)) || (ok(p.a, b) && ok(p.b, a))).toBe(true)
    }
  })

  it('정면에서는 앞 옆면(z=2)이 더 가깝고 오른쪽·위가 화면 오른쪽·위다', () => {
    const f = cam('front')
    expect(project({ x: 6, y: 1, z: FACE_Z[1] }, f).depth).toBeLessThan(project({ x: 6, y: 1, z: FACE_Z[0] }, f).depth)
    expect(project({ x: 12, y: 0, z: 1 }, f).x).toBeGreaterThan(project({ x: 0, y: 0, z: 1 }, f).x)
    expect(project({ x: 6, y: 3, z: 1 }, f).y).toBeLessThan(project({ x: 6, y: 0, z: 1 }, f).y)
  })

  it('상단 보기에서는 높이가 거의 사라지고 너비 방향이 보인다', () => {
    const t = cam('top')
    const up = Math.abs(project({ x: 6, y: 3, z: 1 }, t).y - project({ x: 6, y: 0, z: 1 }, t).y)
    const across = Math.abs(project({ x: 6, y: 0, z: 2 }, t).y - project({ x: 6, y: 0, z: 0 }, t).y)
    expect(up).toBeLessThan(across / 10)
  })

  it('먼 것부터 그린다: 입체 보기는 뒤 옆면 먼저, 다른 각도에서는 반대', () => {
    const d = warren()
    const views: [ViewName, number][] = [['iso', 1], ['other', 0]]
    for (const [v, nearFace] of views) {
      const order = lines(sceneOf(d, v).prims)
      for (const e of d.edges) {
        const k = keyOfEdge(e)
        const iNear = order.findIndex((p) => p.edge === k && p.face === nearFace)
        const iFar = order.findIndex((p) => p.edge === k && p.face !== nearFace && p.face !== undefined)
        expect(iNear).toBeGreaterThan(iFar)
      }
    }
  })

  it('장면: 배경 → 다리 → 포락선 순서이고, 강·강둑은 다리보다 먼저 그린다', () => {
    const d = warren()
    const env = [0, 3, 6, 9, 6, 3, 0]
    const ps = sceneOf(d, 'iso', { envelope: env }).prims
    const iRiver = ps.findIndex((p) => p.id === 'river')
    const iFirstMember = ps.findIndex((p) => p.t === 'line' && p.kind === 'member')
    expect(iRiver).toBeGreaterThanOrEqual(0)
    expect(iRiver).toBeLessThan(iFirstMember)
    const tail = ps.slice(-6)
    expect(tail.every((p) => p.t === 'line' && p.kind === 'envelope' && p.dash)).toBe(true)
    expect(sceneOf(d, 'iso', { envelope: [1, 2] }).prims.some((p) => p.id.startsWith('env'))).toBe(false)
  })

  it('차량 상자는 바깥을 향한 면만 보인다', () => {
    const d = warren()
    const facesOf = (v: ViewName) => sceneOf(d, v, { vehicle: { type: 'bus', x: 6 } }).prims
      .filter((p) => p.t === 'poly' && p.id.startsWith('veh-bus:')).map((p) => p.id.split(':')[1]).sort()
    expect(facesOf('front')).toEqual(['front'])
    const iso = facesOf('iso')
    expect(iso).toContain('top')
    expect(iso).toContain('front')
    expect(iso.length).toBeLessThanOrEqual(3)
    for (const [a, b] of [['top', 'bottom'], ['front', 'back'], ['left', 'right']]) expect(iso.includes(a) && iso.includes(b)).toBe(false)
    expect(facesOf('top')).toEqual(['top'])
    expect(BOX_FACES.length).toBe(6)
  })

  it('시점 값은 범위 안으로 정리된다', () => {
    expect(clampCam({ yaw: 190, pitch: 120, zoom: 5 })).toEqual({ yaw: -170, pitch: 89, zoom: 2.6 })
    expect(clampCam({ yaw: -200, pitch: -40, zoom: 0.1 })).toEqual({ yaw: 160, pitch: -10, zoom: 0.6 })
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  })
})
