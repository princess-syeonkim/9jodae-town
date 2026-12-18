'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AidProps, Decision } from '../shared/contract'
import RescuePanel from '../rescue/RescuePanel'
import { createAidClient, type AidAnswer, type Fetcher, chooseCoachText } from './api'
import { fadingOffer, planCoach, SUPPORT_LABEL, askedForAnswer, type SupportEvent, type SupportMode } from './coach'
import type { FeedbackAdapter, TeacherFeedback } from './feedback'
import { makeJudgment } from './judgment'
import s from './inquiry.module.css'
export type InquiryAidProps = AidProps & {
  /** 호스트가 주입하는 교사 피드백 저장소. 없으면 교사 발문 영역을 숨긴다. */
  feedback?: FeedbackAdapter
  cls?: string
  /** 테스트용. 기본은 브라우저 fetch로 /api/rescue를 부른다. */
  fetcher?: Fetcher
}

const CHOICES: { id: Decision['choice']; label: string }[] = [
  { id: 'accept', label: '생각이 바뀌었어요' },
  { id: 'hold', label: '더 확인할래요' },
  { id: 'reject', label: '제 생각은 달라요' },
]

const drafts = new Map<string, { ask: string; evidence: string; reason: string; change: string }>()
const defaultFetcher: Fetcher = (url, init) => fetch(url, init)

