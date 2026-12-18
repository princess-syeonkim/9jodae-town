'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { Design } from '../shared/contract'
import s from './lessons.module.css'
import {
  GRID_H, GRID_W, addEdge, commit, edgeKey, initHistory, isRoadEdge, isRoadId, loosePoints, material, normalizeDesign,
  parseId, pointId, redo, removeEdge, sameDesign, toggleTie, undo, baseDesign,
} from './model'
import type { History } from './model'

export const CELL = 60
export const PAD = 36
export const VIEW_W = GRID_W * CELL + PAD * 2
export const VIEW_H = GRID_H * CELL + PAD * 2
export const toX = (x: number) => PAD + x * CELL
export const toY = (y: number) => PAD + (GRID_H - y) * CELL

type Tool = 'connect' | 'erase' | 'tie'
const TOOL_TEXT: Record<Tool, string> = { connect: '잇기', erase: '지우기', tie: '양쪽 연결' }
const TOOL_HELP: Record<Tool, string> = {
  connect: '점 하나를 누른 뒤 이을 점을 누르세요. 같은 점을 다시 누르면 취소돼요.',
  erase: '지울 부재를 누르세요. 아래 도로는 잠겨 있어요.',
  tie: '양쪽 트러스를 가로로 연결할 점을 누르세요. 도로 가로보는 자동이에요.',
}

type Props = {
  value: Design
  onChange: (d: Design) => void
  compact?: boolean
  label: string
  showTie?: boolean
  disabled?: boolean
}

