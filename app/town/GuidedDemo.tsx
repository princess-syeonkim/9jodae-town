'use client'

import { useState } from 'react'
import DemoStudio from './DemoStudio'
import s from './Entry.module.css'

const CHAPTERS = [
  { t: '1. 마을 둘러보기', h: '건물을 눌러 차시를 열어 보세요. 완료한 차시는 색이 채워져요.' },
  { t: '2. 5차시 다리 그리기', h: '5차시를 열고 부재를 추가해 보세요. 삼각형을 만들면 안정돼요.' },
  { t: '3. 예측 후 달려 보기', h: '차량을 고르고 먼저 예측을 쓴 뒤 실행해요.' },
  { t: '4. 해석과 한 가지만 고치기', h: '결과를 해석한 뒤 한 곳만 고쳐 같은 차량으로 다시 비교해요.' },
  { t: '5. 교사 화면', h: '오른쪽 교사 화면에서 모둠 현황과 타임라인을 확인해요.' },
  { t: '6. 마무리', h: '마을로 돌아가 색이 채워진 모습을 확인해요.' },
]

export default function GuidedDemo() {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const [role, setRole] = useState<'both' | 'student' | 'teacher'>('both')
  const c = CHAPTERS[i]
  return (
    <div style={{ height: '100dvh', display: 'grid', gridTemplateRows: 'auto 1fr' }}>
      <div className="card" role="region" aria-label="안내 토끼" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span aria-hidden>🐰</span>
        <strong>{c.t}</strong>
        {!paused && <span>{c.h}</span>}
        {paused && <span>일시정지됨</span>}
        <button disabled={i === 0} onClick={() => setI(i - 1)}>이전</button>
        <button disabled={i === CHAPTERS.length - 1} onClick={() => setI(i + 1)}>건너뛰기</button>
        <button onClick={() => setPaused(!paused)}>{paused ? '다시 시작' : '일시정지'}</button>
        <button onClick={() => setRole(role === 'both' ? 'student' : role === 'student' ? 'teacher' : 'both')}>보기 전환: {role === 'both' ? '둘 다' : role === 'student' ? '학생' : '교사'}</button>
        <a href="/bridge-town"><button>처음으로</button></a>
      </div>
      <div className={s.guidedBody}>{role === 'both' ? <DemoStudio /> : <DemoStudio role={role} />}</div>
    </div>
  )
}
