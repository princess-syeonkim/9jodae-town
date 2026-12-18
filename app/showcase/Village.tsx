'use client'

import { useEffect, useState } from 'react'
import type { Lesson, Record6 } from '../shared/contract'
import { ASSETS } from '../shared/assets'
import { DesignSvg } from '../bridge-studio/DesignSvg'
import { BRIDGE_POS, LESSONS, LESSON_IDS, SITES } from '../town/config'
import type { Install } from './model'
import s from './showcase.module.css'

export type Time = 'before' | 'now'

// 지도는 3:2라서 300×200 좌표계로 그리면 그림과 어긋나지 않는다.
// 설치한 다리는 5·6번 이름표보다 한 칸 아래, 강이 좁아지는 곳에 놓고 길과 구급차는 다리 그림의 바닥 높이에 맞춘다.
const BRIDGE_Y = BRIDGE_POS.bottom.y + 4
const ROAD_Y = ((BRIDGE_Y + 4.3) / 100) * 200
const HOSPITAL = { x: 276, y: ROAD_Y + 2 }
const START = { x: 60, y: ROAD_Y }

function useReducedMotion() {
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    const q = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduced(q.matches)
    on()
    q.addEventListener('change', on)
    return () => q.removeEventListener('change', on)
  }, [])
  return reduced
}

function Hospital() {
  return (
    <g transform={`translate(${HOSPITAL.x} ${HOSPITAL.y})`}>
      <ellipse cx="0" cy="10" rx="17" ry="3.2" fill="rgba(0,0,0,.28)" />
      <rect x="-14" y="-5" width="28" height="14" rx="1.5" fill="#fff9eb" stroke="#203c38" strokeWidth="1.1" />
      <path d="M-16-5 0-14 16-5z" fill="#207565" stroke="#203c38" strokeWidth="1.1" strokeLinejoin="round" />
      <rect x="-2.6" y="0" width="5.2" height="9" rx="0.8" fill="#9fd0e6" stroke="#203c38" strokeWidth="0.7" />
      <rect x="-11" y="-1.6" width="5" height="4" rx="0.6" fill="#9fd0e6" stroke="#203c38" strokeWidth="0.6" />
      <rect x="6" y="-1.6" width="5" height="4" rx="0.6" fill="#9fd0e6" stroke="#203c38" strokeWidth="0.6" />
      <circle cx="0" cy="-8.6" r="3.2" fill="#fff9eb" stroke="#203c38" strokeWidth="0.7" />
      <path d="M-0.8-10.6h1.6v1.2h1.2v1.6h-1.2v1.2h-1.6v-1.2h-1.2v-1.6h1.2z" fill="#a63f31" />
      <text x="0" y="-16.5" textAnchor="middle" fontSize="6.4" fontWeight="800" fill="#fff9eb" stroke="#203c38" strokeWidth="1.6" paintOrder="stroke">병원</text>
    </g>
  )
}

function Ambulance({ still }: { still: boolean }) {
  const body = (
    <g>
      <rect x="-7" y="-4.5" width="14" height="7" rx="1.6" fill="#fff" stroke="#203c38" strokeWidth="0.9" />
      <rect x="2" y="-3.5" width="4" height="3" rx="0.6" fill="#9fd0e6" />
      <path d="M-4-2.8h1.6v1.2h1.2v1.6h-1.2v1.2h-1.6v-1.2h-1.2v-1.6h1.2z" fill="#a63f31" transform="translate(0 0.6)" />
      <rect x="-1" y="-6" width="3" height="1.6" rx="0.5" fill="#a63f31" />
      <circle cx="-4" cy="2.8" r="1.5" fill="#203c38" /><circle cx="4" cy="2.8" r="1.5" fill="#203c38" />
    </g>
  )
  if (still) return <g transform={`translate(${HOSPITAL.x - 20} ${ROAD_Y})`}>{body}</g>
  return (
    <g>
      <animateMotion dur="5s" begin="0.6s" repeatCount="1" fill="freeze" path={`M ${START.x} ${ROAD_Y} L ${HOSPITAL.x - 20} ${ROAD_Y}`} />
      {body}
    </g>
  )
}

/** 지도 위의 병원과 길(road), 구급차(vehicle). 다리가 놓였다는 실험 근거가 있을 때만 길이 이어지고, 구급차는 다리 그림 위로 지나간다. */
function Route({ time, install, reduced, layer }: { time: Time; install: Install; reduced: boolean; layer: 'road' | 'vehicle' }) {
  const state = time === 'before' ? 'cut' : install.state === 'installed' ? 'open' : install.state === 'preview' ? 'preview' : 'cut'
  // 현재 장면에서 아직 다리가 없으면 같은 자리의 '다리 자리' 표지가 이 안내를 함께 보여 준다(글자끼리 겹치지 않도록).
  const noteInSlot = time === 'now' && install.state === 'none'
  return (
    <svg className={s.route} viewBox="0 0 300 200" preserveAspectRatio="xMidYMid meet" aria-hidden data-state={state}>
      {layer === 'road' && (
        <>
          <line x1={START.x} y1={ROAD_Y} x2={HOSPITAL.x - 18} y2={ROAD_Y} className={s.routeLine} data-state={state} />
          {state !== 'open' && !noteInSlot && <text x="150" y={ROAD_Y - 10} textAnchor="middle" className={s.routeNote}>{state === 'preview' ? '검토 중' : '길이 끊겼어요'}</text>}
          <Hospital />
        </>
      )}
      {layer === 'vehicle' && state === 'open' && <Ambulance still={reduced} />}
    </svg>
  )
}

