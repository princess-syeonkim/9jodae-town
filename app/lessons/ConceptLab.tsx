'use client'

import { useState } from 'react'
import s from './lessons.module.css'

/* 개념 그림 전용. 계산 결과가 아니며 공용 계산(run)을 쓰지 않는다. */

function Arrow({ x1, y1, x2, y2, color }: { x1: number; y1: number; x2: number; y2: number; color: string }) {
  const a = Math.atan2(y2 - y1, x2 - x1)
  const h = 12
  return (
    <g stroke={color} fill={color} strokeWidth={4}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
      <path d={`M${x2} ${y2} L${x2 - h * Math.cos(a - 0.5)} ${y2 - h * Math.sin(a - 0.5)} L${x2 - h * Math.cos(a + 0.5)} ${y2 - h * Math.sin(a + 0.5)} Z`} />
    </g>
  )
}

/** 당기기(인장)와 누르기(압축): 화살표 방향과 글자를 함께 쓴다. */
export function PullPush() {
  const [mode, setMode] = useState<'pull' | 'push'>('pull')
  const pull = mode === 'pull'
  const len = pull ? 260 : 200
  const cx = 300
  return (
    <div className={s.stack}>
      <div className={s.row} role="radiogroup" aria-label="힘의 종류">
        <button type="button" role="radio" aria-checked={pull} className={`${s.chip} ${pull ? s.chipOn : ''}`} onClick={() => setMode('pull')}>당기기(인장)</button>
        <button type="button" role="radio" aria-checked={!pull} className={`${s.chip} ${!pull ? s.chipOn : ''}`} onClick={() => setMode('push')}>누르기(압축)</button>
      </div>
      <svg viewBox="0 0 600 150" className={s.svg} role="img" aria-label={pull ? '부재 양 끝을 바깥으로 당기는 개념 그림' : '부재 양 끝을 안으로 누르는 개념 그림'}>
        <rect x={cx - len / 2} y={62} width={len} height={26} rx={8} fill={pull ? '#68B7CD' : '#E9A83A'} style={{ transition: 'all .4s' }} />
        {pull ? (
          <>
            <Arrow x1={cx - len / 2 - 6} y1={75} x2={cx - len / 2 - 90} y2={75} color="#203C50" />
            <Arrow x1={cx + len / 2 + 6} y1={75} x2={cx + len / 2 + 90} y2={75} color="#203C50" />
          </>
        ) : (
          <>
            <Arrow x1={cx - len / 2 - 100} y1={75} x2={cx - len / 2 - 8} y2={75} color="#203C50" />
            <Arrow x1={cx + len / 2 + 100} y1={75} x2={cx + len / 2 + 8} y2={75} color="#203C50" />
          </>
        )}
        <text x={cx} y={124} textAnchor="middle" fontSize={22} fontWeight={800} fill="#203C50">{pull ? '인장 — 늘어나려 해요' : '압축 — 줄어들고 휘려 해요'}</text>
        <text x={12} y={24} fontSize={16} fill="#8c3328">개념 그림, 계산 아님</text>
      </svg>
    </div>
  )
}

/** 차량 위치에 따른 처짐 모양(개념). 가운데일수록 깊게 그리는 단순 그림. */
export function VehicleBend({ pos, onPos }: { pos: number; onPos: (v: number) => void }) {
  const L = 480
  const x0 = 60
  const t = pos / 12
  const dip = 46 * Math.sin(Math.PI * t)
  const pts = Array.from({ length: 25 }, (_, i) => {
    const u = i / 24
    const y = u <= t ? (t > 0 ? (u / t) : 0) : (t < 1 ? (1 - u) / (1 - t) : 0)
    return `${x0 + u * L},${80 + dip * y}`
  }).join(' ')
  return (
    <div className={s.stack}>
      <svg viewBox="0 0 600 170" className={s.svg} role="img" aria-label={`차량이 x=${pos}에 있을 때의 처짐 개념 그림`}>
        <text x={12} y={24} fontSize={16} fill="#8c3328">개념 그림, 계산 아님</text>
        <polyline points={pts} fill="none" stroke="#7a6a55" strokeWidth={10} strokeLinecap="round" />
        <path d={`M${x0} 90 l-12 18 h24 z`} fill="#203C50" />
        <path d={`M${x0 + L} 90 l-12 18 h24 z`} fill="none" stroke="#203C50" strokeWidth={3} />
        <g transform={`translate(${x0 + t * L} ${62 + dip})`}>
          <rect x={-26} y={-22} width={52} height={22} rx={6} fill="#E9A83A" />
          <circle cx={-14} cy={2} r={6} fill="#203C50" />
          <circle cx={14} cy={2} r={6} fill="#203C50" />
        </g>
        <path d="M40 150 Q300 132 560 150" fill="none" stroke="#68B7CD" strokeWidth={8} opacity={0.6} />
      </svg>
      <label className={s.label}>
        차량 위치 x={pos}
        <input type="range" min={0} max={12} step={1} value={pos} onChange={(e) => onPos(Number(e.target.value))} style={{ minHeight: 44 }} />
      </label>
    </div>
  )
}

