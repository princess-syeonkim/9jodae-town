'use client'

import { useState } from 'react'
import type { Design, Run } from '../shared/contract'
import s from './lessons.module.css'
import Aid from './Aid'
import DesignView from './DesignView'
import GridEditor from './GridEditor'
import { useDraft, useFields, useSaver } from './hooks'
import {
  LAB_STATE_TEXT, START_TEXT, cloneDesign, comparable, extraMembers, labState, labTryPatch, material, notePatch,
  parseFields, runFor, runLabel, runSafely, sameDesign, startDesign, startFrom,
} from './model'
import { Card, DraftText, Example } from './ui'
import type { LessonCtx } from './ui'

export const L4_NOTE_KEYS = ['설계 담당', '분석 담당', '기록 담당', '처진 곳', '다시 볼 근거', '판단'] as const
export const PLAN_KEYS = ['바꿀 위치', '예상 효과'] as const

export default function Lesson4({ p, stepId }: LessonCtx) {
  const r = p.record
  const { save } = useSaver()
  // 그리는 도면은 기록(labDraft)에 바로 저장한다. 계산에 실패해도 5차시가 이 도면에서 이어 간다.
  const [design, setDesign] = useDraft<Design>(startDesign(r), (d) => ({ labDraft: cloneDesign(d) }))
  const [from] = useState(() => startFrom(r))
  const [wait, setWait] = useState<string | null>(null)

  const result = runFor(r, design)
  const state = labState(result, !!wait)
  const mat = material(design)

  const test = () => {
    const out = runSafely(p.run, design, 'bus')
    if (out.status === 'waiting') return setWait(out.message)
    setWait(null)
    save(labTryPatch(design, out.run))
  }

  if (stepId === 'roles') return <Roles p={p} />

  if (stepId === 'design')
    return (
      <div className={s.stack}>
        <p className={s.notice}>시작 도면: {START_TEXT[from]}. 그리는 도면은 기록에 자동 저장되고(계산에 실패해도 보존), 공통 실험을 하면 결과도 함께 남아요.</p>
        {mat.common > mat.limit && <p className={s.warn}>공통 재료 {mat.common.toFixed(1)}m가 한도 {mat.limit}m를 넘어요. 4차시 비교 실험은 할 수 있지만 5차시 실험 전에는 줄여야 해요.</p>}
        <GridEditor value={design} onChange={setDesign} label="4차시 평면 교량 설계" />
      </div>
    )

  if (stepId === 'present')
    return (
      <div className={s.split}>
        <Card title="우리 도면">
          <DesignView design={design} label="발표할 도면" />
        </Card>
        <Card title="30초 발표 순서">
          <ol style={{ margin: 0, paddingLeft: 20 }}>
            <li>우리가 지키려는 기준: {r.criteria[0] ?? '(2차시 기준 없음)'}</li>
            <li>삼각형·대각선을 둔 곳과 이유</li>
            <li>가장 걱정되는 곳</li>
          </ol>
          {r.strategy && <p className={s.muted}>3차시 선택 근거: {r.strategy}</p>}
        </Card>
      </div>
    )

  if (stepId === 'test')
    return (
      <div className={s.split}>
        <div className={s.stack}>
          <div className={s.row}>
            <button type="button" className={`${s.btn} ${s.primary}`} onClick={test} disabled={extraMembers(design) === 0}>
              마을버스로 공통 실험
            </button>
            <span className={s.muted}>모든 모둠 같은 하중·지지·배율</span>
            <span className={state === 'ok' || state === 'none' ? s.tag : `${s.tag} ${s.tagWarn}`} role="status" aria-label="실험 상태">{LAB_STATE_TEXT[state]}</span>
          </div>
          {extraMembers(design) === 0 && <p className={s.warn}>도로 위에 부재를 먼저 그려야 실험할 수 있어요.</p>}
          {wait && <p className={s.notice} role="status">{wait} 그린 도면은 기록에 저장돼 있어요.</p>}
          {!result && r.labRun && !sameDesign(r.labRun.design, design) && (
            <p className={s.notice}>정상 실험 기록은 이전 도면 기준이에요({runLabel(r.labRun)}). 다시 실험하면 지금 도면의 결과가 남아요.</p>
          )}
          <Spot p={p} design={design} run={result} />
        </div>
        <div className={s.stack}>
          <DraftText label="왜 그곳이 많이 처졌을까요? (해석)" rows={3} value={r.interpretation} toPatch={(interpretation) => ({ interpretation })} />
          {result && !comparable(result) && (
            <p className={s.warn}>불안정한 구조예요. 실패도 탐구 결과예요 — 연결이 빠진 점(붉은 점)을 찾아 해석에 적어요. 이 도면은 기록에 남아 5차시에서 이어서 고칠 수 있어요.</p>
          )}
          <Aid p={p} kind="coach" student={r.interpretation} title="도움 질문" fallback={<p style={{ margin: 0 }}>처진 곳 주변의 부재는 당겨질까요, 눌릴까요? 삼각형을 하나 더 만든다면 어디일까요?</p>} />
        </div>
      </div>
    )

  if (stepId === 'compare') return <Compare p={p} design={design} />

  return <Plan p={p} />
}

