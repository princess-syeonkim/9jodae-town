'use client'

import { useMemo, useState } from 'react'
import type { Lesson, Record6 } from '../shared/contract'
import { observe, type Observation } from './teacher'
import { checkFeedbackBody, newMessageId, type FeedbackAdapter } from './feedback'
import { experimentsOf } from './evidence'
import { conceptCardFor } from './concept'
import s from './inquiry.module.css'

export type TeacherReviewProps = { record: Record6; cls: string; group: number; feedback: FeedbackAdapter; lesson?: Lesson }

/** 교사가 관찰을 보고 발문을 고르거나 고쳐서 직접 확정한다. AI가 학생에게 자동 전송하지 않는다. 발문은 진행 중인 차시(기본 5차시)에 붙는다. */
export default function TeacherReview({ record, cls, group, feedback, lesson = 5 }: TeacherReviewProps) {
  const items = useMemo(() => observe(record), [record])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState('')
  const [concept, setConcept] = useState('')
  const card = conceptCardFor(concept)
  const ex = experimentsOf(record)
  const experimentId = ex.length ? ex[ex.length - 1].id : 'none'

  const text = (o: Observation) => drafts[o.id] ?? o.question
  const send = (o: Observation) => {
    const body = text(o).trim()
    const c = checkFeedbackBody(body)
    if (!c.ok) { setMsg('발문 형식을 확인해 주세요: 질문 하나, 판정어·숫자 없이.'); return }
    const n = feedback.list(cls, group).length + 1
    const r = feedback.send({ messageId: newMessageId(cls, group, experimentId, n), cls, group, lesson, experimentId, body })
    setMsg(r.status === 'sent' ? '학생에게 발문을 보냈어요.' : r.status === 'duplicate' ? '이미 보낸 발문이에요.' : '보낼 수 없어요.')
  }

  if (items.length === 0) return <section className={s.panel} aria-label="교사 관찰"><p className={s.sub}>아직 확인할 학생 기록이 없어요.</p></section>
  return (
    <section className={s.panel} aria-label="교사 관찰">
      <strong>{group}모둠 관찰</strong>
      {items.map((o) => (
        <div key={o.id} className={s.judge}>
          <p className={s.q}>{o.fact}</p>
          <p className={s.sub}>{o.why}</p>
          <label className={s.lab}>발문(고쳐서 보낼 수 있어요)
            <textarea className={s.input} value={text(o)} onChange={(e) => setDrafts({ ...drafts, [o.id]: e.target.value })} />
          </label>
          <button type="button" className={s.btn} onClick={() => send(o)}>이 발문 보내기</button>
        </div>
      ))}
      {msg && <p className={s.sub} role="status">{msg}</p>}
      <div className={s.judge}>
        <label className={s.lab}>개념 설명이 필요한 질문(교사용 AI)
          <input className={s.input} value={concept} onChange={(e) => setConcept(e.target.value)} placeholder="예: 인장과 압축이 뭐예요" />
        </label>
        {concept.trim() && (card ? (
          <div data-testid="concept-card">
            <p className={s.q}>{card.title}</p>
            <p>{card.explain}</p>
            <p className={s.sub}>수업 활동: {card.activity}</p>
            <p className={s.q}>이해 확인: {card.check}</p>
          </div>
        ) : <p className={s.sub}>맞는 개념 카드가 없어요. 교사가 직접 설명해 주세요.</p>)}
      </div>
    </section>
  )
}
