'use client'

import { useState } from 'react'
import DemoStudio from './DemoStudio'
import { DEMO_CLASS, PRESENTATION_GROUP, guideStatus } from './demo'
import { useGroupEntry } from './hooks'
import s from './Entry.module.css'

const CHAPTERS = [
  { t: '1. 마을 둘러보기', h: '건물을 눌러 차시를 열어 보세요. 완료한 차시는 색이 채워져요.' },
  { t: '2. 5차시 도면 이어 고치기', h: '5차시 교량 공방을 열면 4차시 마지막 도면을 이어받아요. 끊어진 삼각형을 이어 보세요.' },
  { t: '3. 예측 후 구급차 실험', h: '모둠이 2차시에 정한 차량으로, 먼저 예측을 쓴 뒤 실험해요.' },
  { t: '4. 해석·구조대 질문·한 곳만 고치기', h: '결과를 해석하고 구조대 질문에 판단을 남긴 뒤, 한 곳만 고쳐 같은 차량으로 다시 비교해요.' },
  { t: '5. 교사 화면', h: '오른쪽 교사 화면에서 개입 신호와 AI 판단 기록을 확인해요.' },
  { t: '6. 마무리', h: '5차시를 제출하고 6차시 마을 회의장에서 최초·최종 결과로 제안서를 써요.' },
]

export default function GuidedDemo() {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const [role, setRole] = useState<'both' | 'student' | 'teacher'>('both')
  // 발표용 모둠 기록을 구독해 장별 행동 완료를 감지한다(읽기만 함).
  const { record, ready } = useGroupEntry('free', DEMO_CLASS, PRESENTATION_GROUP)
  const c = CHAPTERS[i]
  const st = ready ? guideStatus(i, record) : null
  const last = i === CHAPTERS.length - 1
  return (
    <div style={{ height: '100dvh', display: 'grid', gridTemplateRows: 'auto 1fr' }}>
      <div className="card" role="region" aria-label="안내 토끼" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span aria-hidden>🐰</span>
        <strong>{c.t}</strong>
        {paused ? <span>일시정지됨</span> : (
          <span role="status" data-done={st?.done ? '1' : '0'} style={st?.done ? { color: 'var(--pine)', fontWeight: 700 } : undefined}>
            {st ? `${st.done ? '✓ ' : ''}${st.hint}` : c.h}
          </span>
        )}
        {st && !st.done && !paused && <small style={{ color: 'var(--muted)' }}>({PRESENTATION_GROUP}모둠 기준)</small>}
        <button disabled={i === 0} onClick={() => setI(i - 1)}>이전</button>
        <button className={st?.done ? 'primary' : undefined} disabled={last} onClick={() => setI(i + 1)}>{st?.done ? '다음 장 ▶' : '건너뛰기'}</button>
        <button onClick={() => setPaused(!paused)}>{paused ? '다시 시작' : '일시정지'}</button>
        <button onClick={() => setRole(role === 'both' ? 'student' : role === 'student' ? 'teacher' : 'both')}>보기 전환: {role === 'both' ? '둘 다' : role === 'student' ? '학생' : '교사'}</button>
        <button onClick={() => { window.location.href = '/bridge-town' }}>처음으로</button>
      </div>
      <div className={s.guidedBody}>{role === 'both' ? <DemoStudio /> : <DemoStudio role={role} />}</div>
    </div>
  )
}
