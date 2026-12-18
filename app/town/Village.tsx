'use client'

import { ReactNode, useEffect, useState } from 'react'
import type { Lesson, Record6 } from '../shared/contract'
import { BRIDGE_FOR_LESSON, BRIDGE_POS, BUILDING_POS, IMG, LESSONS, LESSON_IDS, MAP_RATIO, currentLesson, progressOf } from './config'
import s from './Village.module.css'

function SafeImg({ src, className, fallback }: { src: string; className?: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <>{fallback}</>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={className} draggable={false} onError={() => setFailed(true)} />
}

const ROOFS = ['#ce6251', '#e9a83a', '#22675b', '#ce6251', '#8a6a46', '#68b7cd']

function House({ n, gray }: { n: Lesson; gray: boolean }) {
  const wall = gray ? '#e3e0d6' : '#f3dcae'
  const roof = gray ? '#c7c4bb' : ROOFS[n - 1]
  const win = gray ? '#d6d3ca' : '#ffd166'
  return (
    <svg viewBox="0 0 100 100" className={s.houseSvg} aria-hidden>
      <rect x="18" y="46" width="64" height="40" rx="3" fill={wall} stroke={gray ? '#b9b6ad' : '#8a6a46'} strokeWidth="2" />
      <polygon points="10,50 50,18 90,50" fill={roof} stroke={gray ? '#b9b6ad' : '#8a6a46'} strokeWidth="2" />
      <rect x="28" y="58" width="14" height="14" rx="2" fill={win} />
      <rect x="58" y="58" width="14" height="14" rx="2" fill={win} />
      <rect x="44" y="68" width="12" height="18" rx="2" fill={gray ? '#cfccc2' : '#8a6a46'} />
    </svg>
  )
}

type State = 'todo' | 'current' | 'done'

function Building({ n, state, animate, onDone }: { n: Lesson; state: State; animate: boolean; onDone: () => void }) {
  useEffect(() => {
    if (!animate) return
    const t = window.setTimeout(onDone, 1550)
    return () => window.clearTimeout(t)
  }, [animate, onDone])
  const colorClass = animate ? s.fillAnim : state === 'done' ? s.fillFull : state === 'current' ? s.fillPartial : s.fillNone
  const src = IMG.building(n)
  return (
    <div className={s.art} aria-hidden>
      <div className={s.layer}><SafeImg src={src} className={`${s.artImg} ${s.gray}`} fallback={<House n={n} gray />} /></div>
      <div className={`${s.layer} ${colorClass}`}><SafeImg src={src} className={s.artImg} fallback={<House n={n} gray={false} />} /></div>
    </div>
  )
}

export type VillageProps = {
  record: Record6
  open: Lesson[]
  celebrated: Lesson[]
  onCelebrated?: (n: Lesson) => void
  onOpenLesson?: (n: Lesson) => void
  onOpenBridge?: (which: 'top' | 'bottom') => void
  compact?: boolean
  highlight?: Lesson | null
  overlay?: ReactNode
}

export default function Village({ record, open, celebrated, onCelebrated, onOpenLesson, onOpenBridge, compact, highlight, overlay }: VillageProps) {
  const cur = currentLesson(record, open)
  const { done, bridges } = progressOf(record)
  return (
    <div className={s.stage}>
      <div className={s.map} style={{ aspectRatio: String(MAP_RATIO) }} data-compact={compact ? '1' : '0'}>
        <SafeImg src={IMG.base} className={s.base} fallback={<div className={s.baseFallback}><div className={s.river} /></div>} />
        <div className={s.snow} aria-hidden>{Array.from({ length: compact ? 0 : 16 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.7) % 6}s`, animationDuration: `${7 + (i % 5)}s` }} />)}</div>

        {(['top', 'bottom'] as const).map(w => {
          const lesson = w === 'top' ? 4 : 5
          const installed = record.completed.includes(lesson as Lesson)
          const y = BRIDGE_POS[w].y
          return installed ? (
            <button key={w} className={s.bridge} style={{ top: `${y}%` }} onClick={() => onOpenBridge?.(w)} disabled={!onOpenBridge} aria-label={`${w === 'top' ? '상단' : '하단'} 교량 보기 (${lesson}차시 제출)`}>
              <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden><rect x="0" y="12" width="100" height="6" fill="#c9b08a" stroke="#8a6a46" /><path d="M5 12 L25 2 L50 12 L75 2 L95 12" fill="none" stroke="#22675b" strokeWidth="2.5" /></svg>
              {!compact && <span className={s.bridgeTag}>{w === 'top' ? '상단' : '하단'} 다리</span>}
            </button>
          ) : (
            <div key={w} className={s.bridgeSlot} style={{ top: `${y}%` }} aria-hidden />
          )
        })}

        {LESSON_IDS.map(n => {
          const done = record.completed.includes(n)
          const state: State = done ? 'done' : n === cur ? 'current' : 'todo'
          const isOpen = open.includes(n)
          const pos = BUILDING_POS[n]
          const info = LESSONS[n - 1]
          const animate = done && !celebrated.includes(n) && !!onCelebrated
          const label = done ? '완료' : n === cur ? '진행 중' : isOpen ? '열림' : '잠김'
          return (
            <div key={n} className={s.site} style={{ left: `${pos.x}%`, top: `${pos.y}%` }} data-state={state} data-guide={highlight === n ? '1' : '0'}>
              <Building n={n} state={state} animate={animate} onDone={() => onCelebrated?.(n)} />
              {!compact && (
                <div className={s.label}>
                  <span className={s.num}>{n}</span> {info.place}
                  <span className={s.status}>{done ? '✓ ' : ''}{label}</span>
                </div>
              )}
              <button className={s.hit} onClick={() => onOpenLesson?.(n)} disabled={!onOpenLesson || !isOpen}
                aria-label={`${n}차시 ${info.place} ${label}`} />
            </div>
          )
        })}
        {overlay}
      </div>
      {!compact && <div className={s.progress} role="status">차시 {done}/6 · 다리 {bridges}/2</div>}
    </div>
  )
}

export { BRIDGE_FOR_LESSON }
