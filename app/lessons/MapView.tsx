'use client'

import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { Record6 } from '../shared/contract'
import s from './lessons.module.css'
import { clamp01 } from './model'

type Mark = Record6['marks'][number]
type Props = {
  phase: 'before' | 'after'
  marks: Mark[]
  selected?: number | null
  onTap?: (x: number, y: number) => void
  onSelect?: (i: number) => void
  onMove?: (i: number, x: number, y: number) => void
  label: string
  /** 읽기 전용 기록판처럼 다른 기록과 함께 보일 때 작게 그린다. */
  small?: boolean
}

const W = 1000
const H = 560

/** 가상 마을. 좌표는 좌상단 원점 0~1(지도 폭·높이 비율). */
const SITES = [
  { name: '집', x: 0.16, y: 0.62, color: '#E9A83A' },
  { name: '공장', x: 0.2, y: 0.24, color: '#7a6a55' },
  { name: '학교', x: 0.78, y: 0.28, color: '#68B7CD' },
  { name: '병원', x: 0.84, y: 0.7, color: '#CE6251' },
  { name: '시장', x: 0.66, y: 0.82, color: '#22675B' },
]

function Building({ name, x, y, color }: (typeof SITES)[number]) {
  const cx = x * W
  const cy = y * H
  return (
    <g>
      <ellipse cx={cx} cy={cy + 26} rx={46} ry={10} fill="#203C50" opacity={0.12} />
      <rect x={cx - 38} y={cy - 20} width={76} height={44} rx={8} fill="#fffdf6" stroke={color} strokeWidth={4} />
      <path d={`M${cx - 46} ${cy - 18} L${cx} ${cy - 50} L${cx + 46} ${cy - 18} Z`} fill={color} />
      <path d={`M${cx - 40} ${cy - 22} L${cx} ${cy - 47} L${cx + 40} ${cy - 22}`} fill="none" stroke="#fff" strokeWidth={5} opacity={0.85} />
      <text x={cx} y={cy + 10} textAnchor="middle" fontSize={22} fontWeight={800} fill="#203C50">{name}</text>
    </g>
  )
}

export default function MapView({ phase, marks, selected, onTap, onSelect, onMove, label, small }: Props) {
  const ref = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<number | null>(null)
  const after = phase === 'after'

  const rel = (e: PointerEvent) => {
    // viewBox가 레터박스돼도 맞도록 SVG 변환 행렬로 좌표를 구한다.
    const m = ref.current!.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse())
    return { x: clamp01(p.x / W), y: clamp01(p.y / H) }
  }
  const onKey = (e: KeyboardEvent) => {
    if (selected === null || selected === undefined || !onMove) return
    const m = marks[selected]
    if (!m) return
    const d: Record<string, [number, number]> = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.02], ArrowDown: [0, 0.02] }
    if (!d[e.key]) return
    e.preventDefault()
    onMove(selected, m.x + d[e.key][0], m.y + d[e.key][1])
  }

  return (
    <svg
      ref={ref}
      className={small ? `${s.map} ${s.mapSmall}` : s.map}
      viewBox={`0 0 ${W} ${H}`}
      role="application"
      aria-label={`${label}. ${after ? '다리가 끊긴 뒤' : '다리가 끊기기 전'} 지도. 지도를 눌러 표시하고, 표시를 끌거나 방향키로 옮겨요.`}
      tabIndex={0}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        if (drag !== null || !onTap) return
        const p = rel(e)
        onTap(p.x, p.y)
      }}
      onPointerMove={(e) => {
        if (drag === null || !onMove) return
        const p = rel(e)
        onMove(drag, p.x, p.y)
      }}
      onPointerUp={() => setDrag(null)}
      onPointerLeave={() => setDrag(null)}
    >
      <rect width={W} height={H} fill="#f4f1e6" />
      {/* 눈 덮인 들판 */}
      <ellipse cx={180} cy={430} rx={200} ry={90} fill="#fffaf0" />
      <ellipse cx={830} cy={160} rx={190} ry={80} fill="#fffaf0" />
      {/* 하천 */}
      <path d={`M470 0 C 520 140, 430 260, 500 380 S 560 520, 520 ${H}`} fill="none" stroke="#68B7CD" strokeWidth={after ? 96 : 70} strokeLinecap="round" opacity={after ? 0.95 : 0.85} />
      {/* 기본 길 */}
      <path d="M160 330 L160 260 L420 260" fill="none" stroke="#c9b99a" strokeWidth={16} strokeLinecap="round" />
      <path d="M200 135 L200 260 L420 260" fill="none" stroke="#c9b99a" strokeWidth={16} strokeLinecap="round" />
      <path d="M580 260 L780 260 L780 160" fill="none" stroke="#c9b99a" strokeWidth={16} strokeLinecap="round" />
      <path d="M580 260 L660 260 L660 460 L840 460 L840 395" fill="none" stroke="#c9b99a" strokeWidth={16} strokeLinecap="round" />
      {/* 마을 다리 */}
      {after ? (
        <g>
          <path d="M420 260 L466 260" stroke="#c9b99a" strokeWidth={16} />
          <path d="M534 260 L580 260" stroke="#c9b99a" strokeWidth={16} />
          <path d="M470 246 l14 14 l-10 10 l16 12" stroke="#CE6251" strokeWidth={6} fill="none" />
          <path d="M530 246 l-14 14 l10 10 l-16 12" stroke="#CE6251" strokeWidth={6} fill="none" />
          <g stroke="#CE6251" strokeWidth={9} strokeLinecap="round">
            <line x1={480} y1={210} x2={520} y2={250} />
            <line x1={520} y1={210} x2={480} y2={250} />
          </g>
          {/* 먼 우회로 */}
          <path d="M200 135 L200 60 L700 60 L780 160" fill="none" stroke="#CE6251" strokeWidth={8} strokeDasharray="18 12" strokeLinecap="round" />
          <rect x={470} y={44} width={70} height={32} rx={6} fill="#a89a82" />
        </g>
      ) : (
        <g>
          <rect x={410} y={244} width={180} height={32} rx={8} fill="#b08a5a" />
          <path d="M414 244 Q500 200 586 244" fill="none" stroke="#7a5a35" strokeWidth={6} />
        </g>
      )}
      {SITES.map((b) => <Building key={b.name} {...b} />)}
      <g>
        <rect x={16} y={16} width={after ? 300 : 236} height={40} rx={10} fill="#fff" opacity={0.92} />
        <text x={30} y={43} fontSize={22} fontWeight={800} fill={after ? '#8c3328' : '#22675B'}>
          {after ? '폭우 뒤 · 다리 끊김(가상)' : '폭우 전 · 다리 있음(가상)'}
        </text>
      </g>
      {marks.map((m, i) => (
        <g
          key={i}
          transform={`translate(${m.x * W} ${m.y * H})`}
          onPointerDown={(e) => {
            if (!onSelect) return
            e.stopPropagation()
            onSelect(i)
            if (onMove) {
              ;(e.currentTarget.ownerSVGElement ?? e.currentTarget).setPointerCapture?.(e.pointerId)
              setDrag(i)
            }
          }}
          style={{ cursor: onMove ? 'grab' : undefined }}
        >
          <circle r={26} fill="transparent" />
          <path d="M0 0 C -16 -20, -16 -40, 0 -42 C 16 -40, 16 -20, 0 0 Z" fill={selected === i ? '#E9A83A' : '#CE6251'} stroke="#fff" strokeWidth={3} />
          <text y={-22} textAnchor="middle" fontSize={18} fontWeight={800} fill="#fff">{i + 1}</text>
        </g>
      ))}
    </svg>
  )
}
