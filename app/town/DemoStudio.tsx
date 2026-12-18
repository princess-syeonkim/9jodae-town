'use client'

import { useEffect, useState } from 'react'
import { browserStore } from '../shared/store'
import { DEMO_CLASS, resetDemo, seedDemo } from './demo'
import StudentApp from './StudentApp'
import TeacherApp from './TeacherApp'
import s from './Entry.module.css'

export default function DemoStudio({ role }: { role?: 'student' | 'teacher' } = {}) {
  const [ready, setReady] = useState(false)
  const [group, setGroup] = useState(8)
  const [gen, setGen] = useState(0)
  useEffect(() => { const st = browserStore(); if (st) { seedDemo(st); st.close() } setReady(true) }, [])
  if (!ready) return <div className={s.page} role="status">데모 준비 중…</div>
  const reset = () => {
    const st = browserStore()
    if (st) { resetDemo(st); st.close() }
    // 수업 모듈의 단계 위치(세션 저장소)도 처음으로 되돌린다.
    try {
      const ss = window.sessionStorage
      for (const k of Object.keys(ss)) if (k.startsWith('lessons:')) ss.removeItem(k)
    } catch { /* 세션 저장소를 못 쓰면 단계 위치만 남는다 */ }
    setGen(n => n + 1)
  }
  const student = <StudentApp key={`s${gen}`} mode="free" cls={DEMO_CLASS} group={group} />
  const teacher = <TeacherApp key={`t${gen}`} mode="free" cls={DEMO_CLASS} virtual />
  if (role === 'student') return <div className={s.full}>{student}</div>
  if (role === 'teacher') return <div className={s.full}>{teacher}</div>
  return (
    <div className={s.split}>
      <div style={{ display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 4 }}>
          <label>학생 모둠{' '}
            <select value={group} onChange={e => setGroup(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map(g => <option key={g} value={g}>{g}모둠{g === 8 ? ' (발표용)' : ''}</option>)}
            </select>
          </label>
          <button onClick={reset} title="이 브라우저의 데모 학급 기록만 처음 상태로 되돌려요">데모 처음 상태로</button>
        </div>
        <div style={{ minHeight: 0, position: 'relative' }}><div style={{ position: 'absolute', inset: 0 }}>{student}</div></div>
      </div>
      <div>{teacher}</div>
    </div>
  )
}
