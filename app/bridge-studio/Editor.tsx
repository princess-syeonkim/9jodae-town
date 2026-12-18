'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { Design } from '../shared/contract'
import { CELL_M } from '../shared/config'
import { GRID_H, GRID_W } from '../shared/defaults'
import { materialOf } from '../shared/engine'
import { Banks, Supports } from './DesignSvg'
import {
  addMember, addPolyline, crossings, distToSegment, isDeckId, isRoadKey, keyOfEdge, looseNodes, memberLength, placeError,
  removeMember, removePoint, strokePoints, toggleTie, type Edit, type XY,
} from './model'
import s from './studio.module.css'
import { fmtM } from './ui'

export type Tool = 'draw' | 'erase' | 'select' | 'pan' | 'tie'
export const TOOL_INFO: Record<Tool, { label: string; icon: string; help: string }> = {
  draw: { label: '그리기', icon: '✎', help: '두 점을 차례로 누르거나 끌어서 부재를 이어요' },
  erase: { label: '지우개', icon: '⌫', help: '지울 부재나 점을 눌러요' },
  select: { label: '선택', icon: '☝', help: '부재나 점을 눌러 정보를 봐요' },
  pan: { label: '화면 이동', icon: '✥', help: '끌어서 화면을 옮겨요' },
  tie: { label: '가로 연결', icon: '⇄', help: '위쪽 점을 눌러 반대편 옆면과 잇거나 풀어요' },
}
export type Selection = { kind: 'node'; id: string } | { kind: 'edge'; key: string }
/** 찾아 보여 줄 점·부재. n이 바뀔 때마다 다시 깜빡인다. */
export type Locate = { target: string; n: number }

