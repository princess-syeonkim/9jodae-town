'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AidProps, Decision, Interview, Lesson, Record6, ToolProps } from '../shared/contract'
import { run } from '../shared/engine'
import { VEHICLE_LABEL } from '../shared/config'
import InquiryAid, { type InquiryAidProps } from '../inquiry-hub/InquiryAid'
import { createLocalFeedbackAdapter, type FeedbackAdapter } from '../inquiry-hub/feedback'
import { BridgeStudio } from '../bridge-studio/BridgeStudio'
import { readReason } from '../bridge-studio/model'
import { LESSONS, LESSON_IDS, appendOnce, linkTexts, progressOf } from '../town/config'
import { useGroupEntry } from '../town/hooks'
import { ToolSlot } from '../town/slots'
import CompareFlow, { FLOW_STEPS, type FlowStep } from './CompareFlow'
import Village, { type Time } from './Village'
import TeacherView from './TeacherView'
import RecordsDialog from './Records'
import { ConditionsDialog, ConfirmDialog, QuestionDialog } from './Dialogs'
import Helper, { useDriveStep } from './Helper'
import AidWait from './AidWait'
import { createAidGuard } from './aidFetch'
import { exampleFill, installState, mirrorOf, needItems, trialOf, unconfirm, workStarted, workshopSeed } from './model'
import { CLS, GROUP, MODE, NS, exampleLoaded, loadUi, markExample, resetShowcase, saveUi, seed, withNotify, type Ui } from './store'
import s from './showcase.module.css'

type Dialog = null | 'questions' | 'records' | 'conditions' | 'example' | 'reset'
type Pop = null | 'menu' | 'helper'
type Foot = { prev: (() => void) | null; prevLabel: string; where: string; cta: (() => void) | null; ctaLabel: string; ctaDisabled: boolean }

const noop = () => {}
const cls = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
const blank = (v: string | null | undefined) => !v || !v.trim()
const hm = (at?: number) => (at ? new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '')
/** 예전 저장 형식(6차시 = 비교 화면)을 지금 화면 이름으로 바꾼다. */
const normalize = (u: Ui): Ui => (u.view === 6 ? { ...u, view: 'compare' } : u)
const differs = (rec: Record6, part: Partial<Record6>) =>
  (Object.keys(part) as (keyof Record6)[]).some(k => JSON.stringify(rec[k]) !== JSON.stringify(part[k]))

/** 발표용 기록을 처음 한 번 만든 뒤에 화면을 연다. 저장소를 읽는 쪽이 만들어진 기록을 먼저 보게 하기 위해서다. */
export default function ShowcaseApp() {
  const [ready, setReady] = useState(false)
  useEffect(() => { seed(); setReady(true) }, [])
  return ready ? <Stage /> : <div className={s.loading} role="status">마을을 준비하고 있어요…</div>
}

