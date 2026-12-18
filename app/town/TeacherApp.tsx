'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Assessment, Criterion, Lesson, Level, Record6, ToolProps } from '../shared/contract'
import { emptyRecord } from '../shared/defaults'
import { ASSESS_LEVELS, CHOICE_LABEL, CRITERIA, SOURCE_LABEL, VEHICLE_LABEL } from '../shared/config'
import { run } from '../shared/engine'
import type { Mode } from '../shared/store'
import { runSummary } from '../drive/BridgeSvg'
import { assessStatus, evidenceOf } from '../lessons/model'
import { RESIDENT_INFO } from '../rescue/content'
import { LEVEL_INFO } from '../rescue/scaffold'
import { getSignalItems, getSignals } from '../rescue/signals'
import { GROUPS, LESSONS, LESSON_IDS, LESSON_PHASES, linkTexts, parsePhase, phaseName, progressOf } from './config'
import { useAllGroups, useAssessBook, useClassState } from './hooks'
import Shell from './Shell'
import StudentApp from './StudentApp'
import { RescueSlot, ToolSlot } from './slots'
import Village from './Village'
import s from './Teacher.module.css'

const TOTAL_MS = 45 * 60 * 1000
const fmt = (ms: number) => { const t = Math.max(0, Math.round(ms / 1000)); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }
const noop = () => {}

type Detail = 'flow' | 'signals' | 'decisions' | 'interviews' | 'assess'

/** 5차시(없으면 4차시) 실험 한 바퀴: 예측 → 결과 → 해석 → AI 질문 → 학생 판단 → 수정. */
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

/** 차시 사이에 이어지는 학습 기록(앞 차시 산출물이 다음 차시 자료가 되는 흐름). */
function flow(r: Record6): { label: string; text: string }[] {
  const lab = r.labRun ?? r.labTry
  const reran = !!r.first && !!r.last && r.last.id !== r.first.id
  return [
    { label: '1차시 문제', text: r.problem ? `${r.problem} · 지도 표시 ${r.marks.length}곳` : '' },
    { label: '2차시 기준', text: r.criteria.length ? `${r.criteria.join(' / ')}${r.vehicle ? ` · 시험 차량 ${VEHICLE_LABEL[r.vehicle]}` : ''}` : '' },
    { label: '3차시 대안', text: r.ideas.length ? `대안 ${r.ideas.length}개 · 선택 근거: ${r.strategy || '—'}` : '' },
    { label: '4차시 실험', text: lab ? `${runSummary(lab)}${r.labRun ? '' : ' · 정상 계산 전'}${r.plan ? ` · 계획: ${r.plan}` : ''}` : '' },
    { label: '5차시 비교', text: r.first ? `최초 ${runSummary(r.first)}${reran ? ` → 최종 ${runSummary(r.last)}` : ' · 재실험 전'}` : '' },
    { label: '6차시 제안', text: r.proposal },
  ]
}

/** 공통 평가 요소 4가지: 학생 기록에서 모은 관찰 근거 옆에 교사가 상·중·하를 기록한다(자동 채점 없음). */
function AssessPanel({ record, value, onSave }: { record: Record6; value?: Assessment; onSave: (a: Assessment) => void }) {
  const ev = evidenceOf(record)
  const st = assessStatus(record, value)
  const levels = value?.levels ?? {}
  const pick = (id: Criterion, lv: Level) => {
    const next = { ...levels }
    if (next[id] === lv) delete next[id]
    else next[id] = lv
    onSave({ levels: next, note: value?.note ?? '', at: Date.now() })
  }
  return (
    <div className={s.stack}>
      <ul className={s.status}>
        <li><strong>자기평가</strong> {st.self}</li>
        <li><strong>동료평가</strong> {st.peer}</li>
        <li><strong>교사평가</strong> {st.teacher}</li>
      </ul>
      {CRITERIA.map(c => (
        <div key={c.id} className={s.item}>
          <div className={s.row}>
            <strong>{c.label}</strong>
            <span className={s.spacer} />
            <span className={s.row} role="group" aria-label={`${c.label} 교사 판단`}>
              {ASSESS_LEVELS.map(lv => <button key={lv} className={levels[c.id] === lv ? 'primary' : ''} aria-pressed={levels[c.id] === lv} onClick={() => pick(c.id, lv)}>{lv}</button>)}
            </span>
          </div>
          <ul className={s.evidence}>{ev[c.id].map(t => <li key={t}>{t}</li>)}</ul>
        </div>
      ))}
      <label>교사 메모 (피드백할 점)
        <textarea rows={2} defaultValue={value?.note ?? ''}
          onBlur={e => { if (e.target.value !== (value?.note ?? '')) onSave({ levels, note: e.target.value, at: Date.now() }) }} />
      </label>
      <p className={s.hint}>성취 수준은 교사가 판단해요. 같은 평가 장부를 6차시 교사 화면에서도 이어서 써요.</p>
    </div>
  )
}

