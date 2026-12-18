'use client'

import type { Design, Run } from '../shared/contract'
import { COMPARISON_NOTE, DECK_XS } from '../shared/config'
import { GRID_H, GRID_W } from '../shared/defaults'
import { bridgeSegments, project } from './logic'

type Props = {
  design: Design
  view?: 'grid' | 'front' | 'top' | 'iso'
  yaw?: number
  color?: string
  label?: string
  /** 처짐 표시용: profile과 배율. 같은 scale이면 서로 비교 가능. */
  deflection?: { profile: number[]; scale: number }
}

const PAD = 1

export default function BridgeSvg({ design, view = 'front', yaw = 30, color = '#22675b', label, deflection }: Props) {
  const v = view === 'grid' ? 'front' : view
  const segs = bridgeSegments(design)
  const pts = v === 'front' ? design.nodes.map(n => project(n.x, n.y, 0, 'front', 0)) : segs.flatMap(s => [project(...s.a, v, yaw), project(...s.b, v, yaw)])
  const xs = pts.map(p => p.sx), ys = pts.map(p => p.sy)
  const minX = Math.min(...xs, 0) - PAD, maxX = Math.max(...xs, GRID_W) + PAD
  const minY = Math.min(...ys, -GRID_H) - PAD, maxY = Math.max(...ys, 0) + PAD + 1
  const profileY = (x: number) => {
    if (!deflection) return 0
    const i = DECK_XS.indexOf(x)
    return i < 0 ? 0 : deflection.profile[i] * deflection.scale
  }
  return (
    <svg viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} role="img" aria-label={label ?? '교량 도면'} style={{ width: '100%', height: '100%', display: 'block' }} preserveAspectRatio="xMidYMid meet">
      {v === 'front' && (
        <g>
          {design.edges.map(e => {
            const a = design.nodes.find(n => n.id === e.a), b = design.nodes.find(n => n.id === e.b)
            if (!a || !b) return null
            const ay = -a.y + (a.y === 0 ? profileY(a.x) : 0), by = -b.y + (b.y === 0 ? profileY(b.x) : 0)
            return <line key={`${e.a}-${e.b}`} x1={a.x} y1={ay} x2={b.x} y2={by} stroke={color} strokeWidth={0.14} strokeLinecap="round" />
          })}
          {design.nodes.map(n => <circle key={n.id} cx={n.x} cy={-n.y + (n.y === 0 ? profileY(n.x) : 0)} r={0.14} fill="#fff8e9" stroke="#203c50" strokeWidth={0.05} />)}
          <path d={`M ${-0.4} 0.5 L 0 0.1 L 0.4 0.5 Z`} fill="#8a6a46" />
          <circle cx={12} cy={0.35} r={0.22} fill="#8a6a46" />
        </g>
      )}
      {v !== 'front' && segs.map((s, i) => {
        const a = project(...s.a, v, yaw), b = project(...s.b, v, yaw)
        const stroke = s.kind === 'member' ? color : s.kind === 'tie' ? '#e9a83a' : '#8a6a46'
        return <line key={i} x1={a.sx} y1={a.sy} x2={b.sx} y2={b.sy} stroke={stroke} strokeWidth={s.kind === 'member' ? 0.12 : 0.07} strokeLinecap="round" />
      })}
      {v === 'iso' && <title>SVG 투영 표현 · {COMPARISON_NOTE}</title>}
    </svg>
  )
}

export function runSummary(r: Run | undefined): string {
  if (!r) return '계산 대기'
  if (r.outcome === 'invalid') return '계산 불가 (입력 오류)'
  if (r.outcome === 'unstable') return '계산 불가 (기구 불안정)'
  return `최대 처짐 ${r.peak!.toFixed(2)} (x=${r.location}) · 재료 ${r.material.toFixed(1)}m · 비교 전용`
}