// ───────── 화면 배율 ─────────
const W0 = 14.4
const H0 = 7.7
type View = { cx: number; cy: number; zoom: number }
const HOME_VIEW: View = { cx: 6, cy: 1.95, zoom: 1 }
const ZMIN = 0.6
const ZMAX = 3
const clampZoom = (z: number) => Math.min(ZMAX, Math.max(ZMIN, z))
const clampView = (v: View): View => ({ zoom: clampZoom(v.zoom), cx: Math.min(13, Math.max(-1, v.cx)), cy: Math.min(5.5, Math.max(-1.5, v.cy)) })
const viewBoxOf = (v: View) => {
  const w = W0 / v.zoom, h = H0 / v.zoom
  return `${v.cx - w / 2} ${-v.cy - h / 2} ${w} ${h}`
}
/** xMidYMid meet 기준: 화면 1px당 월드 단위가 아니라 월드 1단위당 px. */
const scaleOf = (r: DOMRect, zoom: number) => zoom * Math.min(r.width / W0, r.height / H0)
const same = (a: XY, b: XY) => a.x === b.x && a.y === b.y
const ARROWS = new Map<string, [number, number]>([['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]], ['ArrowUp', [0, 1]], ['ArrowDown', [0, -1]]])

type Gesture =
  | { k: 'press'; id: number; x0: number; y0: number; start: XY | null; path: XY[]; moved: boolean }
  | { k: 'pan'; id: number; lx: number; ly: number }
  | { k: 'pinch'; d0: number; zoom0: number; p0: XY }

const hint = (design: Design, text: string, level: Edit['level'] = 'info'): Edit => ({ design, changed: false, text, level, focus: [] })

/** 누른 곳에서 가장 가까운 점(우선) 또는 부재. 지우개는 도로 부재를 건너뛰고, 도로 점보다 그 위 부재를 먼저 고른다. */
export function pickAt(design: Design, w: XY, nodeTol: number, edgeTol: number, mode: Tool): Selection | null {
  const pos = new Map<string, XY>()
  for (const n of design.nodes) if (!pos.has(n.id)) pos.set(n.id, n)
  let node: { id: string; d: number } | null = null
  for (const [id, n] of pos) {
    const d = Math.hypot(n.x - w.x, n.y - w.y)
    if (d <= nodeTol && (!node || d < node.d)) node = { id, d }
  }
  if (mode === 'tie') return node ? { kind: 'node', id: node.id } : null
  if (node && !(mode === 'erase' && isDeckId(node.id))) return { kind: 'node', id: node.id }
  let edge: { key: string; d: number } | null = null
  for (const e of design.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    if (!a || !b) continue
    const k = keyOfEdge(e)
    if (mode === 'erase' && isRoadKey(k)) continue
    const d = distToSegment(w, a, b)
    if (d <= edgeTol && (!edge || d < edge.d)) edge = { key: k, d }
  }
  if (edge) return { kind: 'edge', key: edge.key }
  return node ? { kind: 'node', id: node.id } : null
}

export type EditorProps = {
  design: Design
  tools: Tool[]
  onEdit: (e: Edit) => void
  onUndo: () => void
  onRedo: () => void
  canUndo: boolean
  canRedo: boolean
  onReset: () => void
  memberColor: string
  roadColor: string
  selected?: Selection | null
  onSelect?: (s: Selection | null) => void
  /** 계산에서 흔들린 점(불안정 결과일 때만). */
  moving?: string[]
  /** 재료 한도를 넘긴 부재 키·tie:ID. */
  overflow?: string[]
  /** 방금 바뀐 부재·점. focusN이 바뀔 때마다 잠깐 강조한다. */
  focus?: string[]
  focusN?: number
  locate?: Locate | null
  barExtra?: ReactNode
  label: string
}

export function Editor(props: EditorProps) {
  const { design, tools, onEdit, onUndo, onRedo, canUndo, canRedo, onReset, memberColor, roadColor, selected = null, onSelect, moving = [], overflow = [], focus = [], focusN = 0, locate = null, barExtra, label } = props
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [tool, setTool] = useState<Tool>(tools[0] ?? 'draw')
  const [view, setView] = useState<View>(HOME_VIEW)
  const [anchor, setAnchor] = useState<XY | null>(null)
  const [hover, setHover] = useState<XY | null>(null)
  const [drag, setDrag] = useState<{ start: XY; path: XY[]; end: XY | null } | null>(null)
  const [kc, setKc] = useState<XY | null>(null)
  const [keyFocus, setKeyFocus] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [flashOff, setFlashOff] = useState(-1)
  const [pulse, setPulse] = useState<string | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<Gesture | null>(null)
  const latest = useRef({ design, tool, anchor, kc, selected })
  useEffect(() => { latest.current = { design, tool, anchor, kc, selected } }, [design, tool, anchor, kc, selected])

  const activeTool: Tool = tools.includes(tool) ? tool : (tools[0] ?? 'draw')

  // 바뀐 부재 잠깐 강조
  useEffect(() => {
    if (!focusN) return
    const t = setTimeout(() => setFlashOff(focusN), 1600)
    return () => clearTimeout(t)
  }, [focusN])
  const flash = focusN && flashOff !== focusN ? new Set(focus) : null

  // 찾기: 깜빡이고, 화면 밖이면 그쪽으로 옮긴다
  useEffect(() => {
    if (!locate) return
    setPulse(locate.target)
    const d = latest.current.design
    const pos = new Map(d.nodes.map((n) => [n.id, n]))
    const [ka, kb] = locate.target.startsWith('tie:') ? [locate.target.slice(4), locate.target.slice(4)] : locate.target.split('-')
    const a = pos.get(ka) ?? pos.get(locate.target), b = pos.get(kb ?? '') ?? a
    if (a && b) {
      const p = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      setView((v) => {
        const w = W0 / v.zoom / 2, h = H0 / v.zoom / 2
        const inside = p.x > v.cx - w + 0.5 && p.x < v.cx + w - 0.5 && p.y > v.cy - h + 0.5 && p.y < v.cy + h - 0.5
        return inside ? v : clampView({ ...v, cx: p.x, cy: p.y })
      })
    }
    const t = setTimeout(() => setPulse(null), 2600)
    return () => clearTimeout(t)
  }, [locate])

  // 도구가 바뀌면 진행 중인 잇기를 끝낸다
  useEffect(() => { setAnchor(null); setDrag(null); gesture.current = null }, [activeTool])

  // 설계가 바뀌어 기준점이 사라졌으면 잇기를 끝낸다
  useEffect(() => {
    if (anchor && placeError(anchor.x, anchor.y)) setAnchor(null)
  }, [design, anchor])

  const toWorld = useCallback((clientX: number, clientY: number): XY | null => {
    const svg = svgRef.current
    const m = svg?.getScreenCTM()
    if (!svg || !m) return null
    const p = new DOMPoint(clientX, clientY).matrixTransform(m.inverse())
    return { x: p.x, y: -p.y }
  }, [])
  const ppu = useCallback(() => {
    const svg = svgRef.current
    return svg ? scaleOf(svg.getBoundingClientRect(), latest.current.tool === 'pan' ? 1 : view.zoom) || 40 : 40
  }, [view.zoom])
  const snapPt = useCallback((w: XY): XY | null => {
    const g = { x: Math.round(w.x), y: Math.round(w.y) }
    const r = Math.max(0.45, 22 / ppu())
    return Math.hypot(w.x - g.x, w.y - g.y) <= r ? g : null
  }, [ppu])

  const zoomAt = useCallback((clientX: number, clientY: number, f: number) => {
    const svg = svgRef.current
    if (!svg) return
    const r = svg.getBoundingClientRect()
    if (!r.width || !r.height) return
    setView((v) => {
      const s1 = scaleOf(r, v.zoom), z = clampZoom(v.zoom * f), s2 = scaleOf(r, z)
      const rcx = r.left + r.width / 2, rcy = r.top + r.height / 2
      const P = { x: v.cx + (clientX - rcx) / s1, y: v.cy - (clientY - rcy) / s1 }
      return clampView({ zoom: z, cx: P.x - (clientX - rcx) / s2, cy: P.y + (clientY - rcy) / s2 })
    })
  }, [])
  const zoomCenter = (f: number) => {
    const r = svgRef.current?.getBoundingClientRect()
    if (r) zoomAt(r.left + r.width / 2, r.top + r.height / 2, f)
  }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.15 : 1 / 1.15)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  // 화면 회전·크기 변경: 진행 중인 끌기를 취소한다(좌표는 매번 화면 행렬로 다시 계산).
  useEffect(() => {
    const svg = svgRef.current
    if (!svg || typeof ResizeObserver === 'undefined') return
    let last = { w: 0, h: 0 }
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect
      if (!r) return
      const changed = Math.abs(r.width - last.w) > 1 || Math.abs(r.height - last.h) > 1
      const first = last.w === 0 && last.h === 0
      last = { w: r.width, h: r.height }
      if (changed && !first && gesture.current) {
        gesture.current = null
        pointers.current.clear()
        setDrag(null)
        onEdit(hint(latest.current.design, '화면 크기가 바뀌어 그리던 선을 취소했어요. 다시 그려 주세요'))
      }
    })
    ro.observe(svg)
    return () => ro.disconnect()
  }, [onEdit])

  const tapAt = (w: XY | null) => {
    const { design: d, anchor: an } = latest.current
    if (activeTool === 'draw') {
      const p = w ? snapPt(w) : null
      if (!p) { onEdit(hint(d, '격자 점 가까이를 눌러요')); return }
      const err = placeError(p.x, p.y)
      if (err) { onEdit(hint(d, err, 'warn')); return }
      if (!an) { setAnchor(p); onEdit(hint(d, `(${p.x}, ${p.y})에서 시작해요 · 이을 점을 누르세요`)); return }
      if (same(an, p)) { setAnchor(null); onEdit(hint(d, '잇기를 마쳤어요')); return }
      const edit = addMember(d, an, p)
      onEdit(edit.changed ? { ...edit, text: `${edit.text} · 이어서 그리려면 다음 점, 끝내려면 같은 점을 한 번 더` } : edit)
      if (edit.level !== 'warn') setAnchor(p)
      return
    }
    if (!w) return
    const unit = ppu()
    const hit = pickAt(d, w, Math.max(activeTool === 'tie' ? 0.4 : 0.28, (activeTool === 'tie' ? 24 : 18) / unit), Math.max(0.25, 16 / unit), activeTool)
    if (activeTool === 'select') { onSelect?.(hit); if (!hit) onEdit(hint(d, '부재나 점을 눌러 정보를 봐요')); return }
    if (activeTool === 'tie') {
      if (!hit || hit.kind !== 'node') { onEdit(hint(d, '위쪽 점을 눌러요')); return }
      onEdit(toggleTie(d, hit.id))
      return
    }
    if (activeTool === 'erase') {
      if (!hit) { onEdit(hint(d, '지울 부재나 점을 눌러요')); return }
      onEdit(hit.kind === 'node' ? removePoint(d, hit.id) : removeMember(d, hit.key))
      if (selected && ((hit.kind === 'node' && selected.kind === 'node' && selected.id === hit.id) || (hit.kind === 'edge' && selected.kind === 'edge' && selected.key === hit.key))) onSelect?.(null)
    }
  }

  const finishStroke = (start: XY | null, path: XY[], w: XY | null) => {
    const d = latest.current.design
    const end = w ? snapPt(w) : null
    if (!start || !end) { onEdit(hint(d, '격자 점에서 시작해 격자 점에서 끝나게 그려요', 'warn')); return }
    if (same(start, end)) { onEdit(hint(d, '같은 점으로 돌아왔어요. 다른 점까지 끌어요')); return }
    const { pts, curve } = strokePoints(path, start, end)
    onEdit(curve ? addPolyline(d, pts) : addMember(d, start, end))
    setAnchor(null)
  }

  const startPinch = () => {
    const pts = [...pointers.current.values()]
    const svg = svgRef.current
    if (pts.length < 2 || !svg) return
    const r = svg.getBoundingClientRect()
    const m = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 }
    const sc = scaleOf(r, view.zoom) || 1
    const p0 = { x: view.cx + (m.x - (r.left + r.width / 2)) / sc, y: view.cy - (m.y - (r.top + r.height / 2)) / sc }
    gesture.current = { k: 'pinch', d0: Math.max(1, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)), zoom0: view.zoom, p0 }
    setDrag(null)
  }

  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const svg = svgRef.current
    if (!svg) return
    svg.focus({ preventScroll: true })
    setKeyFocus(false)
    setConfirm(false)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (e.nativeEvent.isTrusted) svg.setPointerCapture(e.pointerId)
    if (pointers.current.size === 2) {
      const had = gesture.current?.k === 'press' && gesture.current.moved
      startPinch()
      if (had) onEdit(hint(latest.current.design, '두 손가락: 그리던 선을 취소하고 화면을 옮겨요'))
      return
    }
    if (pointers.current.size > 2) return
    if (activeTool === 'pan') { gesture.current = { k: 'pan', id: e.pointerId, lx: e.clientX, ly: e.clientY }; return }
    const w = toWorld(e.clientX, e.clientY)
    gesture.current = { k: 'press', id: e.pointerId, x0: e.clientX, y0: e.clientY, start: activeTool === 'draw' && w ? snapPt(w) : null, path: w ? [w] : [], moved: false }
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const g = gesture.current
    const svg = svgRef.current
    if (g?.k === 'pinch' && svg && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      const r = svg.getBoundingClientRect()
      const z = clampZoom(g.zoom0 * (Math.hypot(a.x - b.x, a.y - b.y) / g.d0))
      const s2 = scaleOf(r, z) || 1
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      setView(clampView({ zoom: z, cx: g.p0.x - (m.x - (r.left + r.width / 2)) / s2, cy: g.p0.y + (m.y - (r.top + r.height / 2)) / s2 }))
      return
    }
    if (g?.k === 'pan' && g.id === e.pointerId && svg) {
      const sc = scaleOf(svg.getBoundingClientRect(), view.zoom) || 1
      const dx = e.clientX - g.lx, dy = e.clientY - g.ly
      g.lx = e.clientX; g.ly = e.clientY
      setView((v) => clampView({ ...v, cx: v.cx - dx / sc, cy: v.cy + dy / sc }))
      return
    }
    if (g?.k === 'press' && g.id === e.pointerId) {
      if (!g.moved && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 8) g.moved = true
      const w = toWorld(e.clientX, e.clientY)
      if (w) g.path.push(w)
      if (g.moved && activeTool === 'draw' && g.start) setDrag({ start: g.start, path: g.path.slice(), end: w ? snapPt(w) : null })
      return
    }
    if (!g && e.pointerType === 'mouse' && activeTool === 'draw') {
      const w = toWorld(e.clientX, e.clientY)
      const p = w ? snapPt(w) : null
      setHover((h) => (h && p && same(h, p)) || (!h && !p) ? h : p)
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (g?.k === 'pinch') { if (pointers.current.size < 2) gesture.current = null; return }
    if (g?.k === 'pan') { if (g.id === e.pointerId) gesture.current = null; return }
    if (g?.k !== 'press' || g.id !== e.pointerId) return
    gesture.current = null
    setDrag(null)
    const w = toWorld(e.clientX, e.clientY)
    if (g.moved) {
      if (activeTool === 'draw') finishStroke(g.start, g.path, w)
      return
    }
    tapAt(w)
  }

  const onPointerCancel = (e: ReactPointerEvent<SVGSVGElement>) => {
    pointers.current.delete(e.pointerId)
    const g = gesture.current
    if (g?.k === 'press' && g.moved) onEdit(hint(latest.current.design, '그리던 선이 취소됐어요'))
    gesture.current = null
    setDrag(null)
  }

  const deleteSelected = () => {
    const sel = latest.current.selected
    if (!sel) return false
    onEdit(sel.kind === 'node' ? removePoint(latest.current.design, sel.id) : removeMember(latest.current.design, sel.key))
    onSelect?.(null)
    return true
  }

  const onKeyDown = (e: ReactKeyboardEvent<SVGSVGElement>) => {
    const mod = e.ctrlKey || e.metaKey
    if (mod && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) onRedo(); else onUndo(); return }
    if (mod && (e.key === 'y' || e.key === 'Y')) { e.preventDefault(); onRedo(); return }
    if (e.key === 'Escape') {
      e.preventDefault()
      gesture.current = null
      setDrag(null)
      setConfirm(false)
      if (anchor) { setAnchor(null); onEdit(hint(design, '잇기를 취소했어요')) }
      return
    }
    const step = ARROWS.get(e.key)
    if (step) {
      e.preventDefault()
      setKeyFocus(true)
      setKc((c) => {
        const b = c ?? anchor ?? { x: 0, y: 0 }
        return { x: Math.min(GRID_W, Math.max(0, b.x + step[0])), y: Math.min(GRID_H, Math.max(0, b.y + step[1])) }
      })
      return
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setKeyFocus(true)
      const c = kc ?? { x: 0, y: 0 }
      if (!kc) setKc(c)
      tapAt(c)
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      if (deleteSelected()) return
      if (kc) {
        const hit = pickAt(design, kc, 0.1, 0.1, 'erase')
        if (hit) onEdit(hit.kind === 'node' ? removePoint(design, hit.id) : removeMember(design, hit.key))
      }
      return
    }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomCenter(1.25); return }
    if (e.key === '-') { e.preventDefault(); zoomCenter(0.8); return }
    if (e.key === '0') { e.preventDefault(); setView(HOME_VIEW) }
  }

  // ───────── 그릴 내용 ─────────
  const pos = useMemo(() => {
    const m = new Map<string, XY>()
    for (const n of design.nodes) if (!m.has(n.id)) m.set(n.id, n)
    return m
  }, [design])
  const edges = useMemo(() => {
    const seen = new Set<string>()
    const out: { key: string; a: XY; b: XY; road: boolean }[] = []
    for (const e of design.edges) {
      const a = pos.get(e.a), b = pos.get(e.b), k = keyOfEdge(e)
      if (!a || !b || seen.has(k)) continue
      seen.add(k)
      out.push({ key: k, a, b, road: isRoadKey(k) })
    }
    return out
  }, [design, pos])
  const loose = useMemo(() => new Set(looseNodes(design)), [design])
  const cross = useMemo(() => crossings(design), [design])
  const over = new Set(overflow)
  const hot = new Set(moving)
  const ties = new Set(design.ties)
  const base = useMemo(() => materialOf(design), [design])

  const preview = useMemo(() => {
    if (activeTool !== 'draw') return null
    if (drag) {
      if (!drag.end || same(drag.start, drag.end)) return { pts: drag.path, segs: [], ok: false, delta: 0, at: drag.path[drag.path.length - 1] ?? drag.start, text: '' }
      const { pts, curve } = strokePoints(drag.path, drag.start, drag.end)
      const edit = curve ? addPolyline(design, pts) : addMember(design, drag.start, drag.end)
      return { pts: drag.path, segs: pts, ok: edit.changed, delta: edit.changed ? materialOf(edit.design) - base : 0, at: drag.end, text: edit.changed ? (curve ? `직선 ${pts.length - 1}개` : '') : edit.text }
    }
    if (anchor && hover && !same(anchor, hover)) {
      const edit = addMember(design, anchor, hover)
      return { pts: [], segs: [anchor, hover], ok: edit.changed, delta: edit.changed ? materialOf(edit.design) - base : 0, at: hover, text: edit.changed ? '' : edit.text }
    }
    return null
  }, [activeTool, drag, anchor, hover, design, base])

  const sel = selected
  const selEdge = sel?.kind === 'edge' ? edges.find((g) => g.key === sel.key) : undefined
  const selNode = sel?.kind === 'node' ? pos.get(sel.id) : undefined
  const pulseEdge = pulse && !pulse.startsWith('tie:') ? edges.find((g) => g.key === pulse) : undefined
  const pulseNode = pulse ? pos.get(pulse.startsWith('tie:') ? pulse.slice(4) : pulse) : undefined

  return (
    <>
      <div className={s.stageBar} role="toolbar" aria-label="편집 도구">
        <div className={s.seg} role="group" aria-label="도구">
          {tools.map((t) => (
            <button key={t} type="button" className={s.tool} aria-pressed={activeTool === t} onClick={() => setTool(t)} title={TOOL_INFO[t].help}>
              <span className={s.icon} aria-hidden="true">{TOOL_INFO[t].icon}</span>{TOOL_INFO[t].label}
            </button>
          ))}
        </div>
        <span className={s.sep} aria-hidden="true" />
        <button type="button" className={s.tool} onClick={onUndo} disabled={!canUndo} aria-label="되돌리기" title="되돌리기 (Ctrl+Z)"><span className={s.icon} aria-hidden="true">↶</span></button>
        <button type="button" className={s.tool} onClick={onRedo} disabled={!canRedo} aria-label="다시 하기" title="다시 하기 (Ctrl+Y)"><span className={s.icon} aria-hidden="true">↷</span></button>
        <button type="button" className={s.tool} onClick={() => setConfirm((c) => !c)} aria-expanded={confirm}>처음으로</button>
        {barExtra ? <><span className={s.grow} />{barExtra}</> : null}
      </div>
      <div className={s.stageBody}>
        <svg ref={svgRef} className={s.editor} viewBox={viewBoxOf(view)} preserveAspectRatio="xMidYMid meet"
          role="application" tabIndex={0} aria-label={`${label}. ${TOOL_INFO[activeTool].help}. 화살표로 점 이동, Enter로 누르기, Esc 취소, Ctrl+Z 되돌리기`}
          data-mode={activeTool} data-anchor={anchor ? `${anchor.x},${anchor.y}` : ''} data-zoom={view.zoom.toFixed(2)}
          data-members={edges.length}
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}
          onPointerLeave={() => setHover(null)} onKeyDown={onKeyDown}
          onFocus={() => undefined} onBlur={() => setKeyFocus(false)}>
          <Banks />
          <g aria-hidden="true">
            {Array.from({ length: GRID_W + 1 }, (_, x) => Array.from({ length: GRID_H }, (_, j) => (
              <circle key={`${x}_${j}`} cx={x} cy={-(j + 1)} r={0.055} fill="#c3a983" />
            )))}
          </g>
          {sel && selEdge ? <line x1={selEdge.a.x} y1={-selEdge.a.y} x2={selEdge.b.x} y2={-selEdge.b.y} stroke="#e9a83a" strokeWidth={0.4} strokeLinecap="round" opacity={0.7} /> : null}
          {flash ? edges.filter((g) => flash.has(g.key)).map((g) => (
            <line key={`f-${g.key}`} className={s.pulse} x1={g.a.x} y1={-g.a.y} x2={g.b.x} y2={-g.b.y} stroke="#22675b" strokeWidth={0.36} strokeLinecap="round" opacity={0.45} />
          )) : null}
          {pulseEdge ? <line className={s.pulse} x1={pulseEdge.a.x} y1={-pulseEdge.a.y} x2={pulseEdge.b.x} y2={-pulseEdge.b.y} stroke="#ce6251" strokeWidth={0.45} strokeLinecap="round" opacity={0.55} /> : null}
          <g data-layer="members">
            {edges.map((g) => (
              <line key={g.key} data-edge={g.key} x1={g.a.x} y1={-g.a.y} x2={g.b.x} y2={-g.b.y}
                stroke={g.road ? roadColor : memberColor} strokeWidth={g.road ? 0.22 : 0.14} strokeLinecap="round" />
            ))}
          </g>
          {edges.filter((g) => over.has(g.key)).map((g) => (
            <g key={`o-${g.key}`} data-over={g.key}>
              <line x1={g.a.x} y1={-g.a.y} x2={g.b.x} y2={-g.b.y} stroke="#ce6251" strokeWidth={0.14} strokeDasharray="0.26 0.16" />
              <text x={(g.a.x + g.b.x) / 2} y={-(g.a.y + g.b.y) / 2 - 0.16} fontSize={0.34} textAnchor="middle" fill="#a8402f" paintOrder="stroke" stroke="#fffdf6" strokeWidth={0.08}>▲</text>
            </g>
          ))}
          {cross.map((c, i) => (
            <g key={`x${i}`} data-cross={i}>
              <title>교차만 하고 이어지지 않았어요. 실제로 잇고 싶으면 그 자리에 점을 만들어 이어요</title>
              <circle cx={c.x} cy={-c.y} r={0.2} fill="#fffdf6" stroke="#e9a83a" strokeWidth={0.06} />
              <path d={`M${c.x - 0.09} ${-c.y - 0.09} L${c.x + 0.09} ${-c.y + 0.09} M${c.x + 0.09} ${-c.y - 0.09} L${c.x - 0.09} ${-c.y + 0.09}`} stroke="#a8402f" strokeWidth={0.05} />
            </g>
          ))}
          <g data-layer="nodes">
            {design.nodes.map((n) => {
              if (isDeckId(n.id)) return <circle key={n.id} data-node={n.id} cx={n.x} cy={-n.y} r={0.17} fill="#fffdf6" stroke={roadColor} strokeWidth={0.06} />
              const isLoose = loose.has(n.id)
              return (
                <g key={n.id} data-node={n.id} data-loose={isLoose ? '1' : undefined}>
                  {ties.has(n.id) ? (
                    <g data-tie={n.id}>
                      <circle cx={n.x} cy={-n.y} r={0.27} fill="none" stroke={over.has(`tie:${n.id}`) ? '#ce6251' : '#d9952b'} strokeWidth={0.07} strokeDasharray={over.has(`tie:${n.id}`) ? '0.12 0.08' : undefined} />
                      <text x={n.x} y={-n.y - 0.36} fontSize={0.3} textAnchor="middle" fill="#7a5410" paintOrder="stroke" stroke="#fffdf6" strokeWidth={0.07}>⇄</text>
                    </g>
                  ) : null}
                  {isLoose ? <circle cx={n.x} cy={-n.y} r={0.3} fill="none" stroke="#ce6251" strokeWidth={0.05} strokeDasharray="0.1 0.07" /> : null}
                  {hot.has(n.id) ? (
                    <g>
                      <title>계산에서 흔들린 점</title>
                      <circle cx={n.x} cy={-n.y} r={0.36} fill="rgba(206,98,81,.18)" stroke="#ce6251" strokeWidth={0.05} />
                      <text x={n.x + 0.4} y={-n.y + 0.12} fontSize={0.36} fill="#a8402f" paintOrder="stroke" stroke="#fffdf6" strokeWidth={0.07}>↕</text>
                    </g>
                  ) : null}
                  <circle cx={n.x} cy={-n.y} r={0.12} fill={isLoose ? '#ce6251' : '#fffdf6'} stroke="#5d4630" strokeWidth={0.05} />
                </g>
              )
            })}
          </g>
          {selNode ? <circle cx={selNode.x} cy={-selNode.y} r={0.34} fill="none" stroke="#e9a83a" strokeWidth={0.1} /> : null}
          {pulseNode ? <circle className={s.pulse} cx={pulseNode.x} cy={-pulseNode.y} r={0.5} fill="rgba(206,98,81,.2)" stroke="#ce6251" strokeWidth={0.1} /> : null}
          <Supports />
          {preview ? (
            <g data-preview={preview.ok ? 'ok' : 'bad'} pointerEvents="none">
              {preview.pts.length > 1 ? <polyline points={preview.pts.map((p) => `${p.x},${-p.y}`).join(' ')} fill="none" stroke="#6b7f8c" strokeWidth={0.05} strokeDasharray="0.12 0.1" /> : null}
              {preview.segs.length > 1 ? <polyline points={preview.segs.map((p) => `${p.x},${-p.y}`).join(' ')} fill="none" stroke={preview.ok ? '#22675b' : '#ce6251'} strokeWidth={0.12} strokeDasharray="0.3 0.16" strokeLinecap="round" /> : null}
              {preview.segs.map((p, i) => <circle key={i} cx={p.x} cy={-p.y} r={0.12} fill={preview.ok ? '#22675b' : '#ce6251'} />)}
              <text x={preview.at.x + 0.3} y={-preview.at.y - 0.3} fontSize={0.36} fontWeight={700} fill={preview.ok ? '#174d44' : '#a8402f'} paintOrder="stroke" stroke="#fffdf6" strokeWidth={0.1}>
                {preview.ok ? `재료 +${fmtM(preview.delta)} → ${fmtM(base + preview.delta)}${preview.text ? ` · ${preview.text}` : ''}` : preview.text}
              </text>
            </g>
          ) : null}
          {hover && activeTool === 'draw' ? <circle cx={hover.x} cy={-hover.y} r={0.22} fill="none" stroke={placeError(hover.x, hover.y) ? '#ce6251' : '#22675b'} strokeWidth={0.06} pointerEvents="none" /> : null}
          {anchor ? (
            <g data-anchor-mark="1" pointerEvents="none">
              <circle className={s.pulse} cx={anchor.x} cy={-anchor.y} r={0.3} fill="rgba(34,103,91,.2)" stroke="#22675b" strokeWidth={0.08} />
              <circle cx={anchor.x} cy={-anchor.y} r={0.1} fill="#22675b" />
            </g>
          ) : null}
          {keyFocus && kc ? <rect x={kc.x - 0.3} y={-kc.y - 0.3} width={0.6} height={0.6} rx={0.1} fill="none" stroke="#e9a83a" strokeWidth={0.08} pointerEvents="none" /> : null}
        </svg>
        <div className={s.zoomBox}>
          <button type="button" onClick={() => zoomCenter(1.25)} aria-label="확대">＋</button>
          <button type="button" onClick={() => zoomCenter(0.8)} aria-label="축소">－</button>
          <button type="button" onClick={() => setView(HOME_VIEW)} aria-label="화면 맞춤" style={{ fontSize: 14 }}>맞춤</button>
        </div>
        {confirm ? (
          <div className={s.confirm} role="alertdialog" aria-label="처음 도면으로 되돌리기">
            <span>처음 도면으로 되돌릴까요? 색은 그대로이고, 되돌리기로 다시 가져올 수 있어요.</span>
            <button type="button" className="warn" onClick={() => { setConfirm(false); setAnchor(null); onReset() }}>되돌리기</button>
            <button type="button" onClick={() => setConfirm(false)}>취소</button>
          </div>
        ) : null}
      </div>
    </>
  )
}

