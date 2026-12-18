'use client'

import { useState, type ReactNode } from 'react'
import type { Record6 } from '../shared/contract'
import { VEHICLE_LABEL } from '../shared/config'
import type { FeedbackAdapter, TeacherFeedback } from '../inquiry-hub/feedback'
import Modal from './Modal'
import { needItems } from './model'
import s from './showcase.module.css'

const blank = (v: string | null | undefined) => !v || !v.trim()
const clock = (at: number) => new Date(at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })

/** ② 주민 소통관에서 정한 조건을 확인하고 교량 공방으로 가져간다. 저장은 학생이 쓴 기록 그대로이고, 여기서 새로 쓰지 않는다. */
export function ConditionsDialog({ record, onClose, onTake }: { record: Record6; onClose: () => void; onTake: () => void }) {
  const criteria = record.criteria.filter(c => !blank(c))
  const needs = needItems(record)
  const empty = <em>아직 적지 않았어요</em>
  const row = (label: string, value: string) => <div><dt>{label}</dt><dd>{blank(value) ? empty : value}</dd></div>
  return (
    <Modal title="설계 조건으로 가져가기" onClose={onClose}>
      <div className={s.confirm}>
        <p>주민과 이야기해 정한 조건이에요. 교량 공방에서도 같은 문제와 같은 차량으로 설계해요.</p>
        <dl className={s.cond}>
          {row('해결할 문제', record.problem)}
          <div><dt>주민이 필요한 것</dt><dd>{needs.length ? <ul>{needs.map((n, i) => <li key={i}>{n.label ? <b>{n.label}</b> : null}{n.text}</li>)}</ul> : empty}</dd></div>
          {row('먼저 지킬 것', record.priority)}
          <div><dt>시험할 차량</dt><dd>{VEHICLE_LABEL[record.vehicle ?? 'ambulance']}</dd></div>
          <div><dt>성공 기준</dt><dd>{criteria.length ? <ul>{criteria.map((c, i) => <li key={i}>{c}</li>)}</ul> : empty}</dd></div>
        </dl>
        <div className={s.condActions}>
          <button type="button" className={s.primary} data-autofocus onClick={onTake}>교량 공방으로 가져가기</button>
          <button type="button" onClick={onClose}>조금 더 고쳐 볼게요</button>
        </div>
      </div>
    </Modal>
  )
}

/** 되돌릴 수 없는 일 앞의 확인. 안전한 쪽(취소)에 처음 초점을 둔다. */
export function ConfirmDialog(p: { title: string; children: ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal title={p.title} onClose={p.onClose}>
      <div className={s.confirm}>
        {p.children}
        <div className={s.confirmActions}>
          <button type="button" className={p.danger ? s.danger : s.primary} onClick={p.onConfirm}>{p.confirmLabel}</button>
          <button type="button" data-autofocus onClick={p.onClose}>취소</button>
        </div>
      </div>
    </Modal>
  )
}

/** 교사가 보낸 질문. 학생은 읽었다고 알리거나 답을 보낼 수 있다. 교사 메모와 평가는 이 화면에 나오지 않는다. */
export function QuestionDialog({ items, feedback, onClose }: { items: TeacherFeedback[]; feedback: FeedbackAdapter; onClose: () => void }) {
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const list = [...items].sort((a, b) => b.sentAt - a.sentAt)
  const read = (m: TeacherFeedback) => { if (m.confirmedAt === null) feedback.confirm(m.messageId, Date.now()) }
  const send = (m: TeacherFeedback) => {
    const text = (drafts[m.messageId] ?? '').trim()
    if (!text || m.studentReply) return
    read(m)
    feedback.reply(m.messageId, text, Date.now())
  }
  return (
    <Modal title="선생님의 질문" onClose={onClose}>
      {list.length === 0 ? <p>아직 받은 질문이 없어요.</p> : (
        <ul className={s.qList}>
          {list.map(m => (
            <li key={m.messageId} className={s.qItem}>
              <p className={s.qMeta}><b>선생님 질문</b> · {m.lesson}차시 · {clock(m.sentAt)}</p>
              <p className={s.qBody}>{m.body}</p>
              {m.studentReply ? (
                <p className={s.qDone}>내가 보낸 답 · {clock(m.studentReply.at)}<br />{m.studentReply.text}</p>
              ) : (
                <div className={s.qReply}>
                  <label htmlFor={`q-${m.messageId}`}>내 생각 적기</label>
                  <textarea id={`q-${m.messageId}`} rows={3} maxLength={400} value={drafts[m.messageId] ?? ''}
                    placeholder="실험 기록을 보고 떠오른 생각을 적어요"
                    onChange={e => setDrafts(d => ({ ...d, [m.messageId]: e.target.value }))} />
                  <div className={s.qActions}>
                    {m.confirmedAt === null ? <button type="button" onClick={() => read(m)}>읽었어요</button> : <span className={s.menuNote}>읽었다고 알렸어요</span>}
                    <button type="button" className={s.primary} disabled={!(drafts[m.messageId] ?? '').trim()} onClick={() => send(m)}>답 보내기</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
