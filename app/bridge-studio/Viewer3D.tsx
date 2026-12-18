'use client'

import { Component, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { Design, Run, Vehicle } from '../shared/contract'
import { DECK_XS, MATERIAL_LIMIT_M } from '../shared/config'
import { DesignSvg } from './DesignSvg'
import { deformFactor, staleAgainst, VEHICLE_NAME } from './flow'
import { buildBridge, buildScene, clampCam, HOME, STAGE, verifyBridge, VIEWS, type Camera, type ViewName } from './geometry3d'
import { isDeckId, isNormal, keyOfEdge } from './model'
import { dispAt, solve, stepsFor } from './solver'
import s from './studio.module.css'
import { fmtM, Notice, useReducedMotion } from './ui'

const LAST_X = DECK_XS[DECK_XS.length - 1]
/** 차량 중심 x: 왼쪽 진입로에서 출발해 오른쪽 진입로까지. 계산할 수 없는 구조면 다리 입구 앞에서 멈춘다. */
export const DRIVE = { start: -4, end: LAST_X + 4, stop: -1.2, ms: 7000 }
type DrivePhase = 'idle' | 'run' | 'paused' | 'done' | 'stopped'
const TURN = new Map<string, [number, number]>([['ArrowLeft', [-10, 0]], ['ArrowRight', [10, 0]], ['ArrowUp', [0, 8]], ['ArrowDown', [0, -8]]])
const VIEW_ORDER: ViewName[] = ['top', 'front', 'iso', 'other']
const r1 = (v: number) => Math.round(v * 10) / 10

/** 계산할 수 없는 구조에서 흔들릴 수 있는 점(독립 해석기의 참고값). 정상·한도 초과 결과는 빈 목록. */
export function movingOf(run: Run | null | undefined): string[] {
  if (!run || run.outcome !== 'unstable') return []
  return solve(run.design, run.vehicle).moving.map((m) => m.id)
}

export type ViewerProps = {
  design: Design
  memberColor: string
  roadColor: string
  /** 보여 줄 실험 결과. 설계가 그 뒤 바뀌었으면(색 제외) 결과를 그리지 않는다. */
  run?: Run | null
  /** 주행 전 진입로에 세워 둘 차량. */
  vehicle?: Vehicle | null
  /** 값이 바뀔 때마다 주행을 처음부터 보여 준다(계산은 다시 하지 않는다). */
  driveKey?: number
  onDriveEnd?: (how: 'crossed' | 'stopped') => void
  /** CONNECT: 절점을 눌러 가로 연결을 켜고 끈다. */
  onJoint?: (id: string) => void
  /** 뷰어가 실패했을 때 '설계로 돌아가기'. */
  onBack?: () => void
  onError?: (message: string) => void
  /** 검사용: 뷰어 실패를 흉내 낸다. */
  fail?: boolean
  barExtra?: ReactNode
  label: string
}

function ViewerInner({ design, memberColor, roadColor, run = null, vehicle = null, driveKey = 0, onDriveEnd, onJoint, barExtra, label }: ViewerProps) {
  const reduced = useReducedMotion()
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [cam, setCam] = useState<Camera>(HOME)
  const [drive, setDrive] = useState<{ phase: DrivePhase; x: number }>({ phase: 'idle', x: DRIVE.start })

  const stale = useMemo(() => staleAgainst(design, run), [design, run])
  const usable = run && !stale ? run : null
  const normal = isNormal(usable)
  const steps = useMemo(() => (usable && isNormal(usable) ? stepsFor(usable) : null), [usable])
  const { factor, clipped } = deformFactor(usable && normal ? usable.peak : null)
  const hot = useMemo(() => {
    const moving = new Set(movingOf(usable))
    return new Set(design.edges.filter((e) => moving.has(e.a) || moving.has(e.b)).map(keyOfEdge))
  }, [design, usable])
  const check = useMemo(() => verifyBridge(design, buildBridge(design)), [design])

  // ───────── 주행 ─────────
  const raf = useRef<number | null>(null)
  const clock = useRef({ t0: 0, x0: DRIVE.start, target: DRIVE.end })
  const live = useRef({ blocked: true, location: LAST_X / 2, reduced: false, onEnd: onDriveEnd })
  useEffect(() => {
    live.current = { blocked: !normal, location: usable?.location ?? LAST_X / 2, reduced, onEnd: onDriveEnd }
  }, [normal, usable, reduced, onDriveEnd])

  const stopLoop = useCallback(() => {
    if (raf.current !== null) cancelAnimationFrame(raf.current)
    raf.current = null
  }, [])
  useEffect(() => stopLoop, [stopLoop])

  const finish = useCallback((crossed: boolean, x: number) => {
    setDrive({ phase: crossed ? 'done' : 'stopped', x })
    live.current.onEnd?.(crossed ? 'crossed' : 'stopped')
  }, [])

  const startLoop = useCallback((fromX: number) => {
    stopLoop()
    const target = live.current.blocked ? DRIVE.stop : DRIVE.end
    if (fromX >= target) { finish(target === DRIVE.end, target); return }
    clock.current = { t0: performance.now(), x0: fromX, target }
    const speed = (DRIVE.end - DRIVE.start) / DRIVE.ms
    const tick = (now: number) => {
      const c = clock.current
      const x = Math.min(c.target, c.x0 + (now - c.t0) * speed)
      if (x >= c.target) {
        raf.current = null
        finish(c.target === DRIVE.end, c.target)
        return
      }
      setDrive({ phase: 'run', x })
      raf.current = requestAnimationFrame(tick)
    }
    setDrive({ phase: 'run', x: fromX })
    raf.current = requestAnimationFrame(tick)
  }, [stopLoop, finish])

  /** 동작 줄이기: 애니메이션 없이 결과 위치를 바로 보여 주고, 차량 위치는 막대로 옮긴다. */
  const showAtOnce = useCallback(() => {
    stopLoop()
    const { blocked, location } = live.current
    finish(!blocked, blocked ? DRIVE.stop : location)
  }, [stopLoop, finish])

  // 설계가 바뀌거나 다른 결과가 오면 지난 주행 장면을 거둔다(같은 커밋의 새 주행 요청보다 먼저 실행되도록 위에 둔다).
  const seenRun = useRef(run?.id ?? null)
  useEffect(() => {
    const id = run?.id ?? null
    if (!stale && id === seenRun.current) return
    seenRun.current = id
    stopLoop()
    setDrive({ phase: 'idle', x: DRIVE.start })
  }, [run, stale, stopLoop])

  const seenKey = useRef(driveKey)
  useEffect(() => {
    if (driveKey === seenKey.current) return
    seenKey.current = driveKey
    if (live.current.reduced) showAtOnce()
    else startLoop(DRIVE.start)
  }, [driveKey, startLoop, showAtOnce])

  useEffect(() => {
    if (reduced && raf.current !== null) showAtOnce()
  }, [reduced, showAtOnce])

  const pause = () => { stopLoop(); setDrive((d) => ({ ...d, phase: 'paused' })) }
  const resume = () => startLoop(drive.x)
  const replay = () => { if (reduced) showAtOnce(); else startLoop(DRIVE.start) }

  // ───────── 시점 ─────────
  const ptrs = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<
    | { k: 'drag'; id: number; x0: number; y0: number; lx: number; ly: number; moved: boolean }
    | { k: 'pinch'; d0: number; z0: number }
    | null
  >(null)

  /** 누른 곳에서 가장 가까운 절점(화면 24px 안). 절점끼리 가까워도 겹친 원 대신 가장 가까운 점을 고른다. */
  const jointNear = (clientX: number, clientY: number): string | null => {
    const svg = svgRef.current
    const m = svg?.getScreenCTM()
    if (!svg || !m) return null
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse())
    const reach = 24 / Math.max(1e-6, m.a)
    let best: { id: string; d: number } | null = null
    for (const el of svg.querySelectorAll('[data-joint]')) {
      const id = el.getAttribute('data-joint')
      const d = Math.hypot(Number(el.getAttribute('cx')) - p.x, Number(el.getAttribute('cy')) - p.y)
      if (id && d <= reach && (!best || d < best.d)) best = { id, d }
    }
    return best ? best.id : null
  }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setCam((c) => clampCam({ ...c, zoom: c.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12) }))
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [])

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const svg = svgRef.current
    if (!svg) return
    svg.focus({ preventScroll: true })
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (e.nativeEvent.isTrusted) svg.setPointerCapture(e.pointerId)
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()]
      gesture.current = { k: 'pinch', d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), z0: cam.zoom }
      return
    }
    if (ptrs.current.size > 2) return
    gesture.current = { k: 'drag', id: e.pointerId, x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }
  }
  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (ptrs.current.has(e.pointerId)) ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    if (g?.k === 'pinch' && ptrs.current.size >= 2) {
      const [a, b] = [...ptrs.current.values()]
      const z = g.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / g.d0)
      setCam((c) => clampCam({ ...c, zoom: z }))
      return
    }
    if (g?.k !== 'drag' || g.id !== e.pointerId) return
    if (!g.moved && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 6) g.moved = true
    if (g.moved) {
      const dx = e.clientX - g.lx, dy = e.clientY - g.ly
      setCam((c) => clampCam({ ...c, yaw: c.yaw + dx * 0.4, pitch: c.pitch + dy * 0.3 }))
    }
    g.lx = e.clientX
    g.ly = e.clientY
  }
  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    ptrs.current.delete(e.pointerId)
    const g = gesture.current
    if (g?.k === 'pinch') { if (ptrs.current.size < 2) gesture.current = null; return }
    if (g?.k !== 'drag' || g.id !== e.pointerId) return
    gesture.current = null
    if (g.moved || !onJoint) return
    const id = jointNear(e.clientX, e.clientY)
    if (id) onJoint(id)
  }
  const onPointerCancel = (e: ReactPointerEvent<SVGSVGElement>) => {
    ptrs.current.delete(e.pointerId)
    gesture.current = null
  }
  const onKeyDown = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    const t = TURN.get(e.key)
    if (t) { e.preventDefault(); setCam((c) => clampCam({ ...c, yaw: c.yaw + t[0], pitch: c.pitch + t[1] })); return }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); setCam((c) => clampCam({ ...c, zoom: c.zoom * 1.15 })); return }
    if (e.key === '-') { e.preventDefault(); setCam((c) => clampCam({ ...c, zoom: c.zoom / 1.15 })); return }
    if (e.key === '0' || e.key === 'Home') { e.preventDefault(); setCam(HOME) }
  }
  const setView = (v: ViewName) => setCam({ yaw: VIEWS[v].yaw, pitch: VIEWS[v].pitch, zoom: 1 })
  const activeView = VIEW_ORDER.find((v) => Math.abs(cam.yaw - VIEWS[v].yaw) < 0.5 && Math.abs(cam.pitch - VIEWS[v].pitch) < 0.5) ?? null

  // ───────── 장면 ─────────
  const moving = drive.phase === 'run' || drive.phase === 'paused' || (drive.phase === 'done' && reduced)
  const disp = moving && steps ? dispAt(steps, drive.x) : null
  const shown: Vehicle | null = (drive.phase !== 'idle' && run ? run.vehicle : null) ?? vehicle
  const envelope = drive.phase === 'done' && usable && normal ? usable.profile.map((v) => v * factor) : null
  const scene = buildScene({
    design, cam, disp, factor, memberColor, roadColor,
    vehicle: shown ? { type: shown, x: drive.x } : null,
    envelope, hot,
  })
  const ties = new Set(design.ties)

  const tags: { text: string; tone?: 'bad' | 'warn' }[] = []
  if (shown) tags.push({ text: VEHICLE_NAME[shown] })
  if (stale && run) tags.push({ text: '설계가 바뀌었어요 · 다시 실험하면 결과가 보여요', tone: 'warn' })
  else if (drive.phase === 'stopped') {
    if (!usable) tags.push({ text: '계산 결과가 없어 출발하지 않았어요', tone: 'warn' })
    else if (usable.outcome === 'limit') tags.push({ text: `재료 한도 초과 ${fmtM(usable.material - MATERIAL_LIMIT_M)} · 주행을 멈췄어요`, tone: 'bad' })
    else tags.push({ text: '모형 한계 초과 · 이 구조는 계산할 수 없어 주행을 멈췄어요', tone: 'bad' })
  } else if (drive.phase === 'run' || drive.phase === 'paused') {
    tags.push({ text: steps ? '하중 위치별 변형 · 과장해서 보여 줘요' : '이 결과는 주행 중 변형을 재생하지 않아요 · 주행 뒤 최대 처짐을 보여 줘요' })
  } else if (envelope) tags.push({ text: '빨간 점선: 최대 처짐 분포(포락선) · 실시간 변위가 아니에요' })
  if (clipped && drive.phase !== 'idle' && !stale) tags.push({ text: '▼ 처짐이 그래프 범위를 넘어 같은 비율로 줄여 보여 줘요', tone: 'warn' })
  if (hot.size) tags.push({ text: '빨간 부재: 흔들릴 수 있는 곳(참고)', tone: 'bad' })
  if (!check.ok) tags.push({ text: `입체 반영 확인 필요 · ${check.problems[0] ?? ''}`, tone: 'bad' })

  return (
    <>
      <div className={s.stageBar} role="toolbar" aria-label="입체 시점">
        <div className={s.seg} role="group" aria-label="시점">
          {VIEW_ORDER.map((v) => (
            <button key={v} type="button" className={s.tool} aria-pressed={activeView === v} onClick={() => setView(v)}>{VIEWS[v].label}</button>
          ))}
          <button type="button" className={s.tool} onClick={() => setCam(HOME)} title="처음 시점(0)">시점 초기화</button>
        </div>
        {barExtra ? <><span className={s.grow} />{barExtra}</> : null}
      </div>
      <div className={s.stageBody}>
        <div className={s.viewer} data-members={check.members} data-expected={check.expected} data-ok={check.ok ? 'true' : 'false'}
          data-phase={drive.phase} data-x={r1(drive.x)} data-deformed={disp ? '1' : '0'} data-envelope={envelope ? '1' : '0'}>
          <div className={s.viewPane}>
            <svg ref={svgRef} className={s.viewSvg} viewBox={`0 0 ${STAGE.w} ${STAGE.h}`} preserveAspectRatio="xMidYMid meet"
              role="application" tabIndex={0}
              aria-label={`${label}. 끌어서 돌리고 휠이나 두 손가락으로 확대해요. 화살표로 돌리기, +와 -로 확대·축소, 0으로 시점 초기화${onJoint ? '. 점선 원(절점)을 눌러 가로 연결을 켜고 꺼요' : ''}`}
              onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onKeyDown={onKeyDown}>
              {scene.prims.map((p) => {
                if (p.t === 'poly') {
                  return <polygon key={p.id} data-id={p.id} points={p.pts.map((q) => `${r1(q.x)},${r1(q.y)}`).join(' ')} fill={p.fill} stroke={p.stroke} strokeWidth={p.sw} strokeLinejoin="round" />
                }
                if (p.t === 'line') {
                  return (
                    <line key={p.id} data-edge={p.edge} data-face={p.face} data-kind={p.kind}
                      x1={r1(p.a.x)} y1={r1(p.a.y)} x2={r1(p.b.x)} y2={r1(p.b.y)}
                      stroke={p.stroke} strokeWidth={r1(p.sw)} strokeLinecap="round" strokeDasharray={p.dash} />
                  )
                }
                return <circle key={p.id} data-id={p.id} cx={r1(p.c.x)} cy={r1(p.c.y)} r={r1(p.r)} fill={p.fill} stroke={p.stroke} strokeWidth={p.sw} />
              })}
              {onJoint ? scene.prims.map((p) => {
                if (p.t !== 'circle' || !p.id.startsWith('j:')) return null
                const id = p.id.slice(2, p.id.lastIndexOf('@'))
                if (isDeckId(id)) return null
                const tied = ties.has(id)
                return (
                  <circle key={`hit-${p.id}`} data-joint={id} data-tied={tied ? '1' : '0'} cx={r1(p.c.x)} cy={r1(p.c.y)} r={11}
                    fill={tied ? 'rgba(217,149,43,.35)' : 'rgba(255,253,246,.35)'} stroke={tied ? '#d9952b' : '#22675b'}
                    strokeWidth={2} strokeDasharray={tied ? undefined : '4 3'} style={{ cursor: 'pointer' }}>
                    <title>{`${id} ${tied ? '가로 연결 풀기' : '가로 연결하기'}`}</title>
                  </circle>
                )
              }) : null}
            </svg>
            <div className={s.viewTop} aria-live="polite">
              {tags.map((t) => <span key={t.text} className={s.viewTag} data-tone={t.tone}>{t.text}</span>)}
            </div>
            <div className={s.zoomBox}>
              <button type="button" onClick={() => setCam((c) => clampCam({ ...c, zoom: c.zoom * 1.2 }))} aria-label="확대">＋</button>
              <button type="button" onClick={() => setCam((c) => clampCam({ ...c, zoom: c.zoom / 1.2 }))} aria-label="축소">－</button>
            </div>
          </div>
          <div className={s.viewBar}>
            {drive.phase === 'idle' && usable ? <button type="button" onClick={replay}><span aria-hidden="true">▶ </span>주행 보기</button> : null}
            {drive.phase === 'run' ? <button type="button" onClick={pause}><span aria-hidden="true">⏸ </span>멈춤</button> : null}
            {drive.phase === 'paused' ? <button type="button" className="primary" onClick={resume}><span aria-hidden="true">▶ </span>계속</button> : null}
            {drive.phase === 'done' || drive.phase === 'stopped' || drive.phase === 'paused' ? (
              <button type="button" onClick={replay}><span aria-hidden="true">↻ </span>주행 다시 보기</button>
            ) : null}
            {reduced && drive.phase === 'done' && steps ? (
              <label className={s.row} style={{ flex: '1 1 220px' }}>
                <span>차량 위치</span>
                <input type="range" min={0} max={LAST_X} step={0.5} value={drive.x}
                  onChange={(e) => setDrive({ phase: 'done', x: Number(e.target.value) })} aria-valuetext={`x=${drive.x}m`} />
              </label>
            ) : null}
            <p className={s.limitNote}>
              2D 옆면 계산을 양쪽 옆면에 똑같이 보여 주는 교육용 모형이에요. 옆면 사이(가로 방향) 효과는 계산하지 않고, 실제 안전 인증이나 홍수 시험이 아니에요.
            </p>
          </div>
        </div>
      </div>
    </>
  )
}

