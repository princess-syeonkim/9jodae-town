'use client'

import type { Design, Run } from '../shared/contract'
import s from './lessons.module.css'
import { CELL, PAD, VIEW_H, VIEW_W, toX, toY } from './GridEditor'
import { GRID_W, comparable, downward, isRoadEdge, parseId, runLabel } from './model'

type Props = {
  design: Design
  run?: Run
  /** 같은 축척 비교용 최대 처짐. 없으면 이 결과만으로 맞춘다. */
  scale?: number
  showNumbers?: boolean
  pick?: number | null
  onPick?: (x: number) => void
  label: string
  small?: boolean
}

const BEND = CELL * 0.9

export default function DesignView({ design, run, scale, showNumbers, pick, onPick, label, small }: Props) {
  const ok = comparable(run)
  const prof = ok ? downward(run!.profile) : []
  const max = scale && scale > 0 ? scale : Math.max(0, ...prof.map(Math.abs))
  const bent = prof.length > 1 && max > 0
    ? prof.map((v, i) => `${toX((i / (prof.length - 1)) * GRID_W)},${toY(0) + (v / max) * BEND}`).join(' ')
    : ''
  return (
    <figure style={{ margin: 0, minWidth: 0 }}>
      <svg
        className={`${s.svg} ${small ? s.svgSmall : ''}`}
        viewBox={`0 0 ${VIEW_W} ${VIEW_H + (bent ? BEND : 0)}`}
        role={onPick ? 'group' : 'img'}
        aria-label={label}
        onPointerDown={(e) => {
          if (!onPick) return
          const m = e.currentTarget.getScreenCTM()
          if (!m) return
          const vx = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()).x
          const x = Math.round((vx - PAD) / CELL)
          if (x >= 0 && x <= GRID_W) onPick(x)
        }}
        style={{ cursor: onPick ? 'crosshair' : undefined }}
      >
        <rect x={toX(0) - 14} y={toY(0) + 6} width={GRID_W * CELL + 28} height={16} rx={6} fill="#68B7CD" opacity={0.35} />
        {design.edges.map((e) => {
          const a = parseId(e.a)
          const b = parseId(e.b)
          if (!a || !b) return null
          return <line key={`${e.a}|${e.b}`} x1={toX(a.x)} y1={toY(a.y)} x2={toX(b.x)} y2={toY(b.y)} stroke={isRoadEdge(e) ? '#7a6a55' : design.color || '#22675B'} strokeWidth={isRoadEdge(e) ? 9 : 6} strokeLinecap="round" />
        })}
        {design.nodes.map((n) => (
          <circle key={n.id} cx={toX(n.x)} cy={toY(n.y)} r={8} fill={design.ties.includes(n.id) ? '#E9A83A' : '#203C50'} />
        ))}
        {bent && <polyline points={bent} fill="none" stroke="#CE6251" strokeWidth={4} strokeDasharray="10 6" />}
        {showNumbers && ok && run!.location !== null && (
          <g>
            <line x1={toX(run!.location!)} y1={PAD / 2} x2={toX(run!.location!)} y2={VIEW_H + BEND - 6} stroke="#CE6251" strokeWidth={2} />
            <text x={toX(run!.location!) + 6} y={PAD} fontSize={22} fill="#8c3328">계산 최대 처짐</text>
          </g>
        )}
        {pick !== null && pick !== undefined && (
          <g>
            <line x1={toX(pick)} y1={PAD / 2} x2={toX(pick)} y2={VIEW_H - PAD / 2} stroke="#E9A83A" strokeWidth={4} />
            <circle cx={toX(pick)} cy={toY(0)} r={16} fill="none" stroke="#E9A83A" strokeWidth={5} />
          </g>
        )}
      </svg>
      <figcaption className={s.muted}>
        {run ? (
          <>
            <span className={`${s.tag} ${ok ? '' : s.tagWarn}`}>{runLabel(run)}</span>
            {!ok && ' 부재가 제대로 이어졌는지 먼저 확인해요. 비교 수치는 보여 주지 않아요.'}
            {ok && showNumbers && ` 최대 처짐 ${run.peak ?? '—'} · 위치 x=${run.location ?? '—'} · 재료 ${run.material}`}
            {ok && bent && ' 붉은 점선은 처진 모양(같은 배율)이에요.'}
          </>
        ) : (
          <span className={s.tag}>미실험</span>
        )}
      </figcaption>
    </figure>
  )
}