export default function GridEditor({ value, onChange, compact, label, showTie = true, disabled }: Props) {
  const [hist, setHist] = useState<History>(() => initHistory(value))
  const [tool, setTool] = useState<Tool>('connect')
  const [from, setFrom] = useState<string | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null)
  const [cursor, setCursor] = useState({ x: 0, y: 1 })
  const [confirmReset, setConfirmReset] = useState(false)
  const svgRef = useRef<SVGSVGElement>(null)
  const d = hist.present

  useEffect(() => {
    if (!sameDesign(value, hist.present)) setHist(initHistory(value))
    // 바깥에서 도면이 바뀐 경우에만 다시 시작한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])

  const set = (n: History) => {
    if (n === hist) return
    setHist(n)
    onChange(n.present)
  }
  const apply = (next: Design) => set(commit(hist, next))
  const step = (fn: (h: History) => History) => set(fn(hist))

  const tapPoint = (id: string) => {
    if (disabled) return
    if (tool === 'tie') return apply(toggleTie(d, id))
    if (tool !== 'connect') return
    if (!from) return setFrom(id)
    if (from === id) return setFrom(null)
    apply(addEdge(d, from, id))
    setFrom(id)
  }
  const tapEdge = (key: string) => {
    if (disabled || tool !== 'erase') return
    apply(removeEdge(d, key))
  }

  const svgPoint = (e: PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    if (!svg) return null
    // getBoundingClientRect 비율 계산은 viewBox가 레터박스될 때 어긋나므로 SVG 자체 변환 행렬을 쓴다.
    const m = svg.getScreenCTM()
    if (!m) return null
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { vx: p.x, vy: p.y }
  }
  const snap = (vx: number, vy: number) => ({
    x: Math.round((vx - PAD) / CELL),
    y: GRID_H - Math.round((vy - PAD) / CELL),
  })

  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const mod = e.ctrlKey || e.metaKey
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      return step(e.shiftKey ? redo : undo)
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      return step(redo)
    }
    const move: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }
    if (move[e.key]) {
      e.preventDefault()
      const [dx, dy] = move[e.key]
      setCursor((c) => ({ x: Math.min(GRID_W, Math.max(0, c.x + dx)), y: Math.min(GRID_H, Math.max(0, c.y + dy)) }))
      return
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (tool === 'erase') {
        const touching = d.edges.filter((ed) => !isRoadEdge(ed) && [ed.a, ed.b].includes(pointId(cursor.x, cursor.y)))
        const last = touching[touching.length - 1]
        if (last) tapEdge(edgeKey(last))
      } else tapPoint(pointId(cursor.x, cursor.y))
      return
    }
    if (e.key === 'Escape') setFrom(null)
  }

  const fromXY = from ? parseId(from) : null
  const mat = material(d)
  const loose = useMemo(() => loosePoints(d), [d])
  const points = useMemo(() => {
    const out: { id: string; x: number; y: number }[] = []
    for (let y = 0; y <= GRID_H; y++) for (let x = 0; x <= GRID_W; x++) out.push({ id: pointId(x, y), x, y })
    return out
  }, [])
  const r = compact ? 9 : 7

  return (
    <div className={s.gridWrap}>
      <div className={s.tools} role="toolbar" aria-label="설계 도구">
        {(Object.keys(TOOL_TEXT) as Tool[])
          .filter((t) => showTie || t !== 'tie')
          .map((t) => (
            <button key={t} type="button" className={`${s.chip} ${tool === t ? s.chipOn : ''}`} aria-pressed={tool === t} onClick={() => { setTool(t); setFrom(null) }} disabled={disabled}>
              {TOOL_TEXT[t]}
            </button>
          ))}
        <span className={s.spacer} />
        <button type="button" className={s.btn} onClick={() => step(undo)} disabled={disabled || !hist.past.length} aria-label="되돌리기">↶ 되돌리기</button>
        <button type="button" className={s.btn} onClick={() => step(redo)} disabled={disabled || !hist.future.length} aria-label="다시 하기">↷ 다시</button>
        <button type="button" className={`${s.btn} ${s.danger}`} onClick={() => setConfirmReset(true)} disabled={disabled || sameDesign(d, baseDesign())}>처음으로</button>
      </div>
      <p className={s.muted} aria-live="polite">
        {from ? `선택한 점 (${fromXY?.x}, ${fromXY?.y}) — 이을 점을 누르세요. Esc로 취소.` : TOOL_HELP[tool]}
      </p>
      <svg
        ref={svgRef}
        className={`${s.svg} ${compact ? s.svgSmall : ''}`}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="application"
        aria-label={`${label}. 방향키로 점 이동, Enter로 선택, Ctrl+Z 되돌리기`}
        tabIndex={0}
        onKeyDown={onKey}
        onPointerMove={(e) => {
          const p = svgPoint(e)
          if (p) setHover({ x: p.vx, y: p.vy })
        }}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => {
          if (tool === 'erase') return
          const p = svgPoint(e)
          if (!p) return
          const g = snap(p.vx, p.vy)
          if (g.x < 0 || g.x > GRID_W || g.y < 0 || g.y > GRID_H) return
          if (Math.hypot(toX(g.x) - p.vx, toY(g.y) - p.vy) > CELL * 0.42) return
          setCursor(g)
          tapPoint(pointId(g.x, g.y))
        }}
      >
        <rect x={toX(0) - 14} y={toY(0) + 6} width={GRID_W * CELL + 28} height={16} rx={6} fill="#68B7CD" opacity={0.35} />
        {points.map((p) => (
          <circle key={`g${p.id}`} cx={toX(p.x)} cy={toY(p.y)} r={2.4} fill="#203C50" opacity={0.25} />
        ))}
        {d.edges.map((e) => {
          const a = parseId(e.a)!
          const b = parseId(e.b)!
          const road = isRoadEdge(e)
          const key = edgeKey(e)
          return (
            <g key={key} onPointerDown={(ev) => { if (tool !== 'erase') return; ev.stopPropagation(); tapEdge(key) }} style={{ cursor: tool === 'erase' && !road ? 'pointer' : undefined }}>
              <line x1={toX(a.x)} y1={toY(a.y)} x2={toX(b.x)} y2={toY(b.y)} stroke="transparent" strokeWidth={22} />
              <line x1={toX(a.x)} y1={toY(a.y)} x2={toX(b.x)} y2={toY(b.y)} stroke={road ? '#7a6a55' : '#22675B'} strokeWidth={road ? 9 : 6} strokeLinecap="round" />
            </g>
          )
        })}
        {fromXY && hover && tool === 'connect' && (
          <line x1={toX(fromXY.x)} y1={toY(fromXY.y)} x2={hover.x} y2={hover.y} stroke="#E9A83A" strokeWidth={4} strokeDasharray="8 6" pointerEvents="none" />
        )}
        {d.nodes.map((n) => {
          const isLoose = loose.includes(n.id)
          return (
            <g key={n.id} pointerEvents="none">
              <circle cx={toX(n.x)} cy={toY(n.y)} r={r + 3} fill={isRoadId(n.id) ? '#7a6a55' : isLoose ? '#CE6251' : '#22675B'} />
              {d.ties.includes(n.id) && <rect x={toX(n.x) - r - 6} y={toY(n.y) - r - 6} width={(r + 6) * 2} height={(r + 6) * 2} rx={4} fill="none" stroke="#E9A83A" strokeWidth={3} />}
            </g>
          )
        })}
        {[0, GRID_W].map((x) => (
          <path key={`s${x}`} d={`M${toX(x)} ${toY(0) + 10} l-12 18 h24 z`} fill={x === 0 ? '#203C50' : 'none'} stroke="#203C50" strokeWidth={2.5} pointerEvents="none" />
        ))}
        {from && fromXY && <circle cx={toX(fromXY.x)} cy={toY(fromXY.y)} r={r + 9} fill="none" stroke="#E9A83A" strokeWidth={4} pointerEvents="none" />}
        <circle cx={toX(cursor.x)} cy={toY(cursor.y)} r={r + 13} fill="none" stroke="#68B7CD" strokeWidth={2} strokeDasharray="4 4" pointerEvents="none" className="kb-cursor" />
      </svg>
      <div className={s.meter} aria-live="polite">
        <span>부재 <b>{mat.members}</b>개</span>
        <span className={mat.common > mat.limit ? s.tagWarn : undefined} title="양쪽 옆면 부재 + 고정 가로보 14m + 선택 가로보 2m씩(4·5차시 공통)">
          공통 재료 <b>{Math.round(mat.common * 10) / 10}</b> / {mat.limit}m
        </span>
        <span>한쪽 옆면 <b>{mat.side}</b>m</span>
        <span>가로보 <b>{mat.crossbeams}</b>개</span>
        <span className={mat.remaining < 0 ? s.tagWarn : undefined} title="한쪽 옆면 부재 길이로 세는 학급 설계 예산(안내용)">학급 예산(한쪽) <b>{mat.remaining}</b> / {mat.budget}m 남음</span>
        {loose.length > 0 && <span className={`${s.tag} ${s.tagWarn}`}>한쪽만 이어진 점 {loose.length}개(붉은 점)</span>}
      </div>
      {confirmReset && (
        <div className={s.dialogBack} role="dialog" aria-modal="true" aria-label="처음으로 확인">
          <div className={s.dialog}>
            <p>그린 부재를 모두 지우고 도로만 남길까요? 되돌리기로 다시 살릴 수 있어요.</p>
            <div className={s.row}>
              <button type="button" className={s.btn} onClick={() => setConfirmReset(false)} autoFocus>취소</button>
              <button type="button" className={`${s.btn} ${s.danger}`} onClick={() => { apply(normalizeDesign(baseDesign())); setFrom(null); setConfirmReset(false) }}>모두 지우기</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