function Coach(p: InquiryAidProps) {
  const { lesson, group, record, student, onDecision, feedback, cls = 'class', fetcher } = p
  const dkey = `${group}:${lesson}`
  const saved0 = drafts.get(dkey)
  const [support, setSupport] = useState<SupportMode>('together')
  const [ask, setAsk] = useState(saved0?.ask ?? '')
  const [evidence, setEvidence] = useState(saved0?.evidence ?? '')
  const [reason, setReason] = useState(saved0?.reason ?? '')
  const [change, setChange] = useState(saved0?.change ?? '')
  const [choice, setChoice] = useState<Decision['choice'] | null>(null)
  const [answer, setAnswer] = useState<AidAnswer | null>(null)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [events, setEvents] = useState<SupportEvent[]>([])
  const [fb, setFb] = useState<TeacherFeedback[]>([])
  const [replies, setReplies] = useState<Record<string, string>>({})
  const [savedQ, setSavedQ] = useState<string | null>(null)
  const saving = useRef(false)
  const client = useMemo(() => createAidClient(fetcher ?? defaultFetcher), [fetcher])

  useEffect(() => { drafts.set(dkey, { ask, evidence, reason, change }) }, [dkey, ask, evidence, reason, change])
  // 모둠·차시가 바뀌면 진행 중인 요청을 버려, 늦게 온 응답이 다른 모둠 화면에 나타나지 않게 한다.
  useEffect(() => () => client.cancel(), [dkey, client])
  useEffect(() => {
    setAnswer(null); setMsg(''); setSavedQ(null); setChoice(null); setLoading(false)
    const d = drafts.get(dkey)
    setAsk(d?.ask ?? ''); setEvidence(d?.evidence ?? ''); setReason(d?.reason ?? ''); setChange(d?.change ?? '')
  }, [dkey])
  useEffect(() => {
    if (!feedback) return
    const load = () => setFb(feedback.list(cls, group))
    load()
    return feedback.subscribe(load)
  }, [feedback, cls, group])

  const plan = useMemo(() => planCoach({ lesson, record, student, ask, support }), [lesson, record, student, ask, support])
  const shown = plan.state === 'ready' ? (answer ? chooseCoachText(answer, plan) : { text: plan.card, source: 'card' as const }) : null
  const offer = fadingOffer(events, false)
  const push = (e: SupportEvent) => setEvents((x) => [...x, e])

  const request = useCallback(async () => {
    if (plan.state !== 'ready' || loading) return
    if (askedForAnswer(ask)) push('unclear-question')
    const token = client.begin(dkey)
    setLoading(true)
    const ans = await client.call(token, { kind: 'coach', lesson, group, student, record, ask: ask || undefined }, plan.card)
    if (ans === null) return
    setAnswer(ans)
    setLoading(false)
  }, [plan, loading, ask, client, dkey, lesson, group, student, record])

  const save = () => {
    if (saving.current || !shown) return
    const r = makeJudgment({ lesson, student, question: shown.text, source: shown.source, choice, evidence, reason, change, record })
    if (!r.ok) {
      setMsg(r.reason === 'duplicate' ? '이미 저장한 판단이에요.' : '선택, 근거, 이유를 모두 적어야 저장돼요.')
      if (r.reason === 'missing') push('empty-evidence')
      return
    }
    saving.current = true
    onDecision(r.decision)
    setSavedQ(shown.text)
    setMsg('판단이 저장됐어요. 교사가 볼 수 있어요.')
    saving.current = false
  }

  const confirmFb = (f: TeacherFeedback) => { feedback?.confirm(f.messageId, Date.now()); if (feedback) setFb(feedback.list(cls, group)) }
  const sendReply = (f: TeacherFeedback) => { feedback?.reply(f.messageId, replies[f.messageId] ?? '', Date.now()); setReplies((r) => ({ ...r, [f.messageId]: '' })); if (feedback) setFb(feedback.list(cls, group)) }

  return (
    <section className={s.panel} aria-label="탐구 도우미">
      <header className={s.head}>
        <strong>탐구 도우미</strong>
        <span className={s.badge}>{shown ? (shown.source === 'live' ? 'AI 연결' : '질문 카드') : '잠금'}</span>
      </header>

      {plan.state === 'locked' ? (
        <div className={s.lock} role="status">
          <p>{/해석/.test(plan.focus) ? '결과에 대한 네 해석을 먼저 적어 봐.' : `${plan.focus}에 네 생각을 먼저 적어 봐.`} 다 쓰면 질문이 열려요.</p>
        </div>
      ) : (
        <>
          <div className={s.modes} role="group" aria-label="도움 방식">
            {(Object.keys(SUPPORT_LABEL) as SupportMode[]).map((m) => (
              <button key={m} type="button" className={s.btn} aria-pressed={support === m} onClick={() => { setSupport(m); push(m) }}>{SUPPORT_LABEL[m]}</button>
            ))}
          </div>
          {offer && <p className={s.sub} role="status">{offer.text}</p>}
          {plan.quote && <p className={s.sub}>네가 쓴 표현: “{plan.quote}”</p>}
          {plan.redirect && <p className={s.sub} role="status">{plan.redirect}</p>}
          <p className={`${s.q} ${s.aiq}`} data-testid="question">{shown?.text}</p>
          {support === 'together' && plan.cue && !plan.redirect && <p className={s.sub}>{plan.cue}</p>}
          {plan.evidence.facts.length > 0 && (
            <details className={s.facts}>
              <summary>원자료 다시 확인</summary>
              <ul>{plan.evidence.facts.map((f, i) => <li key={i}>{f}</li>)}</ul>
            </details>
          )}
          <div className={s.askrow}>
            <label className={s.lab}>AI에게 묻기
              <input className={s.input} value={ask} maxLength={200} onChange={(e) => setAsk(e.target.value)} placeholder="궁금한 것을 적어 봐" />
            </label>
            <button type="button" className={s.btn} onClick={request} disabled={loading}>{loading ? '생각 중…' : '질문 받기'}</button>
          </div>
          {answer?.fallbackReason && <p className={s.sub} role="status">AI 연결 없이 질문 카드로 안내했어요.</p>}

          <fieldset className={s.judge} disabled={savedQ !== null}>
            <legend>{savedQ !== null ? '내 판단 · 저장됨' : '내 판단'}</legend>
            <div className={s.modes}>
              {CHOICES.map((c) => (
                <button key={c.id} type="button" className={s.btn} aria-pressed={choice === c.id} onClick={() => setChoice(c.id)}>{c.label}</button>
              ))}
            </div>
            <div className={s.pair}>
              <label className={s.lab}>근거(어느 자료를 봤어?)<input className={s.input} value={evidence} maxLength={200} onChange={(e) => setEvidence(e.target.value)} /></label>
              <label className={s.lab}>이유<input className={s.input} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></label>
            </div>
            <div className={s.askrow}>
              <label className={s.lab}>바꿀 점(선택)<input className={s.input} value={change} maxLength={200} onChange={(e) => setChange(e.target.value)} /></label>
              <button type="button" className={`${s.btn} ${s.primary}`} onClick={save}>{savedQ !== null ? '저장됨 ✓' : '판단 저장'}</button>
            </div>
          </fieldset>
          {msg && <p className={s.sub} role="status">{msg}</p>}
        </>
      )}

      {feedback && fb.length > 0 && (
        <div className={s.fb} aria-label="교사 발문">
          {fb.map((f) => (
            <div key={f.messageId}>
              <p className={s.q}>교사: {f.body}</p>
              {f.confirmedAt === null ? <button type="button" className={s.btn} onClick={() => confirmFb(f)}>읽었어요</button> : null}
              {f.studentReply ? <p className={s.sub}>내 답: {f.studentReply.text}</p> : (
                <>
                  <input className={s.input} aria-label="교사 발문에 답하기" value={replies[f.messageId] ?? ''} onChange={(e) => setReplies((r) => ({ ...r, [f.messageId]: e.target.value }))} />
                  <button type="button" className={s.btn} onClick={() => sendReply(f)}>답 보내기</button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** BRIDGE TOWN의 aid 슬롯에 그대로 꽂는 진입 컴포넌트. coach는 새 UI, 나머지는 구조대 패널을 쓴다. */
export default function InquiryAid(p: InquiryAidProps) {
  if (p.kind === 'coach') return <Coach key={`${p.group}:${p.lesson}`} {...p} />
  return <RescuePanel {...p} />
}
