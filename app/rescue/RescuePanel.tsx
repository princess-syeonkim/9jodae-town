'use client'

import Image from 'next/image'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { AidProps, Decision } from '../shared/contract.ts'
import { ASSETS, type HelperMood } from '../shared/assets.ts'
import type { RescueRequest, RescueResponse, TeacherSettings } from './engine.ts'
import { coachLocked, REACTION_CHOICES, REACTION_TO_CHOICE, requestsAnswer } from './questions.ts'
import { finalizeDecision, onceDecision } from './decision.ts'
import { createRequestGate } from './gate.ts'
import { CARD_TEXT, RESIDENT_INFO, RESIDENT_LABEL, residentCard, ROLE_CARDS_LESSON6 } from './content.ts'
import { callRescue } from './client.ts'
import { cueLines, LEVEL_INFO, supportLevel, type SupportLevel } from './scaffold.ts'
import s from './RescuePanel.module.css'

// 한 화면에 구조대 캐릭터는 하나만: 가장 최근에 열린 패널이 캐릭터를 맡는다(가상 주민 패널은 제외).
const stack: symbol[] = []
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())
const subscribe = (f: () => void) => {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}
const topOwner = () => stack[stack.length - 1] ?? null

function Bunny({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <ellipse cx="22" cy="14" rx="6" ry="14" fill="#FFF8E9" stroke="#8a6a3b" strokeWidth="2" />
      <ellipse cx="42" cy="14" rx="6" ry="14" fill="#FFF8E9" stroke="#8a6a3b" strokeWidth="2" />
      <circle cx="32" cy="40" r="20" fill="#FFF8E9" stroke="#8a6a3b" strokeWidth="2" />
      <circle cx="25" cy="38" r="2.5" fill="#203C50" />
      <circle cx="39" cy="38" r="2.5" fill="#203C50" />
      <ellipse cx="32" cy="45" rx="3" ry="2" fill="#CE6251" />
    </svg>
  )
}

function Avatar({ src, size, fallback }: { src: string; size: number; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(false), [src])
  return (
    <span className={s.avatar} style={{ width: size, height: size }} aria-hidden="true">
      {failed ? fallback : <Image src={src} alt="" width={size} height={size} onError={() => setFailed(true)} />}
    </span>
  )
}

type View = { res: RescueResponse | null; loading: boolean }
const empty: View = { res: null, loading: false }
const blank = { evidence: '', reason: '', change: '' }

