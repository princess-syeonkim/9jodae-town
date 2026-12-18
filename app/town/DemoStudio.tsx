'use client'

import { useEffect, useState } from 'react'
import { browserStore } from '../shared/store'
import { DEMO_CLASS, seedDemo } from './demo'
import StudentApp from './StudentApp'
import TeacherApp from './TeacherApp'
import s from './Entry.module.css'

export default function DemoStudio({ role }: { role?: 'student' | 'teacher' } = {}) {
  const [ready, setReady] = useState(false)
  const [group, setGroup] = useState(8)
  useEffect(() => { const st = browserStore(); if (st) seedDemo(st); setReady(true) }, [])
  if (!ready) return <div className={s.page} role="status">데모 준비 중…</div>
  const student = <StudentApp mode="free" cls={DEMO_CLASS} group={group} />
  const teacher = <TeacherApp mode="free" cls={DEMO_CLASS} virtual />
  if (role === 'student') return <div className={s.full}>{student}</div>
  if (role === 'teacher') return <div className={s.full}>{teacher}</div>
  return (
    <div className={s.split}>
      <div style={{ display: 'grid', gridTemplateRows: 'auto minmax(0, 1fr)', minHeight: 0 }}>
        <label style={{ display: 'block', padding: 4 }}>학생 모둠
          <select value={group} onChange={e => setGroup(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map(g => <option key={g} value={g}>{g}모둠{g === 8 ? ' (발표용)' : ''}</option>)}
          </select>
        </label>
        <div style={{ minHeight: 0, position: 'relative' }}><div style={{ position: 'absolute', inset: 0 }}>{student}</div></div>
      </div>
      <div>{teacher}</div>
    </div>
  )
}