/** 선택한 점·부재 정보와 지우기. 옆 패널에 둔다. */
export function SelectionInfo({ design, selected, onEdit, onSelect }: { design: Design; selected: Selection | null; onEdit: (e: Edit) => void; onSelect: (s: Selection | null) => void }) {
  if (!selected) return null
  const pos = new Map(design.nodes.map((n) => [n.id, n]))
  if (selected.kind === 'node') {
    const n = pos.get(selected.id)
    if (!n) return null
    const links = design.edges.filter((e) => e.a === n.id || e.b === n.id).length
    return (
      <section className={s.panel} aria-label="선택한 점">
        <h3>선택한 점 {n.id}</h3>
        <dl className={s.kv}>
          <dt>위치</dt><dd>x {n.x * CELL_M}m · 높이 {n.y * CELL_M}m</dd>
          <dt>이은 부재</dt><dd>{links}개</dd>
          <dt>가로 연결</dt><dd>{isDeckId(n.id) ? '도로 가로보(자동)' : design.ties.includes(n.id) ? '⇄ 연결됨' : '없음'}</dd>
        </dl>
        <div className={s.row} style={{ marginTop: 6 }}>
          {!isDeckId(n.id) ? <button type="button" className="warn" onClick={() => { onEdit(removePoint(design, n.id)); onSelect(null) }}>점 지우기</button> : <span className={s.hint}>도로 점은 지울 수 없어요</span>}
          <button type="button" onClick={() => onSelect(null)}>선택 해제</button>
        </div>
      </section>
    )
  }
  const e = design.edges.find((x) => keyOfEdge(x) === selected.key)
  const a = e ? pos.get(e.a) : undefined, b = e ? pos.get(e.b) : undefined
  if (!e || !a || !b) return null
  const L = memberLength(a, b)
  return (
    <section className={s.panel} aria-label="선택한 부재">
      <h3>선택한 부재 {selected.key}</h3>
      <dl className={s.kv}>
        <dt>길이</dt><dd>{fmtM(L)} (양쪽 옆면 {fmtM(L * 2)})</dd>
        <dt>종류</dt><dd>{isRoadKey(selected.key) ? '도로 부재(지울 수 없음)' : '학생이 그린 부재'}</dd>
      </dl>
      <div className={s.row} style={{ marginTop: 6 }}>
        {!isRoadKey(selected.key) ? <button type="button" className="warn" onClick={() => { onEdit(removeMember(design, selected.key)); onSelect(null) }}>부재 지우기</button> : null}
        <button type="button" onClick={() => onSelect(null)}>선택 해제</button>
      </div>
    </section>
  )
}

/** 떠 있는 점·교차 안내. 칩을 누르면 편집 화면에서 그 점을 찾아 깜빡인다. */
export function DesignChecks({ design, onLocate }: { design: Design; onLocate: (target: string) => void }) {
  const loose = looseNodes(design)
  const cross = crossings(design).length
  if (!loose.length && !cross) return null
  return (
    <section className={s.panel} aria-label="설계 확인">
      {loose.length ? (
        <>
          <h3><span aria-hidden="true">!</span> 떠 있는 점 {loose.length}개</h3>
          <p className={s.hint}>왼쪽 지지점까지 부재로 이어지지 않은 점이에요. 눌러서 위치를 찾아요.</p>
          <div className={s.chips}>
            {loose.map((id) => <button key={id} type="button" className={s.chip} data-tone="bad" onClick={() => onLocate(id)}>{id}</button>)}
          </div>
        </>
      ) : null}
      {cross ? <p className={s.hint}><b aria-hidden="true">× </b>교차만 하고 이어지지 않은 곳 {cross}곳(노란 고리). 교차점은 자동으로 잇지 않아요.</p> : null}
    </section>
  )
}