type Shape = 'square' | 'triangle' | 'diagonal'
const SHAPE_TEXT: Record<Shape, string> = { square: '사각형', triangle: '삼각형', diagonal: '사각형+대각선' }

/**
 * 옆에서 밀기: 접합은 돌 수 있고 부재 길이는 그대로.
 * 사각형은 세로 부재가 기울어 평행사변형이 되고, 삼각형·대각선 보강은 길이가 고정돼 모양을 지킨다.
 */
export function Racking() {
  const [push, setPush] = useState(0)
  const side = 110
  const angle = (push / 100) * 0.6
  const shapes: Shape[] = ['square', 'triangle', 'diagonal']
  return (
    <div className={s.stack}>
      <svg viewBox="0 0 660 230" className={s.svg} role="img" aria-label="세 모양을 옆에서 민 개념 그림">
        <text x={12} y={24} fontSize={16} fill="#8c3328">개념 그림, 계산 아님 · 접합은 돌 수 있고 부재 길이는 변하지 않아요</text>
        {shapes.map((sh, k) => {
          const bx = 60 + k * 210
          const by = 190
          const moves = sh === 'square'
          const dx = moves ? side * Math.sin(angle) : 0
          const dy = moves ? side - side * Math.cos(angle) : 0
          const tl = { x: bx + dx, y: by - side + dy }
          const tr = { x: bx + side + dx, y: by - side + dy }
          const lines: [number, number, number, number][] =
            sh === 'triangle'
              ? [[bx, by, bx + side, by], [bx, by, bx + side / 2, by - side], [bx + side, by, bx + side / 2, by - side]]
              : [[bx, by, bx + side, by], [bx, by, tl.x, tl.y], [bx + side, by, tr.x, tr.y], [tl.x, tl.y, tr.x, tr.y]]
          if (sh === 'diagonal') lines.push([bx, by, tr.x, tr.y])
          const joints = sh === 'triangle' ? [[bx, by], [bx + side, by], [bx + side / 2, by - side]] : [[bx, by], [bx + side, by], [tl.x, tl.y], [tr.x, tr.y]]
          const pushAt = sh === 'triangle' ? { x: bx + side / 2, y: by - side } : tl
          return (
            <g key={sh}>
              {lines.map(([a, b, c, d], i) => <line key={i} x1={a} y1={b} x2={c} y2={d} stroke={sh === 'diagonal' && i === 4 ? '#CE6251' : '#22675B'} strokeWidth={8} strokeLinecap="round" />)}
              {joints.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={8} fill="#fff" stroke="#203C50" strokeWidth={3} />)}
              {push > 0 && <Arrow x1={pushAt.x - 70} y1={pushAt.y} x2={pushAt.x - 12} y2={pushAt.y} color="#E9A83A" />}
              <line x1={bx - 16} y1={by + 8} x2={bx + side + 16} y2={by + 8} stroke="#7a6a55" strokeWidth={4} />
              <text x={bx + side / 2} y={by + 30} textAnchor="middle" fontSize={18} fontWeight={800} fill="#203C50">{SHAPE_TEXT[sh]}{push > 30 ? (moves ? ' · 기울어짐' : ' · 모양 유지') : ''}</text>
            </g>
          )
        })}
      </svg>
      <label className={s.label}>
        옆에서 미는 힘
        <input type="range" min={0} max={100} value={push} onChange={(e) => setPush(Number(e.target.value))} style={{ minHeight: 44 }} />
      </label>
    </div>
  )
}
