'use client'

import type { Design } from '../shared/contract'
import { DECK_XS } from '../shared/config'
import { GRID_H, GRID_W } from '../shared/defaults'
import { DEFAULT_MEMBER, DEFAULT_ROAD, safeColor } from './flow'
import { isDeckId, isRoadKey, keyOfEdge, looseNodes } from './model'

export type Marks = { added?: string[]; removed?: string[]; hot?: string[] }

type Seg = { key: string; a: { x: number; y: number }; b: { x: number; y: number } }
function segments(d: Design): Seg[] {
  const pos = new Map<string, { x: number; y: number }>()
  for (const n of d.nodes) if (!pos.has(n.id)) pos.set(n.id, n)
  const out: Seg[] = []
  const seen = new Set<string>()
  for (const e of d.edges) {
    const a = pos.get(e.a), b = pos.get(e.b)
    const k = keyOfEdge(e)
    if (!a || !b || seen.has(k)) continue
    seen.add(k)
    out.push({ key: k, a, b })
  }
  return out
}

const LAST = DECK_XS[DECK_XS.length - 1]

/** 지지점 그림: 왼쪽은 고정(핀), 오른쪽은 이동(롤러). 색 외에 모양으로도 구분한다. */
export function Supports({ size = 1 }: { size?: number }) {
  const h = 0.55 * size
  return (
    <g aria-hidden="true">
      <path d={`M0 0 L${-h * 0.6} ${h} L${h * 0.6} ${h} Z`} fill="#8a6a46" stroke="#5d4630" strokeWidth={0.04} />
      <line x1={-h * 0.8} x2={h * 0.8} y1={h + 0.04} y2={h + 0.04} stroke="#5d4630" strokeWidth={0.06} />
      <path d={`M${LAST} 0 L${LAST - h * 0.6} ${h * 0.75} L${LAST + h * 0.6} ${h * 0.75} Z`} fill="#8a6a46" stroke="#5d4630" strokeWidth={0.04} />
      <circle cx={LAST - h * 0.32} cy={h * 0.88} r={h * 0.13} fill="#5d4630" />
      <circle cx={LAST + h * 0.32} cy={h * 0.88} r={h * 0.13} fill="#5d4630" />
    </g>
  )
}

/** 강과 양쪽 둑(교대). 이미지 파일 없이 SVG로만 그린다. */
export function Banks({ deep = 1.6 }: { deep?: number }) {
  return (
    <g aria-hidden="true">
      <rect x={-0.05} y={0.35} width={LAST + 0.1} height={deep} fill="#68b7cd" opacity={0.85} />
      <path d={`M0.3 ${0.75} q1.5 -0.16 3 0 t3 0 t3 0 t2.4 0`} fill="none" stroke="#e8f6fa" strokeWidth={0.05} opacity={0.8} />
      <path d={`M-3 0 H0 L0.25 ${deep + 0.35} H-3 Z`} fill="#c9b08a" />
      <path d={`M${LAST} 0 H${LAST + 3} V${deep + 0.35} H${LAST - 0.25} Z`} fill="#c9b08a" />
      <path d="M-3 0 H0.02" stroke="#fffdf6" strokeWidth={0.16} strokeLinecap="round" />
      <path d={`M${LAST - 0.02} 0 H${LAST + 3}`} stroke="#fffdf6" strokeWidth={0.16} strokeLinecap="round" />
    </g>
  )
}

/**
 * 정적인 옆면 도면. 모둠 비교판 썸네일·전후 비교·입체 보기 대체 화면에 쓴다.
 * ghost를 주면 지운 부재(ghost에만 있음)를 벽돌색 점선과 −로, 더한 부재를 초록 굵은 선과 +로 표시한다.
 */
