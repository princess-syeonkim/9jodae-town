'use client'

import { ReactNode, useEffect, useRef, useState } from 'react'
import type { Lesson, Record6 } from '../shared/contract'
import { BRIDGE_FOR_LESSON, BRIDGE_POS, IMG, LESSONS, LESSON_IDS, MAP_RATIO, SITES, currentLesson, progressOf } from './config'
import s from './Village.module.css'

/** 그림이 없거나 깨지면 대체 표현으로 바꾼다(하이드레이션 전에 난 오류도 다시 확인). */
function SafeImg({ src, className, fallback, onFail }: { src: string; className?: string; fallback: ReactNode; onFail?: () => void }) {
  const [failed, setFailed] = useState(false)
  const ref = useRef<HTMLImageElement>(null)
  const fail = () => { setFailed(true); onFail?.() }
  useEffect(() => {
    const el = ref.current
    if (el && el.complete && el.naturalWidth === 0) fail()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])
  if (failed) return <>{fallback}</>
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={ref} src={src} alt="" className={className} draggable={false} decoding="async" onError={fail} />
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

/**
 * 배경에 그려진 건물은 회색 베일을 걷어 내는 방식으로, 표지판 공간(2·4차시)은 그림 채도로 진행 상태를 보여 준다.
 * 배경 그림이 없으면 단순한 집 그림으로 대신한다.
 */
function Art({ n, state, baseOk }: { n: Lesson; state: State; baseOk: boolean }) {
  const site = SITES[n]
  if (site.painted && baseOk) return <div className={s.veil} aria-hidden />
  return (
    <div className={s.token} aria-hidden>
      {site.art
        ? <SafeImg src={site.art} className={s.tokenImg} fallback={<House n={n} gray={state === 'todo'} />} />
        : <House n={n} gray={state === 'todo'} />}
    </div>
  )
}

function useCelebrate(animate: boolean, onDone: () => void) {
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (!animate) return
    const t = window.setTimeout(() => done.current(), 1550)
    return () => window.clearTimeout(t)
  }, [animate])
}

function Site({ n, state, isOpen, animate, guide, compact, baseOk, onDone, onOpen }: {
  n: Lesson; state: State; isOpen: boolean; animate: boolean; guide: boolean; compact?: boolean; baseOk: boolean
  onDone: () => void; onOpen?: (n: Lesson) => void
}) {
  useCelebrate(animate, onDone)
  const site = SITES[n]
  const info = LESSONS[n - 1]
  const label = state === 'done' ? '완료' : state === 'current' ? '진행 중' : isOpen ? '열림' : '잠김'
  return (
    <div className={s.site} style={{ left: `${site.left}%`, top: `${site.top}%`, width: `${site.w}%`, height: `${site.h}%` }}
      data-state={state} data-kind={site.painted && baseOk ? 'painted' : 'token'} data-anim={animate ? '1' : '0'} data-guide={guide ? '1' : '0'}>
      <Art n={n} state={state} baseOk={baseOk} />
      {!compact && (
        <div className={s.label}>
          <span className={s.num}>{n}</span> {info.place}
          <span className={s.status}>{state === 'done' ? '✓ ' : !isOpen ? '🔒 ' : ''}{label}</span>
        </div>
      )}
      <button className={s.hit} onClick={() => onOpen?.(n)} disabled={!onOpen || !isOpen} aria-label={`${n}차시 ${info.place} ${label}`} />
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
  const [baseOk, setBaseOk] = useState(true)
  return (
    <div className={s.stage}>
      <div className={s.map} style={{ aspectRatio: String(MAP_RATIO) }} data-compact={compact ? '1' : '0'}>
        <SafeImg src={IMG.base} className={s.base} onFail={() => setBaseOk(false)} fallback={<div className={s.baseFallback}><div className={s.river} /></div>} />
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
          const isDone = record.completed.includes(n)
          const state: State = isDone ? 'done' : n === cur ? 'current' : 'todo'
          return (
            <Site key={n} n={n} state={state} isOpen={open.includes(n)} compact={compact} baseOk={baseOk}
              animate={isDone && !celebrated.includes(n) && !!onCelebrated} guide={highlight === n}
              onDone={() => onCelebrated?.(n)} onOpen={onOpenLesson} />
          )
        })}
        {overlay}
      </div>
      {!compact && <div className={s.progress} role="status">차시 {done}/6 · 다리 {bridges}/2</div>}
    </div>
  )
}

export { BRIDGE_FOR_LESSON }
