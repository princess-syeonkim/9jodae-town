'use client'

import { useEffect, useMemo, useState } from 'react'
import type { Decision, Interview, Record6 } from '../../shared/contract'
import InquiryAid from '../InquiryAid'
import TeacherReview from '../TeacherReview'
import Portfolio from '../Portfolio'
import AssessmentPanel from '../AssessmentPanel'
import RetestPanel from '../RetestPanel'
import { createLocalFeedbackAdapter, buildTimeline, type FeedbackAdapter } from '../feedback'
import { emptyAssessments, restoreRecord, type Assessments } from '../assessment'
import { demoBeforeRetest } from '../scenario'
import s from '../inquiry.module.css'

const GROUP = 1
const CLS = 'check'
type Tab = 'student' | 'assess' | 'teacher' | 'portfolio'
const TABS: { id: Tab; label: string }[] = [
  { id: 'student', label: '학생 화면' },
  { id: 'assess', label: '평가 입력' },
  { id: 'teacher', label: '교사 화면' },
  { id: 'portfolio', label: '포트폴리오' },
]

// 동료평가 시연용 다른 모둠의 공개 제안서(가상 데이터)
const OTHERS: Partial<Record<number, Record6>> = {
  2: restoreRecord({ proposal: '복구 대상: 시장길 다리 / 자원: 막대 18개 / 한계: 바람은 검사하지 못했어요.' }),
  3: restoreRecord({ proposal: '복구 대상: 학교 앞 다리 / 자원: 막대 15개 / 한계: 무거운 차는 확인 전이에요.' }),
}

/** 검사용 어댑터에 변경 알림을 덧붙여, 같은 탭 안의 발문·답이 곧바로 타임라인에 나타나게 한다. */
function withNotify(base: FeedbackAdapter, bump: () => void): FeedbackAdapter {
  return {
    ...base,
    send: (d) => { const r = base.send(d); bump(); return r },
    confirm: (id, at) => { base.confirm(id, at); bump() },
    reply: (id, t, at) => { base.reply(id, t, at); bump() },
  }
}

/** 독립 검사 화면. 호스트의 저장소·인증 없이 한 모둠(1모둠)의 시연 기록만 메모리에서 다룬다. */
export default function CheckClient() {
  const [rec, setRec] = useState<Record6>(() => demoBeforeRetest(GROUP).rec)
  const [student, setStudent] = useState('')
  const [tab, setTab] = useState<Tab>('student')
  const [version, setVersion] = useState(0)
  const [tick, setTick] = useState(0)
  const [assess, setAssess] = useState<Assessments>(emptyAssessments)
  const [audience, setAudience] = useState<'teacher' | 'public'>('teacher')
  const [feedback, setFeedback] = useState<FeedbackAdapter | null>(null)

  // localStorage는 브라우저에서만 있으므로 렌더 중이 아니라 마운트 뒤에 연결한다(서버·클라이언트 첫 화면이 같아야 한다).
  useEffect(() => {
    setFeedback(withNotify(createLocalFeedbackAdapter(window.localStorage, 'ih-check', { localVerification: true }), () => setTick((t) => t + 1)))
  }, [])

  const list = useMemo(() => (feedback ? feedback.list(CLS, GROUP) : []), [feedback, tick])
  const timeline = useMemo(() => buildTimeline(rec, list), [rec, list])
  const replied = list.some((f) => f.studentReply)

  const onDecision = (d: Decision) => setRec((r) => ({ ...r, decisions: [...r.decisions, d] }))
  const onInterview = (v: Interview) => setRec((r) => ({ ...r, interviews: [...r.interviews, v] }))
  const reset = () => { setRec(demoBeforeRetest(GROUP).rec); setStudent(''); setAssess(emptyAssessments()); setVersion((v) => v + 1); window.localStorage.removeItem('ih-check:feedback'); setTick((t) => t + 1) }

  return (
    <div className={s.shell}>
      <header className={s.top}>
        <h1 className={s.title}>InquiryHub 독립 검사 (1모둠, 로컬 검증 전용)</h1>
        <nav className={s.modes} aria-label="화면 선택">
          {TABS.map((t) => (
            <button key={t.id} type="button" className={s.btn} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
          <button type="button" className={s.btn} onClick={reset}>처음부터</button>
        </nav>
      </header>
      <main className={s.body}>
        {tab === 'student' && (
          <div className={s.sgrid}>
              <section className={`${s.card} ${s.aInterp}`}>
                <h2>5차시 결과 해석</h2>
                <label className={s.lab}>내가 쓴 글
                  <textarea className={`${s.input} ${s.area}`} value={student} onChange={(e) => setStudent(e.target.value)} data-testid="interp" />
                </label>
              </section>
              <section className={`${s.card} ${s.aFlow}`}>
                <h2>탐구 흐름</h2>
                <ol className={s.tl} data-testid="timeline">
                  {timeline.map((t, i) => <li key={i} data-kind={t.kind}><span className={s.tag}>{t.lesson}차시</span>{t.label}: {t.text}</li>)}
                </ol>
              </section>
              <div className={s.aRetest}><RetestPanel record={rec} enabled={replied} onRecord={setRec} /></div>
              <div className={s.aAid}><InquiryAid key={version} kind="coach" lesson={5} group={GROUP} record={rec} student={student} onDecision={onDecision} onInterview={onInterview} feedback={feedback ?? undefined} cls={CLS} /></div>
          </div>
        )}
        {tab === 'assess' && (
          <AssessmentPanel
            record={rec} groups={OTHERS} me={GROUP} value={assess} onChange={setAssess}
            onProposal={(patch) => setRec((r) => ({ ...r, ...patch }))}
            onReflection={(reflection) => setRec((r) => ({ ...r, reflection }))}
          />
        )}
        {tab === 'teacher' && (
          <div className={s.duo}>
            {feedback && <TeacherReview record={rec} cls={CLS} group={GROUP} feedback={feedback} />}
            <Portfolio record={{ ...rec, interpretation: student }} assessments={assess} feedbacks={list} audience="teacher" />
          </div>
        )}
        {tab === 'portfolio' && (
          <div className={s.col} style={{ maxWidth: 900, margin: '0 auto' }}>
            <div className={`${s.modes} ${s.noprint}`} role="group" aria-label="보기 대상">
              <button type="button" className={s.btn} aria-pressed={audience === 'public'} onClick={() => setAudience('public')}>공개용</button>
              <button type="button" className={s.btn} aria-pressed={audience === 'teacher'} onClick={() => setAudience('teacher')}>교사용</button>
            </div>
            <Portfolio record={{ ...rec, interpretation: student }} assessments={assess} feedbacks={list} audience={audience} />
          </div>
        )}
      </main>
    </div>
  )
}
