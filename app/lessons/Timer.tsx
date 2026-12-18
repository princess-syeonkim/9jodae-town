'use client'

import { useEffect, useState } from 'react'
import s from './lessons.module.css'

const fmt = (sec: number) => {
  const a = Math.abs(sec)
  return `${sec < 0 ? '+' : ''}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`
}

/** 단계 시간 안내용 타이머. 시간이 지나도 멈추지 않고 초과 시간을 보여 준다. */
export default function Timer({ minutes, label }: { minutes: number; label: string }) {
  const [left, setLeft] = useState(minutes * 60)
  const [running, setRunning] = useState(false)
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setLeft((v) => v - 1), 1000)
    return () => clearInterval(t)
  }, [running])
  return (
    <div className={s.tBlock} aria-label={`${label} 타이머`}>
      <h4>{label} · {minutes}분</h4>
      <div className={s.row}>
        <span className={`${s.timer} ${left < 0 ? s.timerOver : ''}`} role="timer" aria-live="off">{fmt(left)}</span>
        {left < 0 && <span className={s.muted}>시간 초과</span>}
      </div>
      <div className={s.row}>
        <button type="button" className={s.btn} onClick={() => setRunning((r) => !r)}>{running ? '멈춤' : '시작'}</button>
        <button type="button" className={s.btn} onClick={() => { setRunning(false); setLeft(minutes * 60) }}>다시</button>
      </div>
    </div>
  )
}