type Props = {
  record: Record6
  time: Time
  onTime: (t: Time) => void
  install: Install
  /** 시작 버튼이 데려가는 곳. 마을에서 한 번 더 눈에 띄게 한다. */
  focus: Lesson
  banner: string
  onSite: (n: Lesson) => void
  onRecords: () => void
  onBridge: () => void
}

export default function Village({ record, time, onTime, install, focus, banner, onSite, onRecords, onBridge }: Props) {
  const reduced = useReducedMotion()
  const has5 = record.completed.includes(5)
  return (
    <div className={s.village}>
      <div className={s.vbg} style={{ backgroundImage: `url(${ASSETS.village})` }} aria-hidden />
      <div className={s.map} data-time={time}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.base} src={ASSETS.village} alt="다리가 끊긴 눈 덮인 마을 지도" draggable={false} />
        <div className={s.dusk} aria-hidden />
        <div className={s.snow} aria-hidden>{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i * 0.7) % 6}s`, animationDuration: `${7 + (i % 5)}s` }} />)}</div>

        <Route time={time} install={install} reduced={reduced} layer="road" />

        {time === 'now' && (['top', 'bottom'] as const).map(w => {
          const y = w === 'bottom' ? BRIDGE_Y : BRIDGE_POS[w].y
          if (w === 'bottom' && install.design && install.state !== 'none') {
            const done = install.state === 'installed'
            return (
              <button key={w} type="button" className={s.bridge} data-state={install.state} style={{ top: `${y}%` }} onClick={onBridge}
                aria-label={done ? '설치한 다리: 비교와 제안 보기' : '검토 중인 설계: 비교와 제안 보기'} title={install.reason}>
                <DesignSvg design={install.design} compact title={done ? '설치한 다리' : '검토 중인 설계'} />
                <span className={s.bridgeTag}>{done ? '5차시 · 설치 완료' : '검토 중 · 설계 미리보기'}</span>
              </button>
            )
          }
          return (
            <div key={w} className={s.bridgeSlot} style={{ top: `${y}%` }}>
              {w === 'bottom' ? <><b>길이 끊겼어요</b><span>다리 자리 · 공방에서 설계</span></> : '다리 자리'}
            </div>
          )
        })}

        {LESSON_IDS.map(n => {
          const site = SITES[n]
          const done = record.completed.includes(n)
          const here = n === focus && time === 'now'
          const info = LESSONS[n - 1]
          const state = done ? 'done' : here ? 'current' : 'todo'
          return (
            <div key={n} className={s.site} data-state={state} data-focus={here ? '1' : '0'} data-kind={site.painted ? 'painted' : 'token'}
              style={{ left: `${site.left}%`, top: `${site.top}%`, width: `${site.w}%`, height: `${site.h}%` }}>
              {!site.painted && site.art && <div className={s.token}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={site.art} alt="" /></div>}
              <div className={s.lights} aria-hidden><i /><i /></div>
              <button type="button" className={s.hit} onClick={() => onSite(n)} aria-label={`${n}차시 ${info.place}${done ? ' · 완료' : here ? ' · 지금 할 곳' : ''}`} title={`${n}차시 ${info.place}`} />
              <div className={s.sign}><span className={s.num}>{n}</span>{info.place}<span className={s.state}>{done ? '✓' : here ? '지금' : ''}</span></div>
            </div>
          )
        })}

        <Route time={time} install={install} reduced={reduced} layer="vehicle" />

        {time === 'now' ? (
          <aside className={s.banner} aria-label="오늘의 임무">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ASSETS.helper.idle} alt="" />
            <p>{banner}</p>
          </aside>
        ) : <div className={s.timeBadge}>폭우로 다리가 끊긴 날</div>}
      </div>

      <div className={s.toggle}>
        <div className={s.seg} role="group" aria-label="마을 시간">
          <button type="button" aria-pressed={time === 'before'} onClick={() => onTime('before')}>피해 당시</button>
          <button type="button" aria-pressed={time === 'now'} onClick={() => onTime('now')}>{has5 ? '우리 모둠 제안' : '현재'}</button>
        </div>
      </div>
      {has5 && <button type="button" className={s.recBtn} onClick={onRecords}>탐구 기록 보기</button>}
    </div>
  )
}