type BoundaryProps = { children: ReactNode; fallback: (retry: () => void) => ReactNode; onError?: (message: string) => void }
class ViewerBoundary extends Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }
  componentDidCatch(error: Error) {
    this.props.onError?.(error.message)
  }
  retry = () => { this.setState({ failed: false }) }
  render() {
    return this.state.failed ? this.props.fallback(this.retry) : this.props.children
  }
}

function Crash({ fail }: { fail?: boolean }): null {
  if (fail) throw new Error('입체 보기 시험용 오류')
  return null
}

/** 입체 보기. 실패하면 옆면 도면·설계로 돌아가기·다시 시도를 보여 준다. */
export function Viewer3D(props: ViewerProps) {
  const { design, memberColor, roadColor, onBack, onError, fail, barExtra } = props
  return (
    <ViewerBoundary onError={onError} fallback={(retry) => (
      <>
        <div className={s.stageBar}>{barExtra ? <><span className={s.grow} />{barExtra}</> : <span className={s.hint}>입체 보기</span>}</div>
        <div className={s.stageBody}>
          <div className={s.fallback} data-fallback="1">
            <Notice tone="warn">입체 보기를 열지 못했어요. 옆면 도면으로 확인하고 다시 시도해 주세요. 설계와 기록은 그대로예요.</Notice>
            <DesignSvg design={design} memberColor={memberColor} roadColor={roadColor} title="옆면 도면(입체 보기 대신)" className={s.thumb} />
            <div className={s.row}>
              <button type="button" onClick={retry}>다시 시도</button>
              {onBack ? <button type="button" className="primary" onClick={onBack}>설계로 돌아가기</button> : null}
            </div>
          </div>
        </div>
      </>
    )}>
      <Crash fail={fail} />
      <ViewerInner {...props} />
    </ViewerBoundary>
  )
}
