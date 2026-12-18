'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AidProps, Decision } from '../shared/contract.ts'
import type { RescueResponse, TeacherSettings } from './engine.ts'
import { coachLocked, decideQuestionType, pickQuote, questionCard, REACTION_CHOICES, REACTION_TO_CHOICE, runsOf } from './questions.ts'
import { finalizeDecision, onceDecision } from './decision.ts'
import { createRequestGate } from './gate.ts'
import { RESIDENT_INFO, RESIDENT_LABEL, ROLE_CARDS_LESSON6 } from './content.ts'
import s from './RescuePanel.module.css'

// 한 화면에 토끼는 하나만 그린다.
const owners = new Set<symbol>()

function Bunny({ small }: { small?: boolean }) {
  return (
    <svg viewBox="0 0 64 64" width={small ? 36 : 52} height={small ? 36 : 52} aria-hidden="true">
      <ellipse cx="22" cy="14" rx="6" ry="14" fill="#FFF8E9" stroke="#8a6a3b" strokeWidth="2" />
      <ellipse cx="42" cy="14" rx="6" ry="14" fill="#FFF8E9" stroke="#8a6a3b" strokeWidth="2" />
      <circle cx="32" cy="40" r="20" fill="#FFF8E9" stroke="#8a6a3b" strokeWidth="2" />
      <circle cx="25" cy="38" r="2.5" fill="#203C50" />
      <circle cx="39" cy="38" r="2.5" fill="#203C50" />
      <ellipse cx="32" cy="45" rx="3" ry="2" fill="#CE6251" />
    </svg>
  )
}

type View = { res: RescueResponse | null; loading: boolean; error: string }
const empty: View = { res: null, loading: false, error: '' }

