'use client'

import { useMemo, useState } from 'react'
import type { Record6 } from '../shared/contract'
import { fmtM, fmtPeak } from '../bridge-studio/format'
import { experimentsOf } from '../inquiry-hub/evidence'
import { buildTimeline, type FeedbackAdapter, type TeacherFeedback } from '../inquiry-hub/feedback'
import TeacherReview from '../inquiry-hub/TeacherReview'
import { CLS, GROUP } from './store'
import s from './showcase.module.css'

type Tab = 'record' | 'review'

const STORY = [
  { kind: 'prediction', label: '예측' },
  { kind: 'experiment', label: '실험' },
  { kind: 'interpretation', label: '해석' },
  { kind: 'judgment', label: '판단' },
] as const

type Props = { record: Record6; done: number; feedback: FeedbackAdapter | null; fbs: TeacherFeedback[]; onStudent: () => void }

/** 교사 화면: 왼쪽은 학생이 실제로 남긴 기록, 오른쪽은 근거를 보고 직접 고쳐 보내는 발문. 좁은 화면에서는 탭으로 나뉜다. */
export default function TeacherView({ record, done, feedback, fbs, onStudent }: Props) {
  // 이미 발문을 보냈다면(학생 답을 보러 돌아온 경우) 좁은 화면에서도 발문 탭에서 시작한다.
  const [tab, setTab] = useState<Tab>(fbs.length > 0 ? 'review' : 'record')
  const timeline = useMemo(() => buildTimeline(record, fbs), [record, fbs])
  const runs = useMemo(() => new Map(experimentsOf(record).map(e => [e.id, e.run])), [record])
  const seen = new Set(timeline.map(t => t.kind === 'retest' ? 'experiment' : t.kind))

  return (
    <div className={s.teacher}>
      <div className={s.tabs} role="tablist" aria-label="교사 화면 구역">
        <button type="button" role="tab" aria-selected={tab === 'record'} onClick={() => setTab('record')}>학생 기록</button>
        <button type="button" role="tab" aria-selected={tab === 'review'} onClick={() => setTab('review')}>관찰과 발문</button>
      </div>

      <section className={s.tcol} data-on={tab === 'record' ? '1' : '0'} aria-label="학생 기록">
        <h3>{GROUP}모둠 탐구 흐름 <span className={s.tag}>6차시 중 {done}</span></h3>
        <ol className={s.story} aria-label="탐구 흐름 요약">
          {STORY.map(x => <li key={x.kind} data-on={seen.has(x.kind) ? '1' : '0'}><i aria-hidden>{seen.has(x.kind) ? '✓' : ''}</i>{x.label}</li>)}
        </ol>
        {timeline.length === 0 ? <p className={s.empty}>아직 확인할 학생 기록이 없어요.</p> : (
          <ol className={s.tl}>
            {timeline.map((t, i) => {
              const run = t.runId ? runs.get(t.runId) : undefined
              return (
                <li key={i} data-kind={t.kind}>
                  <b>{t.lesson}차시 · {t.label}</b>
                  <span>{t.text}</span>
                  {run && <em className={s.tlNum}>처짐 {fmtPeak(run.peak)} · 재료 {fmtM(run.material)}</em>}
                </li>
              )
            })}
          </ol>
        )}
        <button type="button" className={`${s.primary} ${s.toReview}`} onClick={() => setTab('review')}>관찰과 발문으로 ▶</button>
      </section>

      <section className={s.tcol} data-on={tab === 'review' ? '1' : '0'} aria-label="관찰과 발문">
        <h3>교사 관찰과 발문</h3>
        {fbs.length > 0 && (
          <div className={s.sentBox} role="status" aria-live="polite">
            <div className={s.sentHead}>
              <b>✓ 학생에게 보낸 발문 {fbs.length}개</b>
              <button type="button" className={s.primary} onClick={onStudent}>학생 화면에서 확인하기 ▶</button>
            </div>
            <ul className={s.sent} aria-label="보낸 발문">
              {fbs.map((f, i) => (
                <li key={f.messageId}>
                  <b>보낸 발문 {i + 1}</b>
                  <span>{f.body}</span>
                  <em data-st={f.studentReply ? 'replied' : f.confirmedAt ? 'read' : 'wait'}>
                    {f.studentReply ? `학생 답: ${f.studentReply.text}` : f.confirmedAt ? '학생이 읽었어요' : '학생이 아직 보지 않았어요'}
                  </em>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className={s.note}>교사가 직접 고르고 고쳐서 보내요. 보내기 전에는 학생에게 보이지 않아요. 지금은 준비된 질문 카드로 동작해요.</p>
        {feedback && (
          <div className={s.review}>
            <TeacherReview record={record} cls={CLS} group={GROUP} feedback={feedback} lesson={5} />
          </div>
        )}
      </section>
    </div>
  )
}