function Stage() {
  const { record, patch: plainPatch, finish, update, save, ready } = useGroupEntry(MODE, CLS, GROUP)
  const [ui, setUi] = useState<Ui>(() => normalize(loadUi()))
  const { view, step, role, time } = ui
  const [dialog, setDialog] = useState<Dialog>(null)
  const [pop, setPop] = useState<Pop>(null)
  const [driveKey, setDriveKey] = useState(0)
  const [opened5, setOpened5] = useState(false)
  const [example, setExample] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [feedback, setFeedback] = useState<FeedbackAdapter | null>(null)
  const [tick, setTick] = useState(0)
  const hostRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const seenQ = useRef(new Set<string>())
  const navRef = useRef<{ prev: (() => void) | null; next: (() => void) | null }>({ prev: null, next: null })
  // InquiryAid는 fetcher가 바뀌면 진행 중인 요청을 버리므로 한 번만 만든다.
  const guard = useMemo(() => createAidGuard(), [])

  const lessonView: Lesson | null = typeof view === 'number' ? (view as Lesson) : null
  const dstep = useDriveStep(hostRef, lessonView === 5 && role === 'student')

  const trial = useMemo(() => trialOf(record), [record])
  const install = useMemo(() => installState(record), [record])
  const ws = useMemo(() => workshopSeed(record), [record])
  const ex = useMemo(() => (pop === 'menu' || dialog === 'example' ? exampleFill(record) : null), [pop, dialog, record])
  const fbs = useMemo(() => (feedback ? feedback.list(CLS, GROUP) : []), [feedback, tick])

  useEffect(() => { saveUi(ui) }, [ui])
  useEffect(() => { setExample(exampleLoaded()) }, [])
  useEffect(() => { if (lessonView === 5) setOpened5(true) }, [lessonView])
  useEffect(() => { setPop(null) }, [view, role])
  useEffect(() => {
    const bump = () => setTick(t => t + 1)
    const a = withNotify(createLocalFeedbackAdapter(window.localStorage, NS, { localVerification: true }), bump)
    setFeedback(a)
    return a.subscribe(bump)
  }, [])

  // 공방은 끊긴 4차시 작업본에서 시작한다. BridgeStudio가 작업본이 없으면 정상이던 설계부터 시작하기 때문이다.
  useEffect(() => { if (ready && lessonView === 5 && ws) plainPatch(ws) }, [ready, lessonView, ws, plainPatch])

  useEffect(() => {
    if (!pop) return
    const away = (e: MouseEvent) => { if (!(e.target as Element | null)?.closest(`[data-pop="${pop}"]`)) setPop(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPop(null) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [pop])

  // 교사 질문이 새로 오면 학생 화면에서 한 번 알려 준다. 글을 쓰는 중이면 방해하지 않고 머리줄 알림만 남긴다.
  useEffect(() => {
    if (role !== 'student' || dialog) return
    const fresh = fbs.find(m => m.confirmedAt === null && !seenQ.current.has(m.messageId))
    if (!fresh) return
    if (document.activeElement?.matches('input, textarea, [contenteditable="true"]')) return
    for (const m of fbs) seenQ.current.add(m.messageId)
    setDialog('questions')
  }, [fbs, role, dialog])

  useEffect(() => {
    const a = document.activeElement
    if (!a || a === document.body) mainRef.current?.focus({ preventScroll: true })
  }, [view, role])

  useEffect(() => {
    if (!resetting) return
    resetShowcase()
    window.location.reload()
  }, [resetting])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.ctrlKey || ev.altKey || ev.metaKey || ev.defaultPrevented) return
      const t = ev.target instanceof Element ? ev.target : null
      if (t?.closest('input, textarea, select, [contenteditable="true"], [role="application"]')) return
      if (document.querySelector('[aria-modal="true"]')) return
      if (ev.code === 'KeyT' || ev.key.toLowerCase() === 't') {
        ev.preventDefault()
        setUi(u => ({ ...u, role: u.role === 'student' ? 'teacher' : 'student' }))
        return
      }
      const { prev, next } = navRef.current
      if ((ev.key === 'ArrowRight' || ev.key === 'PageDown') && next) { ev.preventDefault(); next() }
      else if ((ev.key === 'ArrowLeft' || ev.key === 'PageUp') && prev) { ev.preventDefault(); prev() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const goVillage = useCallback((t?: Time) => setUi(u => ({ view: null, step: 0, role: 'student', time: t ?? u.time })), [])
  const openLesson = useCallback((n: Lesson) => setUi(u => (n === 6 ? { ...u, view: 'compare', step: 0, role: 'student' } : { ...u, view: n, role: 'student' })), [])
  const openCompare = useCallback((st: FlowStep = 0) => setUi(u => ({ ...u, view: 'compare', step: st, role: 'student' })), [])
  const setStep = useCallback((st: FlowStep) => setUi(u => ({ ...u, step: st })), [])
  const setRole = useCallback((r: Ui['role']) => setUi(u => ({ ...u, role: r })), [])
  const setTime = useCallback((t: Time) => setUi(u => ({ ...u, time: t })), [])

  /** 공방이 쓰는 계획·이유를 E단계 칸에도 맞춰 쓴다. 제안서를 확정한 뒤 실제로 값이 바뀔 때만 다시 작성 중으로 돌린다. */
  const patch = useCallback((p: Partial<Record6>) => {
    update(e => {
      const m = mirrorOf(e.record, p)
      if (!differs(e.record, m)) return e
      return { ...e, record: { ...e.record, ...unconfirm(e.record, m) } }
    })
  }, [update])

  const addDecision = useCallback((d: Decision) => {
    update(e => { const decisions = appendOnce(e.record.decisions, d); return decisions === e.record.decisions ? e : { ...e, record: { ...e.record, decisions } } })
  }, [update])
  const addInterview = useCallback((d: Interview) => {
    update(e => { const interviews = appendOnce(e.record.interviews, d); return interviews === e.record.interviews ? e : { ...e, record: { ...e.record, interviews } } })
  }, [update])

  const aid = (p: Pick<AidProps, 'kind' | 'resident' | 'student'>): ReactNode => {
    const props: InquiryAidProps = {
      kind: p.kind, resident: p.resident, student: p.student,
      lesson: (lessonView ?? 5) as Lesson, group: GROUP, record,
      onDecision: addDecision, onInterview: addInterview, placement: 'inline',
      feedback: feedback ?? undefined, cls: CLS, fetcher: guard.fetcher,
    }
    return <InquiryAid {...props} />
  }

  const toolProps = (n: Lesson): ToolProps => ({
    lesson: n, role: 'student', mode: MODE, group: GROUP, record, groups: { [GROUP]: record },
    patch: n === 5 ? patch : plainPatch,
    finish: n === 5 ? () => { finish(5); goVillage('now') } : () => { finish(n); goVillage() },
    home: () => goVillage(), aid, run, links: linkTexts, phase: '', setPhase: noop,
  })

  const fill = useCallback((p: Partial<Record6>, remount: boolean) => {
    patch(p)
    if (remount) setDriveKey(k => k + 1)
  }, [patch])

  const loadExample = () => {
    update(e => { const r = exampleFill(e.record); return r.ok ? { ...e, record: { ...e.record, ...r.patch } } : e })
    markExample()
    setExample(true)
    setDriveKey(k => k + 1)
    setDialog(null)
  }

  /** 5차시 제출 조건(해석·이유)을 채웠으면 제출로 보고 비교로 간다. 모자라면 제출하지 않고 이동만 한다. */
  const toCompare = () => {
    if (!record.completed.includes(5) && !blank(record.driveInterpretation) && !blank(readReason(record))) finish(5)
    openCompare(0)
  }

  const has5 = record.completed.includes(5)
  const canCompare = !!(trial.first && trial.final)
  const resume = has5
    ? { label: '비교·제안 보기', go: () => openCompare(0), focus: 6 as Lesson }
    : workStarted(record)
      ? { label: '공방으로 이어가기', go: () => openLesson(5), focus: 5 as Lesson }
      : { label: '주민 만나기', go: () => openLesson(2), focus: 2 as Lesson }

  const banner = install.state === 'installed'
    ? '실험 기준을 채운 설계를 놓았어요. 이 길이 마을에 어떤 도움이 될까요?'
    : install.state === 'preview' ? install.reason : '병원에 가는 길, 어디부터 다시 이을까?'

  const placeOf = (n: number) => LESSONS.find(l => l.n === n)?.place ?? ''
  const place = role === 'teacher' ? '교사 화면' : view === null ? '병원 가는 길' : view === 'compare' ? '비교·제안' : placeOf(view)
  const progress = progressOf(record)
  const unanswered = fbs.filter(m => !m.studentReply).length
  const unread = fbs.some(m => m.confirmedAt === null)
  const saveText = save.kind === 'saved' ? `저장됨 ${hm(save.at)}` : save.kind === 'conflict' ? '저장 충돌 · 새로 고침해 주세요' : save.kind === 'failed' ? '저장 실패' : save.kind === 'noStorage' ? '저장 불가' : '이 브라우저에 자동 저장'

  const scenes = [
    { id: 1, label: '① 마을', go: () => goVillage(), off: '', current: role === 'student' && view === null },
    { id: 2, label: '② 주민 소통관', go: () => openLesson(2), off: '', current: role === 'student' && view === 2 },
    { id: 3, label: '③ 교량 공방', go: () => openLesson(5), off: '', current: role === 'student' && view === 5 },
    { id: 4, label: '④ 해석·도우미', go: () => openLesson(5), off: record.first ? '' : '실험을 한 뒤에 열려요', current: false },
    { id: 5, label: '⑤ 교사 화면', go: () => setRole('teacher'), off: '', current: role === 'teacher' },
    { id: 6, label: '⑥ 비교·제안', go: () => openCompare(0), off: canCompare ? '' : '두 실험이 있어야 열려요', current: role === 'student' && view === 'compare' },
    { id: 7, label: '⑦ 마을에서 보기', go: () => goVillage('now'), off: has5 ? '' : '5차시를 제출하면 열려요', current: false },
  ]

  const foot: Foot = (() => {
    if (view === null) return { prev: null, prevLabel: '', where: '① 마을 · 병원 가는 길', cta: resume.go, ctaLabel: resume.label, ctaDisabled: false }
    if (view === 'compare') {
      const where = `⑥ 비교·제안 · ${step + 1}/3 ${FLOW_STEPS[step]}`
      const prev = step === 0 ? () => openLesson(5) : () => setStep((step - 1) as FlowStep)
      const prevLabel = step === 0 ? '← 공방으로' : '← 이전'
      if (step === 0) return { prev, prevLabel, where, cta: () => setStep(1), ctaLabel: '목표 판단하기', ctaDisabled: !canCompare }
      if (step === 1) return { prev, prevLabel, where, cta: () => setStep(2), ctaLabel: '제안서 확인하기', ctaDisabled: false }
      return { prev, prevLabel, where, cta: () => goVillage('now'), ctaLabel: '마을에서 보기', ctaDisabled: false }
    }
    return {
      prev: () => goVillage(), prevLabel: '← 마을로', where: `${view}차시 · ${placeOf(view)}`,
      cta: view === 2 ? () => setDialog('conditions') : null, ctaLabel: '설계 조건으로 가져가기', ctaDisabled: false,
    }
  })()
  const showFooter = role === 'student' && view !== 5
  navRef.current = role === 'student' && showFooter
    ? { prev: foot.prev, next: foot.cta && !foot.ctaDisabled ? foot.cta : null }
    : { prev: null, next: null }

  if (!ready || resetting) return <div className={s.loading} role="status">{resetting ? '발표를 처음부터 준비하고 있어요…' : '기록을 불러오고 있어요…'}</div>

  const hide = (on: boolean) => on && s.hidden
  const need = needItems(record)[0]?.text
  const empty = '아직 적지 않았어요'

  return (
    <div className={s.root} data-view={role === 'teacher' ? 'teacher' : view === null ? 'village' : String(view)}>
      <header className={s.top}>
        <div className={s.brand}>
          <button type="button" className={s.homeBtn} aria-label="마을로" onClick={() => goVillage()}>⌂ 마을</button>
          <span className={s.place} role="heading" aria-level={1}>{place}</span>
          <span className={s.sub}>{GROUP}모둠</span>
          <span className={s.tag}>{example ? '발표 예시 · 사전 예시 포함' : '발표 예시'}</span>
        </div>
        <span className={s.spacer} />
        <div className={s.right}>
          <span className={s.save}>{saveText}</span>
          {role === 'student' && lessonView === 5 ? (
            <div className={s.more} data-pop="helper">
              <button type="button" className={s.pill} aria-haspopup="dialog" aria-expanded={pop === 'helper'} onClick={() => setPop(p => (p === 'helper' ? null : 'helper'))}>💡 발표 도우미</button>
              {pop === 'helper' ? <Helper record={record} step={dstep} onFill={fill} onDone={() => setPop(null)} /> : null}
            </div>
          ) : null}
          {role === 'student' && lessonView === 5 && canCompare ? (
            <button type="button" className={s.pill} data-kind="go" onClick={toCompare}>두 설계 비교하기 ▶</button>
          ) : null}
          {role === 'student' && fbs.length > 0 ? (
            <button type="button" className={s.pill} data-attn={unread ? '1' : undefined} onClick={() => setDialog('questions')}>
              💬 선생님 질문{unanswered > 0 ? <span className={s.pillCount} aria-label={`답하지 않은 질문 ${unanswered}개`}>{unanswered}</span> : null}
            </button>
          ) : null}
          <div className={s.seg} role="group" aria-label="보는 사람" aria-keyshortcuts="T">
            <button type="button" aria-pressed={role === 'student'} onClick={() => setRole('student')}>학생</button>
            <button type="button" aria-pressed={role === 'teacher'} onClick={() => setRole('teacher')}>교사</button>
          </div>
          <div className={s.more} data-pop="menu">
            <button type="button" className={s.moreBtn} aria-haspopup="menu" aria-expanded={pop === 'menu'} onClick={() => setPop(p => (p === 'menu' ? null : 'menu'))}>더보기 ▾</button>
            {pop === 'menu' ? (
              <div className={s.menu} role="menu" aria-label="더보기">
                <h4>장면 이동</h4>
                <div className={s.sceneGrid}>
                  {scenes.map(sc => (
                    <button key={sc.id} type="button" role="menuitem" className={s.menuItem} disabled={!!sc.off} aria-current={sc.current ? 'true' : undefined}
                      onClick={() => { setPop(null); sc.go() }}>
                      {sc.label}{sc.off ? <small>{sc.off}</small> : null}
                    </button>
                  ))}
                </div>
                <hr />
                <h4>기록</h4>
                <button type="button" role="menuitem" className={s.menuItem} onClick={() => { setPop(null); resume.go() }}>
                  현재 기록으로 이동<small>지금까지 한 데까지 · {resume.label}</small>
                </button>
                <button type="button" role="menuitem" className={s.menuItem} disabled={!ex?.ok} onClick={() => { setPop(null); setDialog('example') }}>
                  사전 예시 불러오기<small>{ex?.ok ? '비어 있는 곳만 채워요' : ex?.reason}</small>
                </button>
                <button type="button" role="menuitem" className={s.menuItem} data-danger="1" onClick={() => { setPop(null); setDialog('reset') }}>
                  발표 처음부터<small>발표용 기록만 처음으로 되돌려요</small>
                </button>
                <hr />
                <h4>소리 · 저장</h4>
                <div className={s.menuRow}>
                  <label htmlFor="sc-volume">소리 크기</label>
                  <input id="sc-volume" type="range" min={0} max={100} defaultValue={60} disabled />
                </div>
                <p className={s.menuNote}>새 음원이 준비되면 사용할 수 있어요.</p>
                <p className={s.menuNote}>{saveText}</p>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      <main className={s.stage} ref={mainRef} tabIndex={-1}>
        <div className={cls(s.layer, hide(view !== null || role !== 'student'))}>
          <Village record={record} time={time} onTime={setTime} install={install} focus={resume.focus} banner={banner}
            onSite={openLesson} onRecords={() => setDialog('records')} onBridge={() => openCompare(0)} />
        </div>

        {lessonView !== null && lessonView !== 5 ? (
          <div key={`${GROUP}:${lessonView}`} className={cls(s.fill, hide(role !== 'student'))}>
            <ToolSlot {...toolProps(lessonView)} />
          </div>
        ) : null}

        <div ref={hostRef} className={cls(s.workshop, hide(lessonView !== 5 || role !== 'student'))}>
          <div className={s.ws}>
            <div className={s.condStrip} role="group" aria-label="이번 설계의 조건">
              <span className={s.condChip}><span>문제</span><b>{record.problem || empty}</b></span>
              <span className={s.condChip}><span>주민의 필요</span><b>{need || empty}</b></span>
              <span className={s.condChip}><span>시험 차량</span><b>{VEHICLE_LABEL[record.vehicle ?? 'ambulance']}</b></span>
            </div>
            <div className={s.wsBody}>
              {(opened5 || lessonView === 5) && !ws ? <BridgeStudio key={driveKey} {...toolProps(5)} /> : null}
            </div>
          </div>
        </div>

        {view === 'compare' ? (
          <div className={cls(s.layer, hide(role !== 'student'))}>
            <CompareFlow record={record} step={step} onStep={setStep} patch={patch}
              onConfirm={p => { plainPatch(p); finish(5); finish(6) }} goWorkshop={() => openLesson(5)} />
          </div>
        ) : null}

        {role === 'teacher' ? (
          <div className={s.layer}>
            <TeacherView record={record} done={progress.done} feedback={feedback} fbs={fbs} onStudent={() => setRole('student')} />
          </div>
        ) : null}
      </main>

      <footer className={s.bottom} hidden={!showFooter}>
        {foot.prev ? <button type="button" className={s.ghostBtn} onClick={foot.prev}>{foot.prevLabel}</button> : null}
        <div className={s.where}>
          <span className={s.whereText}>{foot.where}</span>
          {view === null ? (
            <>
              <span className={s.dots} role="img" aria-label={`완료한 차시 ${progress.done}개 중 6개`}>
                {LESSON_IDS.map(n => <i key={n} data-on={record.completed.includes(n) ? '1' : '0'} />)}
              </span>
              <span className={s.count}>설치한 다리 {install.state === 'installed' ? 1 : 0}/2</span>
            </>
          ) : null}
        </div>
        {foot.cta ? <button type="button" className={s.cta} disabled={foot.ctaDisabled} onClick={foot.cta}>{foot.ctaLabel} ▶</button> : null}
      </footer>

      {role === 'student' && lessonView !== null ? <AidWait guard={guard} /> : null}

      {dialog === 'questions' && feedback ? <QuestionDialog items={fbs} feedback={feedback} onClose={() => setDialog(null)} /> : null}
      {dialog === 'records' ? <RecordsDialog record={record} onClose={() => setDialog(null)} /> : null}
      {dialog === 'conditions' ? <ConditionsDialog record={record} onClose={() => setDialog(null)} onTake={() => { setDialog(null); openLesson(5) }} /> : null}
      {dialog === 'example' ? (
        <ConfirmDialog title="사전 예시 불러오기" confirmLabel="예시로 채우기" onConfirm={loadExample} onClose={() => setDialog(null)}>
          <p>실험 기록이 비어 있어서, 미리 계산해 둔 두 번의 실험과 설명 문장으로 빈 곳만 채워요. 이미 적은 글은 그대로 두고, 채운 뒤에도 고칠 수 있어요.</p>
          <p>발표 중에 직접 만든 결과는 덮어쓰지 않아요.</p>
        </ConfirmDialog>
      ) : null}
      {dialog === 'reset' ? (
        <ConfirmDialog title="발표 처음부터" confirmLabel="처음부터 다시" danger onConfirm={() => { setDialog(null); setResetting(true) }} onClose={() => setDialog(null)}>
          <p>8모둠 발표용 기록과 교사 질문, 보던 장면이 처음 상태로 돌아가요. 다른 모둠이나 다른 학급 기록은 건드리지 않아요.</p>
        </ConfirmDialog>
      ) : null}
    </div>
  )
}
