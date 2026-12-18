'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import StudentApp from './StudentApp'
import TeacherApp from './TeacherApp'
import { GROUPS } from './config'
import s from './Entry.module.css'

type Session = { role: 'teacher' | 'student'; cls: string; group: number }
const KEY = 'bt:session'

export default function TownApp() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)
  const [role, setRole] = useState<'teacher' | 'student'>('student')
  const [cls, setCls] = useState('')
  const [group, setGroup] = useState(1)

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY)
      if (raw) setSession(JSON.parse(raw) as Session)
    } catch { /* 저장된 입장 정보 없음 */ }
    setReady(true)
  }, [])

  const enter = () => {
    const next: Session = { role, cls: cls.trim().toUpperCase(), group }
    window.localStorage.setItem(KEY, JSON.stringify(next))
    setSession(next)
  }
  const leave = () => { window.localStorage.removeItem(KEY); setSession(null) }

  if (!ready) return <div className={s.page} role="status">불러오는 중…</div>
  if (session) {
    return (
      <div className={s.full}>
        {session.role === 'teacher'
          ? <TeacherApp mode="class" cls={session.cls} onExit={leave} />
          : <StudentApp mode="class" cls={session.cls} group={session.group} onExit={leave} />}
      </div>
    )
  }
  return (
    <main className={s.page}>
      <h1>다시 잇는 우리 마을 · BRIDGE TOWN</h1>
      <p className={s.story}>지난여름 폭우로 다리가 끊겼어요. 겨울이 된 지금도 주민들이 먼 길을 돌아가요. 누구의 이동을 어떻게 회복할까요?</p>
      <section className={`card ${s.form}`} aria-label="입장">
        <div className={s.row} role="radiogroup" aria-label="입장 역할">
          <button role="radio" aria-checked={role === 'student'} className={role === 'student' ? 'primary' : ''} onClick={() => setRole('student')}>학생 입장</button>
          <button role="radio" aria-checked={role === 'teacher'} className={role === 'teacher' ? 'primary' : ''} onClick={() => setRole('teacher')}>교사 입장</button>
        </div>
        <label>반 코드 (이름은 묻지 않아요)
          <input type="text" value={cls} onChange={e => setCls(e.target.value)} placeholder="예: 2-3" maxLength={12} />
        </label>
        {role === 'student' && (
          <label>모둠
            <select value={group} onChange={e => setGroup(Number(e.target.value))}>
              {GROUPS.map(g => <option key={g} value={g}>{g}모둠</option>)}
            </select>
          </label>
        )}
        <button className="primary" disabled={!cls.trim()} onClick={enter}>입장하기</button>
        <p className={s.note}>이 화면의 저장은 이 브라우저에만 남는 로컬 예시예요. 다른 기기에서 하는 실제 수업은 서버 저장소와 교사 인증을 연결한 뒤에 사용할 수 있어요.</p>
      </section>
      <div className={s.row}>
        <Link href="/demo-studio"><button>체험 입장 (자유 체험)</button></Link>
        <Link href="/guided-demo"><button>안내 따라 체험</button></Link>
      </div>
    </main>
  )
}
