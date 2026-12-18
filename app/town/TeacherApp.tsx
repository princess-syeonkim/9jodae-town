'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Lesson, Record6 } from '../shared/contract'
import { emptyRecord } from '../shared/defaults'
import { CHOICE_LABEL } from '../shared/config'
import { runSummary } from '../drive/BridgeSvg'
import type { Mode } from '../shared/store'
import { GROUPS, LESSONS, LESSON_IDS, LESSON_PHASES, parsePhase, phaseName, progressOf } from './config'
import { useAllGroups, useClassState } from './hooks'
import Shell from './Shell'
import StudentApp from './StudentApp'
import Village from './Village'
import s from './Teacher.module.css'

const TOTAL_MS = 45 * 60 * 1000
const fmt = (ms: number) => { const t = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }

function timeline(r: Record6): { label: string; text: string }[] {
  const d = r.decisions[r.decisions.length - 1]
  return [
    { label: '예측', text: r.drivePrediction || r.prediction },
    { label: '결과', text: r.first || r.last ? runSummary(r.last ?? r.first) : '' },
    { label: '해석', text: r.driveInterpretation || r.interpretation },
    { label: '질문', text: d?.question ?? '' },
    { label: '판단', text: d ? `${CHOICE_LABEL[d.choice]} · ${d.reason}` : '' },
    { label: '수정', text: r.drivePlan || d?.change || r.plan || '' },
  ]
}

