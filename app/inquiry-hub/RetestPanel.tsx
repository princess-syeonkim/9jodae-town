'use client'

import { useState } from 'react'
import type { Record6 } from '../shared/contract'
import { RETEST_OPTIONS, retest, type RetestChange } from './retest'
import { describeExperiment, experimentsOf } from './evidence'
import s from './inquiry.module.css'

export type RetestPanelProps = {
  record: Record6
  /** 교사 발문에 학생이 답한 뒤에만 열린다. */
  enabled: boolean
  onRecord: (next: Record6) => void
}

const REASON = { 'no-base': '먼저 실험 결과가 있어야 해요.', 'no-change': '바뀌는 것이 없어서 다시 할 수 없어요.', duplicate: '같은 조건의 실험이 이미 있어요. 다른 조건을 골라 봐.' } as const

/** 학생이 조건 하나만 고쳐 공통 엔진으로 다시 실험한다. 새 실험 ID가 기록(타임라인·포트폴리오)에 붙는다. */
export default function RetestPanel({ record, enabled, onRecord }: RetestPanelProps) {
  const [change, setChange] = useState<RetestChange>('taller')
  const [msg, setMsg] = useState('')
  const [lastId, setLastId] = useState<string | null>(null)
  const ex = experimentsOf(record)
  const base = ex.length ? ex[ex.length - 1] : null
  const done = lastId ? ex.find((e) => e.id === lastId) : null

  const go = () => {
    const r = retest(record, change)
    if (!r.ok) { setMsg(REASON[r.reason]); return }
    onRecord(r.record)
    setLastId(r.runId)
    setMsg('')
  }

  return (
    <section className={s.card} aria-label="재탐구">
      <h2>재탐구: 조건 하나만 바꿔 다시 실험</h2>
      {base && <p className={s.sub}>지금 기준: {base.lessonLabel} {describeExperiment(base, false)}</p>}
      {!enabled && <p className={s.lock} role="status">교사 질문에 답한 뒤에 열려요.</p>}
      <fieldset className={s.judge} disabled={!enabled}>
        <legend>바꿀 조건(하나만)</legend>
        {RETEST_OPTIONS.map((o) => (
          <label key={o.id} className={s.radio}>
            <input type="radio" name="retest" checked={change === o.id} onChange={() => setChange(o.id)} />
            <span>{o.label}<br /><small>{o.hint}</small></span>
          </label>
        ))}
        <button type="button" className={`${s.btn} ${s.primary}`} onClick={go}>재실험 하기</button>
      </fieldset>
      {msg && <p className={s.err} role="status">{msg}</p>}
      {done && <p className={s.ok} role="status" data-testid="retest-result">재실험 {done.id}을 기록했어요. {describeExperiment(done, false)}</p>}
    </section>
  )
}