function Roles({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [f, set] = useFields(r.notes[4] ?? '', L4_NOTE_KEYS, (t) => notePatch(r, 4, t))
  const roles = [
    ['설계 담당', '격자에 부재를 잇고 지워요'],
    ['분석 담당', '실험 결과에서 처진 곳을 찾아요'],
    ['기록 담당', '해석과 계획을 적어요'],
  ] as const
  return (
    <div className={s.split3}>
      {roles.map(([k, help]) => (
        <label key={k} className={`${s.card} ${s.label}`}>
          {k}
          <span className={s.muted}>{help}</span>
          <input className={s.input} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} placeholder="번호나 별칭" />
        </label>
      ))}
      <p className={s.notice} style={{ gridColumn: '1 / -1' }}>실명 대신 번호나 별칭을 써요. 실험 뒤에는 역할을 바꿔요.</p>
    </div>
  )
}

function Spot({ p, design, run }: Pick<LessonCtx, 'p'> & { design: Design; run: Run | undefined }) {
  const r = p.record
  const [f, set] = useFields(r.notes[4] ?? '', L4_NOTE_KEYS, (t) => notePatch(r, 4, t))
  const m = /x=(\d+)/.exec(f['처진 곳'] ?? '')
  const pick = m ? Number(m[1]) : null
  return (
    <Card title={run ? '많이 처진 곳을 눌러 표시해요' : '실험 결과'}>
      <DesignView design={design} run={run} label="공통 실험 결과" pick={pick} onPick={run && comparable(run) ? (x) => set('처진 곳', `x=${x}`) : undefined} />
      {pick !== null && <p className={s.muted}>내가 고른 곳: 도로 x={pick}</p>}
    </Card>
  )
}

function Compare({ p, design }: Pick<LessonCtx, 'p'> & { design: Design }) {
  const r = p.record
  const [f, set] = useFields(r.notes[4] ?? '', L4_NOTE_KEYS, (t) => notePatch(r, 4, t))
  const shown = r.labRun ? { d: r.lab ?? r.labRun.design, run: r.labRun, label: '4차시 정상 실험 도면과 결과' } : r.labTry ? { d: r.labTry.design, run: r.labTry, label: '4차시 마지막 시도(계산 실패)' } : { d: design, run: undefined, label: '아직 실험하지 않은 도면' }
  return (
    <div className={s.split}>
      <Card title="우리 실험">
        <DesignView design={shown.d} run={shown.run} label={shown.label} />
        {!r.labRun && r.labTry && <p className={s.warn}>정상 계산된 실험이 아직 없어요. 마지막 시도({runLabel(r.labTry)})를 보며 원인을 찾아요.</p>}
        {parseFields(r.notes[4])['처진 곳'] && <p className={s.muted}>표시한 처진 곳: {parseFields(r.notes[4])['처진 곳']}</p>}
      </Card>
      <div className={s.stack}>
        <label className={s.label}>
          다시 볼 근거
          <textarea className={s.textarea} rows={2} value={f['다시 볼 근거'] ?? ''} onChange={(e) => set('다시 볼 근거', e.target.value)} />
        </label>
        <label className={s.label}>
          판단 — 지금 도면을 유지할까요, 바꿀까요?
          <textarea className={s.textarea} rows={2} value={f['판단'] ?? ''} onChange={(e) => set('판단', e.target.value)} />
        </label>
        <p className={s.muted}>다른 모둠 도면은 선생님 화면에서 익명으로 함께 봐요.</p>
      </div>
    </div>
  )
}

function Plan({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [f, set] = useFields(r.plan, PLAN_KEYS, (plan) => ({ plan }))
  return (
    <Card title="5차시 개선 계획">
      <div className={s.split}>
        {PLAN_KEYS.map((k) => (
          <label key={k} className={s.label}>
            {k}
            <textarea className={s.textarea} rows={3} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
          </label>
        ))}
      </div>
      <Example>바꿀 위치: 가운데 x=6 위쪽에 대각선 추가 / 예상 효과: 가운데 처짐이 줄어든다</Example>
      {!r.labRun && <p className={s.warn}>정상 계산된 공통 실험이 아직 없어요. 그래도 5차시는 지금 최신 도면에서 이어서 고칠 수 있어요.</p>}
    </Card>
  )
}