export function DesignSvg({ design, ghost, memberColor, roadColor, title, compact, marks, pick, picks, className }: {
  design: Design
  ghost?: Design | null
  memberColor?: string
  roadColor?: string
  title: string
  compact?: boolean
  marks?: Marks
  pick?: number | null
  /** 최대 처짐과 같은 위치가 여럿이면 모두 표시한다. */
  picks?: number[]
  className?: string
}) {
  const mc = safeColor(memberColor ?? design.color, DEFAULT_MEMBER)
  const rc = safeColor(roadColor, DEFAULT_ROAD)
  const segs = segments(design)
  const keys = new Set(segs.map((g) => g.key))
  const gone = ghost ? segments(ghost).filter((g) => !keys.has(g.key)) : []
  const ghostKeys = ghost ? new Set(segments(ghost).map((g) => g.key)) : null
  const added = new Set(marks?.added ?? (ghostKeys ? segs.filter((g) => !ghostKeys.has(g.key)).map((g) => g.key) : []))
  const removed = new Set(marks?.removed ?? [])
  const hot = new Set(marks?.hot ?? [])
  const loose = new Set(looseNodes(design))
  const ties = new Set(design.ties)
  const pad = compact ? 0.6 : 1.1
  const vb = `${-pad} ${-(GRID_H + (compact ? 0.4 : 0.6))} ${GRID_W + pad * 2} ${GRID_H + (compact ? 0.4 : 0.6) + (compact ? 1.2 : 2.1)}`
  const sw = compact ? 0.16 : 0.12
  const mid = (g: Seg) => ({ x: (g.a.x + g.b.x) / 2, y: -(g.a.y + g.b.y) / 2 })
  return (
    <svg className={className} viewBox={vb} role="img" aria-label={title} preserveAspectRatio="xMidYMid meet"
      data-members={segs.length} data-added={added.size} data-removed={gone.length}>
      <title>{title}</title>
      <Banks deep={compact ? 0.9 : 1.6} />
      {!compact ? (
        <g aria-hidden="true">
          {Array.from({ length: GRID_W + 1 }, (_, x) => Array.from({ length: GRID_H }, (_, j) => (
            <circle key={`${x}_${j}`} cx={x} cy={-(j + 1)} r={0.045} fill="#c9b08a" />
          )))}
        </g>
      ) : null}
      {[...(pick !== undefined && pick !== null ? [pick] : []), ...(picks ?? [])].map((x, i) => (
        <rect key={`pick-${x}-${i}`} data-pick={x} x={x - 0.7} y={-GRID_H - 0.3} width={1.4} height={GRID_H + 0.9} rx={0.3} fill="rgba(233,168,58,.22)" stroke="#e9a83a" strokeWidth={compact ? 0.1 : 0.06} />
      ))}
      {gone.map((g) => (
        <g key={`gone-${g.key}`} data-removed-edge={g.key}>
          <line x1={g.a.x} y1={-g.a.y} x2={g.b.x} y2={-g.b.y} stroke="#ce6251" strokeWidth={sw} strokeDasharray="0.28 0.2" strokeLinecap="round" />
          {!compact ? <text x={mid(g).x} y={mid(g).y - 0.12} fontSize={0.5} fontWeight={700} textAnchor="middle" fill="#a8402f">−</text> : null}
        </g>
      ))}
      {segs.map((g) => {
        const road = isRoadKey(g.key)
        const isAdded = added.has(g.key) && !road
        const stroke = removed.has(g.key) ? '#ce6251' : hot.has(g.key) ? '#ce6251' : isAdded ? '#22675b' : road ? rc : mc
        return (
          <g key={g.key} data-edge={g.key}>
            {isAdded ? <line x1={g.a.x} y1={-g.a.y} x2={g.b.x} y2={-g.b.y} stroke="rgba(34,103,91,.25)" strokeWidth={sw * 3} strokeLinecap="round" /> : null}
            <line x1={g.a.x} y1={-g.a.y} x2={g.b.x} y2={-g.b.y} stroke={stroke}
              strokeWidth={road ? sw * 1.6 : isAdded ? sw * 1.3 : sw} strokeLinecap="round"
              strokeDasharray={removed.has(g.key) ? '0.28 0.2' : undefined} />
            {isAdded && !compact ? <text x={mid(g).x} y={mid(g).y - 0.14} fontSize={0.5} fontWeight={700} textAnchor="middle" fill="#174d44">+</text> : null}
          </g>
        )
      })}
      {design.nodes.map((n) => {
        if (isDeckId(n.id)) return <circle key={n.id} cx={n.x} cy={-n.y} r={compact ? 0.16 : 0.13} fill="#fffdf6" stroke={rc} strokeWidth={0.05} />
        return (
          <g key={n.id}>
            <circle cx={n.x} cy={-n.y} r={compact ? 0.13 : 0.1} fill={loose.has(n.id) ? '#ce6251' : '#fffdf6'} stroke="#5d4630" strokeWidth={0.04} />
            {ties.has(n.id) ? <circle cx={n.x} cy={-n.y} r={0.22} fill="none" stroke="#d9952b" strokeWidth={0.06} /> : null}
          </g>
        )
      })}
      <Supports size={compact ? 1.3 : 1} />
    </svg>
  )
}