export default function TeacherApp({ mode, cls, virtual, onExit }: { mode: Mode; cls: string; virtual?: boolean; onExit?: () => void }) {
  const klass = useClassState(mode, cls)
  const { book, update: updateBook, save: bookSave } = useAssessBook(mode, cls)
  const groups = useAllGroups(mode, cls, GROUPS)
  const [tab, setTab] = useState<'status' | 'compare'>('status')
  const [sel, setSel] = useState<number | null>(null)
  const [detail, setDetail] = useState<Detail>('flow')
  const [lessonView, setLessonView] = useState<Lesson | null>(null)
  const [helper, setHelper] = useState(false)
  const [followup, setFollowup] = useState('')
  const [demo, setDemo] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(id) }, [])

  const st = klass.state
  const remaining = st.timer.endsAt ? st.timer.endsAt - now : (st.timer.remainingMs ?? TOTAL_MS)
  const running = !!st.timer.endsAt
  const toggleOpen = (n: Lesson) => klass.update(c => ({ ...c, open: c.open.includes(n) ? c.open.filter(x => x !== n) : [...c.open, n].sort() as Lesson[] }))
  const records = useMemo(() => Object.fromEntries(Object.entries(groups).map(([g, e]) => [Number(g), e!.record])) as Partial<Record<number, Record6>>, [groups])
  const signals = useMemo(() => Object.fromEntries(GROUPS.map(g => [g, records[g] ? getSignalItems(records[g]!) : []])), [records])
  const helpGroups = Object.keys(st.help)
  const [phaseLessonRaw, setPhaseLesson] = useState<Lesson | null>(null)
  const phaseLesson = phaseLessonRaw ?? parsePhase(st.phase)?.lesson ?? st.open[0] ?? null
  const focus = sel ?? GROUPS[0]
  const blank = useMemo(() => emptyRecord(), [])
  const focusRecord = records[focus] ?? blank
  const setPhase = (p: string) => klass.update(c => ({ ...c, phase: p }))
  const sendFollowup = (g: number, text: string) => klass.update(c => ({ ...c, followups: { ...c.followups, [String(g)]: text.trim() } }))
  // 교사 평가는 학생이 읽는 학급 상태와 분리된 교사 전용 장부에 저장한다.
  const assess = useMemo<NonNullable<ToolProps['assess']>>(() => ({
    get: g => book.groups[String(g)],
    set: (g, a) => { updateBook(b => ({ ...b, groups: { ...b.groups, [String(g)]: a } })) },
  }), [book, updateBook])
  const save = (bookSave.at ?? 0) > (klass.save.at ?? 0) ? bookSave : klass.save
  const demoBanner = virtual ? <div className={s.demoBanner} role="status">가상 8모둠 · 실제 학급 데이터가 아니에요</div> : undefined

  if (demo !== null) {
    // 시연 모드: 선택 모둠 기록을 깊은 복사해 로컬 임시 상태로만 실험한다. 저장소 쓰기 없음.
    return (
      <StudentApp mode={mode} cls={cls} group={demo} readOnly openAll toolMode="preview"
        banner={<div className={s.demoBanner} role="status">시연 모드 · 학생 기록은 바뀌지 않아요 · 수업 타이머 {fmt(remaining)} {running ? '진행 중' : '정지'}</div>}
        extra={<button className="warn" onClick={() => setDemo(null)}>시연 끝내고 돌아가기</button>} />
    )
  }

  if (lessonView) {
    // 차시 교사 화면: 인애 LessonPanel·서연 DrivePanel의 교사 보기를 실제 학급 기록으로 연다. 학생 기록은 쓰지 않는다.
    const aid: ToolProps['aid'] = p => p.kind === 'teacher'
      ? <RescueSlot kind="teacher" lesson={lessonView} group={focus} record={focusRecord} student="" onDecision={noop} onInterview={noop} placement="inline" />
      : null
    const props: ToolProps = {
      lesson: lessonView, role: 'teacher', mode, group: focus, record: focusRecord, groups: records,
      patch: noop, finish: () => setLessonView(null), home: () => setLessonView(null),
      aid, run, links: linkTexts, phase: st.phase, setPhase, assess,
    }
    return (
      <Shell title={`교사 · ${lessonView}차시 ${LESSONS[lessonView - 1].place}`} save={save} banner={demoBanner}
        status={`${lessonView}차시 교사 화면 · ${focus}모둠 살펴보는 중 · ${st.phase ? `지금 신호: ${phaseName(st.phase)}` : '진행 신호 없음'}`}
        extra={<>
          <select value={focus} onChange={e => setSel(Number(e.target.value))} aria-label="살펴볼 모둠">
            {GROUPS.map(g => <option key={g} value={g}>{g}모둠{signals[g].length ? ` · 신호 ${signals[g].length}` : ''}</option>)}
          </select>
          <button className="primary" onClick={() => setLessonView(null)}>대시보드로</button>
        </>}>
        <div style={{ height: '100%', minHeight: 0, overflow: 'auto' }}>
          <ToolSlot key={`${focus}:${lessonView}:t`} {...props} />
        </div>
      </Shell>
    )
  }

  const groupProgress = GROUPS.map(g => records[g] ? progressOf(records[g]!) : { done: 0, bridges: 0 })
  const signalGroups = GROUPS.filter(g => signals[g].length > 0).length
  const classStatus = `학급 ${GROUPS.length}모둠 · 6차시 완료 ${groupProgress.filter(p => p.done === 6).length}모둠 · 다리 완성 ${groupProgress.filter(p => p.bridges === 2).length}모둠 · 도움 요청 ${helpGroups.length} · 개입 신호 ${signalGroups}모둠`
  const selRecord = sel ? records[sel] : undefined
  const r = selRecord ?? blank
  const items = sel ? signals[sel] : []
  const tabs: { id: Detail; label: string }[] = [
    { id: 'flow', label: '기록 흐름' },
    { id: 'signals', label: `개입 신호 ${items.length}` },
    { id: 'decisions', label: `AI 판단 ${r.decisions.length}` },
    { id: 'interviews', label: `인터뷰 ${r.interviews.length}` },
    { id: 'assess', label: '평가' },
  ]

  return (
    <Shell title={`교사 · ${virtual ? '데모 학급' : `${cls} 반`}`} save={save} status={classStatus} onHome={onExit} banner={demoBanner}>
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
            {phaseLesson && st.open.includes(phaseLesson) && LESSON_PHASES[phaseLesson].map(p => <button key={p} className={st.phase === p ? 'primary' : ''} aria-pressed={st.phase === p} onClick={() => setPhase(p)}>{phaseName(p).replace(/^\d차시 /, '')}</button>)}
            {st.phase && <button onClick={() => setPhase('')}>신호 끄기</button>}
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
                const gr = records[g]; const p = gr ? progressOf(gr) : { done: 0, bridges: 0 }
                return (
                  <button key={g} className={s.cell} aria-pressed={sel === g} data-help={st.help[String(g)] ? '1' : '0'} onClick={() => setSel(g)}>
                    <strong>{g}모둠</strong>
                    <span>{gr ? `${p.done}/6 · 다리 ${p.bridges}/2` : '기록 없음'}</span>
                    {signals[g].length > 0 && <span className={s.signal} title={gr ? getSignals(gr).join('\n') : undefined}>개입 신호 {signals[g].length}</span>}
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
                  <div className={s.miniMap}><Village record={records[g] ?? blank} open={LESSON_IDS} celebrated={LESSON_IDS} compact /></div>
                </div>
              ))}
            </div>
          )}
          <div className={s.row} role="group" aria-label="차시 수업 화면">
            <span className={s.hint}>차시 교사 화면 ({focus}모둠 기준):</span>
            {LESSON_IDS.map(n => <button key={n} title={LESSONS[n - 1].place} onClick={() => setLessonView(n)}>{n}차시 화면</button>)}
          </div>
        </section>

        <section className={`card ${s.detail}`} aria-label="선택한 모둠">
          {!sel ? <p>모둠을 선택하면 차시별 학습 기록·개입 신호·AI 판단·인터뷰·평가가 보여요.</p> : (
            <>
              <h3>{sel}모둠{selRecord ? '' : ' · 기록 없음'}</h3>
              <div className={s.tabs} role="tablist" aria-label={`${sel}모둠 기록`}>
                {tabs.map(t => <button key={t.id} role="tab" aria-selected={detail === t.id} className={detail === t.id ? 'primary' : ''} onClick={() => setDetail(t.id)}>{t.label}</button>)}
              </div>
              <div role="tabpanel" aria-label={tabs.find(t => t.id === detail)?.label} className={s.panel}>
                {detail === 'flow' && (
                  <>
                    <ol className={s.timeline}>
                      {flow(r).map(t => <li key={t.label} data-filled={t.text ? '1' : '0'}><strong>{t.label}</strong> {t.text || '아직 없음'}</li>)}
                    </ol>
                    <h4>실험 한 바퀴</h4>
                    <ol className={s.timeline}>
                      {timeline(r).map(t => <li key={t.label} data-filled={t.text ? '1' : '0'}><strong>{t.label}</strong> {t.text || '아직 없음'}</li>)}
                    </ol>
                  </>
                )}
                {detail === 'signals' && (
                  <>
                    {items.length === 0
                      ? <p className={s.hint}>지금 기록에서는 개입 신호가 없어요. 기록이 없는 차시는 판단을 보류해요.</p>
                      : (
                        <ul className={s.list}>
                          {items.map(it => (
                            <li key={it.id} className={s.item}>
                              <div><strong>관찰</strong> {it.fact}</div>
                              <div><strong>질문</strong> {it.question}</div>
                              <button onClick={() => sendFollowup(sel, it.question)} disabled={st.followups[String(sel)] === it.question}>
                                {st.followups[String(sel)] === it.question ? '보낸 질문' : '이 질문 보내기'}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    <button aria-expanded={helper} onClick={() => setHelper(!helper)}>{helper ? '교사용 도우미 닫기' : '교사용 도우미 · 발문 추천'}</button>
                    {helper && (
                      <RescueSlot kind="teacher" lesson={(parsePhase(st.phase)?.lesson ?? phaseLesson ?? 5) as Lesson} group={sel} record={r}
                        student="" onDecision={noop} onInterview={noop} placement="inline" />
                    )}
                  </>
                )}
                {detail === 'decisions' && (
                  r.decisions.length === 0 ? <p className={s.hint}>아직 AI 질문에 대한 판단 기록이 없어요.</p> : (
                    <ol className={s.list}>
                      {r.decisions.map((d, i) => ({ d, i })).reverse().map(({ d, i }) => (
                        <li key={i} className={s.item}>
                          <div className={s.meta}>{d.lesson}차시 · {CHOICE_LABEL[d.choice]} · {SOURCE_LABEL[d.source]}{d.level ? ` · 지원 ${d.level}단계(${LEVEL_INFO[d.level].label})` : ''}</div>
                          {d.student && <div><strong>학생 글</strong> {d.student}</div>}
                          <div><strong>AI 질문</strong> {d.question}</div>
                          <div data-empty={d.evidence.trim() ? '0' : '1'}><strong>근거 위치</strong> {d.evidence || '비어 있음'}</div>
                          <div data-empty={d.reason.trim() ? '0' : '1'}><strong>판단 이유</strong> {d.reason || '비어 있음'}</div>
                          {d.change && <div><strong>바뀐 점</strong> {d.change}</div>}
                        </li>
                      ))}
                    </ol>
                  )
                )}
                {detail === 'interviews' && (
                  r.interviews.length === 0 ? <p className={s.hint}>아직 주민 인터뷰 기록이 없어요.</p> : (
                    <ol className={s.list}>
                      {r.interviews.map((v, i) => (
                        <li key={i} className={s.item}>
                          <div className={s.meta}>{RESIDENT_INFO[v.resident]?.name ?? v.resident} · {SOURCE_LABEL[v.source]} · AI가 연기한 가상 주민</div>
                          <div><strong>질문</strong> {v.ask}</div>
                          <div><strong>답</strong> {v.answer}</div>
                        </li>
                      ))}
                    </ol>
                  )
                )}
                {detail === 'assess' && <AssessPanel key={sel} record={r} value={assess.get(sel)} onSave={a => assess.set(sel, a)} />}
              </div>
              {st.help[String(sel)] && (
                <p role="status">도움 신호: {st.help[String(sel)].text}{' '}
                  <button onClick={() => klass.update(c => { const h = { ...c.help }; delete h[String(sel)]; return { ...c, help: h } })}>확인함</button></p>
              )}
              <label>교사 후속 발문
                <input type="text" value={followup} onChange={e => setFollowup(e.target.value)} placeholder="이 모둠에게 보낼 질문" />
              </label>
              <div className={s.row}>
                <button className="primary" disabled={!followup.trim()} onClick={() => { sendFollowup(sel, followup); setFollowup('') }}>보내기</button>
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