export default function TeacherApp({ mode, cls, virtual, onExit }: { mode: Mode; cls: string; virtual?: boolean; onExit?: () => void }) {
  const klass = useClassState(mode, cls)
  const groups = useAllGroups(mode, cls, GROUPS)
  const [tab, setTab] = useState<'status' | 'compare'>('status')
  const [sel, setSel] = useState<number | null>(null)
  const [followup, setFollowup] = useState('')
  const [demo, setDemo] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id) }, [])

  const st = klass.state
  const remaining = st.timer.endsAt ? st.timer.endsAt - now : (st.timer.remainingMs ?? TOTAL_MS)
  const running = !!st.timer.endsAt
  const toggleOpen = (n: Lesson) => klass.update(c => ({ ...c, open: c.open.includes(n) ? c.open.filter(x => x !== n) : [...c.open, n].sort() as Lesson[] }))
  const records = useMemo(() => Object.fromEntries(Object.entries(groups).map(([g, e]) => [Number(g), e!.record])) as Partial<Record<number, Record6>>, [groups])
  const selRecord = sel ? records[sel] : undefined
  const helpGroups = Object.keys(st.help)
  const [phaseLessonRaw, setPhaseLesson] = useState<Lesson | null>(null)
  const phaseLesson = phaseLessonRaw ?? parsePhase(st.phase)?.lesson ?? st.open[0] ?? null

  if (demo !== null) {
    // 시연 모드: 선택 모둠 기록을 깊은 복사해 로컬 임시 상태로만 실험한다. 저장소 쓰기 없음.
    return (
      <StudentApp mode={mode} cls={cls} group={demo} readOnly openAll toolMode="preview"
        banner={<div className={s.demoBanner} role="status">시연 모드 · 학생 기록은 바뀌지 않아요 · 수업 타이머 {fmt(remaining)} {running ? '진행 중' : '정지'}</div>}
        extra={<button className="warn" onClick={() => setDemo(null)}>시연 끝내고 돌아가기</button>} />
    )
  }

  const groupProgress = GROUPS.map(g => records[g] ? progressOf(records[g]!) : { done: 0, bridges: 0 })
  const classStatus = `학급 ${GROUPS.length}모둠 · 6차시 완료 ${groupProgress.filter(p => p.done === 6).length}모둠 · 다리 완성 ${groupProgress.filter(p => p.bridges === 2).length}모둠 · 도움 요청 ${helpGroups.length}`

  return (
    <Shell title={`교사 · ${virtual ? '데모 학급' : `${cls} 반`}`} save={klass.save} status={classStatus} onHome={onExit}
      banner={virtual ? <div className={s.demoBanner} role="status">가상 8모둠 · 실제 학급 데이터가 아니에요</div> : undefined}>
      <div className={s.layout}>
        <section className={`card ${s.controls}`} aria-label="수업 진행">
          <h3>차시 열기</h3>
          <div className={s.row}>
            {LESSON_IDS.map(n => <button key={n} className={st.open.includes(n) ? 'primary' : ''} aria-pressed={st.open.includes(n)} onClick={() => toggleOpen(n)}>{n}차시 {st.open.includes(n) ? '열림' : '닫힘'}</button>)}
          </div>
          <h3>타이머</h3>
          <div className={s.row}>
            <strong className={s.time}>{fmt(remaining)}</strong>
            {running
              ? <button onClick={() => klass.update(c => ({ ...c, timer: { endsAt: null, remainingMs: Math.max(0, (c.timer.endsAt ?? Date.now()) - Date.now()) } }))}>일시정지</button>
              : <button className="primary" onClick={() => klass.update(c => ({ ...c, timer: { endsAt: Date.now() + (c.timer.remainingMs ?? TOTAL_MS), remainingMs: null } }))}>시작·재개</button>}
            <button onClick={() => klass.update(c => ({ ...c, timer: { endsAt: null, remainingMs: TOTAL_MS } }))}>45분 초기화</button>
          </div>
          <label>목표<input type="text" value={st.goal} onChange={e => klass.update(c => ({ ...c, goal: e.target.value }))} placeholder="오늘의 목표" /></label>
          <label>발문<input type="text" value={st.question} onChange={e => klass.update(c => ({ ...c, question: e.target.value }))} placeholder="모두에게 던질 질문" /></label>
          <h3>수업 진행 신호</h3>
          <div className={s.row} role="group" aria-label="신호를 보낼 차시">
            {st.open.length === 0 && <span className={s.hint}>차시를 열면 진행 신호를 보낼 수 있어요.</span>}
            {st.open.map(n => <button key={n} className={phaseLesson === n ? 'primary' : ''} aria-pressed={phaseLesson === n} onClick={() => setPhaseLesson(n)}>{n}차시</button>)}
          </div>
          <div className={s.row}>
            {phaseLesson && st.open.includes(phaseLesson) && LESSON_PHASES[phaseLesson].map(p => <button key={p} className={st.phase === p ? 'primary' : ''} aria-pressed={st.phase === p} onClick={() => klass.update(c => ({ ...c, phase: p }))}>{phaseName(p).replace(/^\d차시 /, '')}</button>)}
            {st.phase && <button onClick={() => klass.update(c => ({ ...c, phase: '' }))}>신호 끄기</button>}
          </div>
          <p className={s.hint}>{st.phase ? `지금 신호: ${phaseName(st.phase)} · ` : ''}학생은 신호를 확인하고 스스로 그 단계로 이동해요. 학생의 이전/다음 이동은 따로 움직여요.</p>
        </section>

        <section className={s.main} aria-label="모둠 현황">
          <div className={s.row}>
            <button className={tab === 'status' ? 'primary' : ''} onClick={() => setTab('status')}>모둠 현황 (4×2)</button>
            <button className={tab === 'compare' ? 'primary' : ''} onClick={() => setTab('compare')}>학생별 마을 비교</button>
            {helpGroups.length > 0 && <span className="badge" role="status">도움 신호 {helpGroups.length}곳</span>}
          </div>
          {tab === 'status' ? (
            <div className={s.grid}>
              {GROUPS.map(g => {
                const r = records[g]; const p = r ? progressOf(r) : { done: 0, bridges: 0 }
                return (
                  <button key={g} className={s.cell} aria-pressed={sel === g} data-help={st.help[String(g)] ? '1' : '0'} onClick={() => setSel(g)}>
                    <strong>{g}모둠</strong>
                    <span>{r ? `${p.done}/6 · 다리 ${p.bridges}/2` : '기록 없음'}</span>
                    {st.help[String(g)] && <span className={s.help}>도움 요청</span>}
                  </button>
                )
              })}
            </div>
          ) : (
            <div className={s.grid}>
              {GROUPS.map(g => (
                <div key={g} className={s.mini}>
                  <strong>{g}모둠</strong>
                  <div className={s.miniMap}><Village record={records[g] ?? emptyRecord()} open={LESSON_IDS} celebrated={LESSON_IDS} compact /></div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className={`card ${s.detail}`} aria-label="선택한 모둠">
          {!sel ? <p>모둠을 선택하면 타임라인이 보여요.</p> : (
            <>
              <h3>{sel}모둠 타임라인</h3>
              <ol className={s.timeline}>
                {(selRecord ? timeline(selRecord) : timeline(emptyRecord())).map(t => (
                  <li key={t.label} data-filled={t.text ? '1' : '0'}><strong>{t.label}</strong> {t.text || '아직 없음'}</li>
                ))}
              </ol>
              {st.help[String(sel)] && (
                <p role="status">도움 신호: {st.help[String(sel)].text}{' '}
                  <button onClick={() => klass.update(c => { const h = { ...c.help }; delete h[String(sel)]; return { ...c, help: h } })}>확인함</button></p>
              )}
              <label>교사 후속 발문
                <input type="text" value={followup} onChange={e => setFollowup(e.target.value)} placeholder="이 모둠에게 보낼 질문" />
              </label>
              <div className={s.row}>
                <button className="primary" disabled={!followup.trim()} onClick={() => { klass.update(c => ({ ...c, followups: { ...c.followups, [String(sel)]: followup.trim() } })); setFollowup('') }}>보내기</button>
                {st.followups[String(sel)] && <span className={s.hint}>보낸 질문: {st.followups[String(sel)]}</span>}
              </div>
              <button onClick={() => setDemo(sel)}>이 기록으로 시연 모드 (복사본)</button>
            </>
          )}
          <p className={s.hint}>{LESSONS.map(l => `${l.n}.${l.place}`).join(' · ')}</p>
        </section>
      </div>
    </Shell>
  )
}