export default function RescuePanel(props: AidProps) {
  const { kind, resident, lesson, group, record, student, onDecision, onInterview } = props
  const id = useRef(Symbol('rescue'))
  const [primary, setPrimary] = useState(false)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>(empty)
  const [ask, setAsk] = useState('')
  const [reaction, setReaction] = useState<'accept' | 'hold' | 'reject' | null>(null)
  const [form, setForm] = useState({ evidence: '', reason: '', change: '' })
  const [formError, setFormError] = useState('')
  const [saved, setSaved] = useState(false)
  const [step, setStep] = useState(0)
  const [settings, setSettings] = useState<Partial<TeacherSettings>>({ difficulty: 'standard', extra: [] })
  const [extraText, setExtraText] = useState('')
  const gate = useRef(createRequestGate())
  const emit = useRef<ReturnType<typeof onceDecision> | null>(null)

  useEffect(() => {
    const me = id.current
    if (owners.size === 0) {
      owners.add(me)
      setPrimary(true)
    }
    return () => {
      owners.delete(me)
      setPrimary(false)
    }
  }, [])

  // 역할·모둠·차시가 바뀌면 이전 응답을 취소하고 화면 상태를 격리한다.
  const scope = `${kind}:${group}:${lesson}:${resident ?? ''}`
  useEffect(() => {
    gate.current.cancel()
    setView(empty)
    setReaction(null)
    setForm({ evidence: '', reason: '', change: '' })
    setFormError('')
    setSaved(false)
    setAsk('')
    setStep(0)
    emit.current = null
  }, [scope])

  const call = useCallback(
    async (extra: Record<string, unknown>) => {
      const token = gate.current.begin(scope)
      setView((v) => ({ ...v, loading: true, error: '' }))
      try {
        const r = await fetch('/api/rescue', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ kind, lesson, group, student, record, resident, ...extra }),
          signal: token.signal,
        })
        const j = (await r.json()) as RescueResponse | { ok: false }
        if (!gate.current.isCurrent(token)) return null
        if (!j.ok) throw new Error('bad')
        setView({ res: j, loading: false, error: '' })
        return j
      } catch {
        if (!gate.current.isCurrent(token)) return null
        // 서버에 닿지 못해도 같은 유형의 카드로 이어 간다.
        if (kind === 'coach') {
          const ask2 = typeof extra.ask === 'string' ? extra.ask : ''
          const type = decideQuestionType({ lesson, record, student, ask: ask2 })
          const quote = pickQuote(student)
          const local: RescueResponse = {
            ok: true, kind: 'coach', source: 'card', type, quote, locked: false, options: [],
            text: questionCard(type, quote, runsOf(record).length >= 2), fallbackReason: 'not-configured',
          }
          setView({ res: local, loading: false, error: '' })
          return local
        }
        setView({ res: null, loading: false, error: '지금은 연결이 어려워요. 잠시 뒤에 다시 눌러 주세요.' })
        return null
      }
    },
    [scope, kind, lesson, group, student, record, resident],
  )

  const lock = useMemo(() => (kind === 'coach' ? coachLocked(lesson, student) : { locked: false, reason: '' }), [kind, lesson, student])

  const newQuestion = async () => {
    setReaction(null)
    setSaved(false)
    setForm({ evidence: '', reason: '', change: '' })
    emit.current = onceDecision(onDecision)
    await call({})
  }

  const saveDecision = () => {
    const res = view.res
    if (!res || !reaction) return
    const d = finalizeDecision({
      lesson, student, question: res.text, choice: reaction, source: res.source, ...form,
    } as Partial<Decision> & { lesson: typeof lesson })
    if (!d.ok) {
      setFormError(d.missing.includes('evidence') ? '근거가 있던 위치를 한 줄로 적어 주세요.' : '그렇게 생각한 이유를 한 줄로 적어 주세요.')
      return
    }
    setFormError('')
    if (emit.current?.(d.decision)) setSaved(true)
  }

  if (!primary) return null

  const res = view.res
  const heading = { coach: '구조대 토끼', resident: '가상 주민', teacher: '교사용 도우미', tour: '마을 안내' }[kind]

  return (
    <aside className={s.dock} aria-label={heading}>
      {open && (
        <section className={s.bubble} role="dialog" aria-modal="false" aria-live="polite">
          <header className={s.head}>
            <strong>{heading}</strong>
            {res && <span className={s.tag}>{res.source === 'live' ? 'AI 연결' : '카드 질문'}</span>}
            <button type="button" className={s.btn} onClick={() => setOpen(false)} aria-label="접기">접기</button>
          </header>
          <div className={s.body}>
            {kind === 'coach' && (
              <>
                {lock.locked ? (
                  <p>🔒 {lock.reason}</p>
                ) : res?.text ? (
                  <p>{res.text}</p>
                ) : (
                  <p>네 글을 읽어 보고 질문 하나만 할게.</p>
                )}
                {res?.fallbackReason && <p className={s.note}>카드 질문으로 이어 가고 있어요.</p>}
                <div className={s.row}>
                  <button type="button" className={s.btn} disabled={lock.locked || view.loading} onClick={newQuestion}>같이 찾아줘</button>
                  <button type="button" className={s.btn} disabled={view.loading} onClick={() => call({ mode: 'help' })}>화면 도움</button>
                  <button type="button" className={s.btn} onClick={() => setOpen(false)}>내가 해볼게</button>
                </div>
                {res?.text && !lock.locked && !res.locked && (
                  <div className={s.row} role="group" aria-label="내 생각">
                    {REACTION_CHOICES.map((c) => (
                      <button key={c} type="button" className={s.btn} aria-pressed={reaction === REACTION_TO_CHOICE[c]} onClick={() => setReaction(REACTION_TO_CHOICE[c])}>{c}</button>
                    ))}
                  </div>
                )}
                {reaction && !saved && (
                  <div className={s.form}>
                    <label>근거가 있던 위치<input value={form.evidence} onChange={(e) => setForm({ ...form, evidence: e.target.value })} /></label>
                    <label>그렇게 생각한 이유<input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></label>
                    <label>생각이 바뀐 점 (선택)<input value={form.change} onChange={(e) => setForm({ ...form, change: e.target.value })} /></label>
                    {formError && <p className={s.note} role="alert">{formError}</p>}
                    <button type="button" className={s.btn} onClick={saveDecision}>기록하기</button>
                  </div>
                )}
                {saved && <p className={s.note}>생각과 이유를 기록했어요.</p>}
              </>
            )}
            {kind === 'resident' &&
              (lesson === 6 ? (
                <ul className={s.cards}>
                  <li><em>가상 주민 역할 카드</em></li>
                  {ROLE_CARDS_LESSON6.map((c) => <li key={c.resident}><strong>{c.title}</strong> {c.text}</li>)}
                </ul>
              ) : lesson !== 2 || !resident ? (
                <p>주민 인터뷰는 2차시에서 열려요.</p>
              ) : (
                <>
                  <p className={s.tag}>{RESIDENT_LABEL}: {RESIDENT_INFO[resident].name}</p>
                  {res?.text && <p>{res.text}</p>}
                  <div className={s.row}>
                    <input aria-label="주민에게 질문" value={ask} maxLength={120} onChange={(e) => setAsk(e.target.value)} />
                    <button type="button" className={s.btn} disabled={!ask.trim() || view.loading} onClick={async () => {
                      const q = ask.trim()
                      const r = await call({ ask: q })
                      if (r) { onInterview({ resident, ask: q, answer: r.text, source: r.source }); setAsk('') }
                    }}>질문하기</button>
                  </div>
                </>
              ))}
            {kind === 'teacher' && (
              <>
                {res?.text ? <p>추천 발문: {res.text}</p> : <p>현재 모둠 기록을 보고 발문 하나를 추천해요.</p>}
                {res?.evidence?.map((e) => <p key={e} className={s.note}>근거: {e}</p>)}
                <div className={s.form}>
                  <label>발문 난이도
                    <select value={settings.difficulty} onChange={(e) => setSettings({ ...settings, difficulty: e.target.value as TeacherSettings['difficulty'] })}>
                      <option value="basic">기본</option><option value="standard">표준</option><option value="deep">심화</option>
                    </select>
                  </label>
                  <label>추가 기준 (선택)<input value={extraText} maxLength={40} onChange={(e) => setExtraText(e.target.value)} /></label>
                  <p className={s.note}>{res?.settings?.scope === 'teacher' ? '교사 설정' : '로컬 시연 설정'} · 안전 규칙은 해제할 수 없어요.</p>
                  <button type="button" className={s.btn} onClick={() => call({ teacher: { difficulty: settings.difficulty, extra: extraText.trim() ? [extraText.trim()] : [] } })}>발문 추천받기</button>
                </div>
              </>
            )}
            {kind === 'tour' && (
              <>
                {res?.text ? <p>{res.text}</p> : <p>처음이시군요. 수업 목적부터 한 가지씩 안내할게요.</p>}
                {res?.suggestion && <p className={s.note}>{res.suggestion.text}</p>}
                <div className={s.row}>
                  <button type="button" className={s.btn} onClick={async () => { const r = await call({ tourStep: step }); if (r) setStep(Math.min(step + 1, (r.stepCount ?? 1) - 1)) }}>안내 보기</button>
                  <input aria-label="궁금한 점" value={ask} maxLength={80} onChange={(e) => setAsk(e.target.value)} />
                  <button type="button" className={s.btn} disabled={!ask.trim()} onClick={() => call({ ask: ask.trim() })}>물어보기</button>
                </div>
              </>
            )}
            {kind !== 'resident' && kind !== 'coach' && view.error && <p role="alert">{view.error}</p>}
            {view.loading && <p className={s.note}>생각하는 중…</p>}
            {kind === 'coach' && (
              <div className={s.row}>
                <input aria-label="자유 질문" placeholder="궁금한 것을 물어봐요" value={ask} maxLength={120} onChange={(e) => setAsk(e.target.value)} />
                <button type="button" className={s.btn} disabled={!ask.trim() || view.loading} onClick={async () => { emit.current = onceDecision(onDecision); await call({ ask: ask.trim() }); setAsk('') }}>물어보기</button>
              </div>
            )}
          </div>
        </section>
      )}
      <button type="button" className={s.rabbit} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? `${heading} 접기` : `${heading} 열기`}>
        <Bunny small />
        <span>{open ? '접기' : '다시 보기'}</span>
      </button>
    </aside>
  )
}