export default function RescuePanel(props: AidProps) {
  const { kind, resident, lesson, group, record, student, onDecision, onInterview } = props
  const inline = props.placement === 'inline'
  const [me] = useState(() => Symbol('rescue'))
  const owner = useSyncExternalStore(subscribe, topOwner, () => null)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>(empty)
  const [ask, setAsk] = useState('')
  const [asked, setAsked] = useState('')
  const [level, setLevel] = useState<SupportLevel | null>(null)
  const [reaction, setReaction] = useState<Decision['choice'] | null>(null)
  const [form, setForm] = useState(blank)
  const [formError, setFormError] = useState('')
  const [saved, setSaved] = useState(false)
  const [step, setStep] = useState(0)
  const [settings, setSettings] = useState<TeacherSettings>({ difficulty: 'standard', extra: [] })
  const [extraText, setExtraText] = useState('')
  const gate = useRef(createRequestGate())
  const emit = useRef<ReturnType<typeof onceDecision> | null>(null)

  useEffect(() => {
    if (kind === 'resident') return
    stack.push(me)
    notify()
    return () => {
      const i = stack.lastIndexOf(me)
      if (i >= 0) stack.splice(i, 1)
      notify()
    }
  }, [kind, me])

  // 역할·모둠·차시·주민이 바뀌면 이전 요청을 취소하고 화면 상태를 격리한다.
  const scope = `${kind}:${group}:${lesson}:${resident ?? ''}`
  useEffect(() => {
    gate.current.cancel()
    setView(empty)
    setLevel(null)
    setReaction(null)
    setForm(blank)
    setFormError('')
    setSaved(false)
    setAsk('')
    setAsked('')
    setStep(0)
    emit.current = null
  }, [scope])

  const call = useCallback(
    async (extra: Partial<RescueRequest>) => {
      const token = gate.current.begin(scope)
      setView((v) => ({ ...v, loading: true }))
      const req: RescueRequest = { kind, lesson, group, student, record, resident, ...extra }
      try {
        const res = await callRescue(req, token.signal)
        if (!gate.current.isCurrent(token)) return null
        setView({ res, loading: false })
        return res
      } catch {
        return null
      }
    },
    [scope, kind, lesson, group, student, record, resident],
  )

  const lock = useMemo(() => (kind === 'coach' ? coachLocked(lesson, student) : { locked: false, reason: '' }), [kind, lesson, student])
  const rec = useMemo(() => supportLevel(record, lesson), [record, lesson])
  const cues = useMemo(() => (kind === 'coach' && level === 1 ? cueLines(record, lesson) : []), [kind, level, record, lesson])

  const res = view.res
  const question = res && res.kind === 'coach' && !res.locked && res.type !== 'help' ? res.text : ''

  const reset = () => {
    setReaction(null)
    setSaved(false)
    setFormError('')
    setForm(blank)
    emit.current = onceDecision(onDecision)
  }

  const choose = async (lv: SupportLevel) => {
    reset()
    setLevel(lv)
    setAsked('')
    if (lv === 3) {
      setView(empty)
      return
    }
    await call({})
  }

  const checkMine = async () => {
    if (!form.evidence.trim() || !form.reason.trim()) {
      setFormError('근거가 있던 위치와 이유를 먼저 적어 주세요.')
      return
    }
    setFormError('')
    await call({ student: `${student}\n${form.evidence}\n${form.reason}` })
  }

  const askFree = async () => {
    const q = ask.trim()
    if (!q) return
    reset()
    setLevel((l) => l ?? rec.level)
    setAsked(q)
    if (await call({ ask: q })) setAsk('')
  }

  const saveDecision = () => {
    if (!res || !reaction) return
    const d = finalizeDecision({ lesson, student, question: res.text, choice: reaction, source: res.source, ...form })
    if (!d.ok) {
      setFormError(d.missing.includes('evidence') ? '근거가 있던 위치를 한 줄로 적어 주세요.' : '그렇게 생각한 이유를 한 줄로 적어 주세요.')
      return
    }
    setFormError('')
    if (emit.current?.({ ...d.decision, level: level ?? rec.level })) setSaved(true)
  }

  const askResident = async () => {
    const q = ask.trim()
    if (!q || !resident) return
    const r = await call({ ask: q })
    if (r) {
      onInterview({ resident, ask: q, answer: r.text, source: r.source })
      setAsk('')
    }
  }

  const isOwner = kind === 'resident' || owner === me
  if (!inline && !isOwner) return null

  const mood: HelperMood = view.loading
    ? 'think'
    : saved
      ? 'end'
      : res?.fallbackReason === 'http'
        ? 'retry'
        : question && level === 1
          ? 'compare'
          : question
            ? 'clue'
            : 'idle'
  const heading =
    kind === 'resident' && resident
      ? `${RESIDENT_INFO[resident].name}`
      : { coach: '구조대 토끼', resident: '가상 주민', teacher: '교사용 도우미', tour: '체험판 안내' }[kind]
  const avatar =
    kind === 'resident' ? (
      resident ? <Avatar src={ASSETS.resident[resident]} size={inline ? 52 : 40} fallback={<span className={s.initial}>{RESIDENT_INFO[resident].name[0]}</span>} /> : null
    ) : isOwner ? (
      <Avatar src={ASSETS.helper[mood]} size={inline ? 52 : 40} fallback={<Bunny size={inline ? 44 : 36} />} />
    ) : null

  const tag = res && <span className={s.tag}>{res.source === 'live' ? 'AI 연결' : '질문 카드'}</span>

  const coachSay =
    question ||
    (res?.type === 'help' ? res.text : '') ||
    (res?.locked ? `🔒 ${res.lockReason ?? lock.reason}` : '') ||
    (lock.locked ? `🔒 ${lock.reason}` : '') ||
    (level === 3 ? '네 판단과 근거를 먼저 적어 줘. 그다음 확인 질문 하나만 할게.' : '네 글을 읽고 질문 하나만 할게. 도움 받는 방법을 골라 줘.')

  const coach = (
    <>
      <p className={s.say} aria-live="polite">{coachSay}</p>
      {question && asked && requestsAnswer(asked) && <p className={s.note}>정답 대신 함께 찾아볼 질문을 건넸어요. 판단은 네가 해요.</p>}
      {res?.fallbackReason === 'http' && <p className={s.note}>연결이 어려워 질문 카드로 이어 가요.</p>}
      {!lock.locked && (
        <>
          <div className={s.levels} role="group" aria-label="도움 받는 방법">
            {([1, 2, 3] as const).map((lv) => (
              <button key={lv} type="button" className={s.level} aria-pressed={level === lv} disabled={view.loading} onClick={() => choose(lv)}>
                <b>{LEVEL_INFO[lv].choice}</b>
                <small>
                  {LEVEL_INFO[lv].label}
                  {rec.level === lv && <em className={s.badge}>추천</em>}
                </small>
              </button>
            ))}
          </div>
          {level === null && <p className={s.note}>{rec.reason}</p>}
        </>
      )}
      {cues.length > 0 && (
        <div className={s.cue}>
          <strong>우리 기록에서 다시 볼 곳</strong>
          <ul>
            {cues.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
      {level === 3 && !question && !lock.locked && (
        <div className={s.form}>
          <label>근거가 있던 위치<input value={form.evidence} onChange={(e) => setForm({ ...form, evidence: e.target.value })} placeholder="예: 그래프의 가운데 구간" /></label>
          <label>그렇게 판단한 이유<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
          {formError && <p className={s.note} role="alert">{formError}</p>}
          <button type="button" className={s.btn} disabled={view.loading} onClick={checkMine}>확인 질문 받기</button>
        </div>
      )}
      {question && !saved && !lock.locked && (
        <div className={s.row} role="group" aria-label="질문에 대한 내 생각">
          {REACTION_CHOICES.map((c) => (
            <button key={c} type="button" className={s.btn} aria-pressed={reaction === REACTION_TO_CHOICE[c]} onClick={() => setReaction(REACTION_TO_CHOICE[c])}>{c}</button>
          ))}
        </div>
      )}
      {question && reaction && !saved && !lock.locked && (
        <div className={s.form}>
          <label>근거가 있던 위치<input value={form.evidence} onChange={(e) => setForm({ ...form, evidence: e.target.value })} /></label>
          <label>그렇게 생각한 이유<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
          <label>생각이 바뀐 점 (선택)<input value={form.change} onChange={(e) => setForm({ ...form, change: e.target.value })} /></label>
          {formError && <p className={s.note} role="alert">{formError}</p>}
          <button type="button" className={s.btn} onClick={saveDecision}>기록하기</button>
        </div>
      )}
      {saved && <p className={s.note}>생각과 이유를 기록했어요. 필요하면 다른 방법으로 다시 물어봐도 돼요.</p>}
      <div className={s.row}>
        <input aria-label="자유 질문" placeholder="궁금한 것을 물어봐요" value={ask} maxLength={120} onChange={(e) => setAsk(e.target.value)} />
        <button type="button" className={s.btn} disabled={!ask.trim() || view.loading} onClick={askFree}>물어보기</button>
        <button type="button" className={s.btn} disabled={view.loading} onClick={() => call({ mode: 'help' })}>화면 도움</button>
      </div>
    </>
  )

  const residentBody =
    lesson === 6 ? (
      <>
        <p className={s.say}>{CARD_TEXT.roleCards}</p>
        <p className={s.tag}>{CARD_TEXT.roleCardsLabel}</p>
        <ul className={s.cards}>
          {ROLE_CARDS_LESSON6.map((c) => <li key={c.resident}><strong>{c.title}</strong> {c.text}</li>)}
        </ul>
      </>
    ) : lesson !== 2 || !resident ? (
      <p className={s.say}>{CARD_TEXT.residentClosed}</p>
    ) : (
      <>
        <p className={s.tag}>{RESIDENT_LABEL}</p>
        <p className={s.say} aria-live="polite">{res?.text ?? residentCard(resident, '')}</p>
        <div className={s.row}>
          <input aria-label="주민에게 질문" placeholder="언제·어디서·얼마나를 넣어 물어봐요" value={ask} maxLength={120} onChange={(e) => setAsk(e.target.value)} />
          <button type="button" className={s.btn} disabled={!ask.trim() || view.loading} onClick={askResident}>질문하기</button>
        </div>
      </>
    )

  const teacherBody = (
    <>
      <p className={s.say} aria-live="polite">{res?.text ? `추천 발문: ${res.text}` : '현재 모둠 기록을 보고 발문 하나를 추천해요.'}</p>
      {res?.evidence?.map((e) => <p key={e} className={s.note}>근거: {e}</p>)}
      <div className={s.form}>
        <label>발문 난이도
          <select value={settings.difficulty} onChange={(e) => setSettings({ ...settings, difficulty: e.target.value as TeacherSettings['difficulty'] })}>
            <option value="basic">기본</option><option value="standard">표준</option><option value="deep">심화</option>
          </select>
        </label>
        <label>추가 기준 (선택)<input value={extraText} maxLength={40} onChange={(e) => setExtraText(e.target.value)} /></label>
        <p className={s.note}>{res?.settings?.scope === 'teacher' ? '교사 설정' : '로컬 시연 설정'} · 안전 규칙은 해제할 수 없어요.</p>
        <button type="button" className={s.btn} disabled={view.loading} onClick={() => call({ teacher: { difficulty: settings.difficulty, extra: extraText.trim() ? [extraText.trim()] : [] } })}>발문 추천받기</button>
      </div>
    </>
  )

  const tourBody = (
    <>
      <p className={s.say} aria-live="polite">{res?.text ?? '처음이시군요. 수업 목적부터 한 가지씩 안내할게요.'}</p>
      {res?.suggestion && <p className={s.note}>{res.suggestion.text}</p>}
      <div className={s.row}>
        <button type="button" className={s.btn} disabled={view.loading} onClick={async () => { const r = await call({ tourStep: step }); if (r) setStep(Math.min(step + 1, (r.stepCount ?? 1) - 1)) }}>안내 보기</button>
        <input aria-label="궁금한 점" value={ask} maxLength={80} onChange={(e) => setAsk(e.target.value)} />
        <button type="button" className={s.btn} disabled={!ask.trim() || view.loading} onClick={() => call({ ask: ask.trim() })}>물어보기</button>
      </div>
    </>
  )

  const body = (
    <div className={s.body}>
      {kind === 'coach' ? coach : kind === 'resident' ? residentBody : kind === 'teacher' ? teacherBody : tourBody}
      {view.loading && <p className={s.note}>생각하는 중…</p>}
    </div>
  )

  if (inline) {
    return (
      <section className={s.inline} aria-label={heading}>
        <header className={s.top}>
          {avatar}
          <strong>{heading}</strong>
          {tag}
        </header>
        {body}
      </section>
    )
  }

  return (
    <aside className={s.dock} aria-label={heading}>
      {open && (
        <section className={s.bubble} role="dialog" aria-modal="false">
          <header className={s.head}>
            <strong>{heading}</strong>
            {tag}
            <button type="button" className={s.btn} onClick={() => setOpen(false)} aria-label="접기">접기</button>
          </header>
          {body}
        </section>
      )}
      <button type="button" className={s.rabbit} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? `${heading} 접기` : `${heading} 열기`}>
        {avatar ?? <Bunny size={36} />}
        <span>{open ? '접기' : '다시 보기'}</span>
      </button>
    </aside>
  )
}
