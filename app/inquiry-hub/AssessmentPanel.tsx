'use client'

import { useMemo, useState } from 'react'
import type { Record6 } from '../shared/contract'
import {
  LEVEL_LABEL, TEACHER_ELEMENTS, TEACHER_LEVEL_LABEL, PROPOSAL_LABEL, REFLECTION_SLOTS,
  composeProposal, peerSources, presentationPlan, selfItemsFor, setReflection, setTeacherLevel,
  validatePeer, validateProposal, validateSelf, validateTeacherEval,
  type Assessments, type Level3, type ProposalDraft,
} from './assessment'
import { describeExperiment, experimentsOf } from './evidence'
import s from './inquiry.module.css'

export type AssessmentPanelProps = {
  record: Record6
  /** 다른 모둠의 기록. 동료평가는 여기서 공개 제안서만 읽는다. */
  groups: Partial<Record<number, Record6>>
  me: number
  value: Assessments
  onChange: (next: Assessments) => void
  /** 제안서 확정 시 호스트가 Record6에 저장할 patch */
  onProposal: (patch: Pick<Record6, 'proposal' | 'sdg' | 'limits' | 'action'>) => void
  /** 개인 성찰 A·B·C를 Record6.reflection에 저장 */
  onReflection: (list: string[]) => void
}

const LEVELS: Level3[] = ['full', 'partial', 'lack']
const mm = (sec: number) => (sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분${sec % 60 ? ` ${sec % 60}초` : ''}`)

/** 과정중심평가 입력: 자기·동료·교사 평가, 제안서 확정, A·B·C 성찰. 평가는 사람이 쓰고 AI는 점수를 매기지 않는다. */
export default function AssessmentPanel({ record, groups, me, value, onChange, onProposal, onReflection }: AssessmentPanelProps) {
  const [msg, setMsg] = useState<Record<string, string>>({})
  const say = (k: string, t: string) => setMsg((m) => ({ ...m, [k]: t }))
  const items = useMemo(() => selfItemsFor(record, value.self), [record, value.self])
  const sources = useMemo(() => peerSources(groups, me), [groups, me])
  const plan = useMemo(() => presentationPlan(8, 15, 60, 5), [])
  const peer = value.peer ?? { target: sources[0]?.group ?? 0, question: '', improvement: '' }
  const ex = experimentsOf(record)
  const set = (patch: Partial<Assessments>) => onChange({ ...value, ...patch })
  const setItem = (i: number, p: Partial<(typeof items)[number]>) => set({ self: items.map((x, k) => (k === i ? { ...x, ...p } : x)) })
  const setProp = (k: keyof ProposalDraft, v: string) => set({ proposal: { ...value.proposal, [k]: v } })
  const reflection = [...(record.reflection ?? []), '', '', ''].slice(0, 3)

  return (
    <div className={s.wide}>
      <section className={s.card} aria-label="자기평가">
        <h2>자기평가 (학생)</h2>
        {items.length === 0 && <p className={s.sub}>2차시 성공 기준이 아직 없어요.</p>}
        {items.map((it, i) => (
          <fieldset key={it.criterion} className={s.judge}>
            <legend>{it.criterion}</legend>
            <div className={s.modes}>
              {LEVELS.map((l) => (
                <button key={l} type="button" className={s.btn} aria-pressed={it.level === l} onClick={() => setItem(i, { level: l })}>{LEVEL_LABEL[l]}</button>
              ))}
            </div>
            <label className={s.lab}>근거<input className={s.input} value={it.evidence} onChange={(e) => setItem(i, { evidence: e.target.value })} /></label>
          </fieldset>
        ))}
        <div className={s.pair}>
          <label className={s.lab}>실험 전 내 생각<input className={s.input} value={value.shift.before} onChange={(e) => set({ shift: { ...value.shift, before: e.target.value } })} /></label>
          <label className={s.lab}>실험 후 내 생각<input className={s.input} value={value.shift.after} onChange={(e) => set({ shift: { ...value.shift, after: e.target.value } })} /></label>
        </div>
        <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => { const v = validateSelf(items, value.shift); say('self', v.ok ? '자기평가를 저장했어요.' : `빠진 곳: ${v.missing.join(', ')}`) }}>자기평가 저장</button>
        {msg.self && <p className={msg.self.startsWith('빠진') ? s.err : s.ok} role="status">{msg.self}</p>}
      </section>

      <section className={s.card} aria-label="동료평가">
        <h2>동료평가 (주민 역할)</h2>
        {sources.length === 0 ? <p className={s.sub}>공개된 다른 모둠 제안서가 아직 없어요.</p> : (
          <>
            <label className={s.lab}>볼 모둠(하나만)
              <select className={s.input} value={peer.target} onChange={(e) => set({ peer: { ...peer, target: Number(e.target.value) } })}>
                {sources.map((x) => <option key={x.group} value={x.group}>{x.group}모둠</option>)}
              </select>
            </label>
            <p className={s.mine}>{sources.find((x) => x.group === peer.target)?.proposal}</p>
            <label className={s.lab}>주민으로서 질문 1개<input className={s.input} value={peer.question} onChange={(e) => set({ peer: { ...peer, question: e.target.value } })} /></label>
            <label className={s.lab}>개선 의견 1개<input className={s.input} value={peer.improvement} onChange={(e) => set({ peer: { ...peer, improvement: e.target.value } })} /></label>
            <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => {
              const v = validatePeer(value.peer ?? peer, me, sources.map((x) => x.group))
              if (v.ok && !value.peer) set({ peer })
              say('peer', v.ok ? '동료평가를 저장했어요.' : '질문은 물음표 하나, 개선 의견도 적어야 해요.')
            }}>동료평가 저장</button>
            {msg.peer && <p className={msg.peer.includes('저장했') ? s.ok : s.err} role="status">{msg.peer}</p>}
          </>
        )}
        <h3>발표 진행(8팀, 15분)</h3>
        <p className={s.sub}>팀마다 발표 {plan.slots[0].talkSec}초 + 질의응답 {mm(plan.qaSec)} + 자리 바꿈 {plan.slots[0].moveSec}초. 전체 {mm(plan.endSec)}{plan.ok ? '로 15분 안에 끝나요.' : '라서 15분을 넘어요.'}</p>
      </section>

      <section className={s.card} aria-label="교사평가">
        <h2>교사평가 (교사만 입력)</h2>
        <p className={s.sub}>AI는 평가하지 않아요. 교사가 근거와 함께 직접 판단해요.</p>
        {TEACHER_ELEMENTS.map((el) => {
          const cur = value.teacher[el.id]
          return (
            <fieldset key={el.id} className={s.judge}>
              <legend>{el.label}</legend>
              <div className={s.modes}>
                {LEVELS.map((l) => (
                  <button key={l} type="button" className={s.btn} aria-pressed={cur?.level === l} onClick={() => set({ teacher: setTeacherLevel(value.teacher, el.id, l, cur?.note ?? '') })}>{TEACHER_LEVEL_LABEL[l]}</button>
                ))}
              </div>
              <label className={s.lab}>근거<input className={s.input} value={cur?.note ?? ''} disabled={!cur} onChange={(e) => cur && set({ teacher: setTeacherLevel(value.teacher, el.id, cur.level, e.target.value) })} /></label>
            </fieldset>
          )
        })}
        <label className={s.lab}>교사 직접 피드백<textarea className={`${s.input} ${s.area}`} value={value.direct.feedback} onChange={(e) => set({ direct: { feedback: e.target.value } })} /></label>
        <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => { const v = validateTeacherEval(value.teacher); say('teacher', v.ok ? '교사평가를 저장했어요.' : `빠진 곳: ${v.missing.join(', ')}`) }}>교사평가 저장</button>
        {msg.teacher && <p className={msg.teacher.startsWith('빠진') ? s.err : s.ok} role="status">{msg.teacher}</p>}
      </section>

      <section className={s.card} aria-label="제안서 확정">
        <h2>제안서 확정 (학생)</h2>
        <p className={s.sub}>성공 기준: {record.criteria.filter((c) => c.trim()).join(' / ') || '2차시 기준 없음'}</p>
        <ul className={s.tl}>{ex.map((e) => <li key={e.id}>{e.lessonLabel} {describeExperiment(e, false)}</li>)}</ul>
        {(Object.keys(PROPOSAL_LABEL) as (keyof ProposalDraft)[]).map((k) => (
          <label key={k} className={s.lab}>{PROPOSAL_LABEL[k]}
            <input className={s.input} value={value.proposal[k]} onChange={(e) => setProp(k, e.target.value)} />
          </label>
        ))}
        <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => {
          const v = validateProposal(record, value.proposal)
          if (!v.ok) { say('prop', `빠진 곳: ${v.missing.join(', ')}`); return }
          onProposal(composeProposal(record, value.proposal).patch)
          say('prop', '제안서를 확정했어요. 공개 포트폴리오에 보여요.')
        }}>제안서 확정</button>
        {msg.prop && <p className={msg.prop.startsWith('빠진') ? s.err : s.ok} role="status">{msg.prop}</p>}
      </section>

      <section className={s.card} aria-label="익명 성찰">
        <h2>A·B·C 익명 성찰</h2>
        <p className={s.sub}>이름 없이 A·B·C 칸에만 써요. 교사용 포트폴리오에만 보여요.</p>
        {REFLECTION_SLOTS.map((k, i) => (
          <label key={k} className={s.lab}>성찰 {k}
            <textarea className={`${s.input} ${s.area}`} style={{ minHeight: 64 }} value={reflection[i]} onChange={(e) => onReflection(setReflection(reflection, i, e.target.value))} />
          </label>
        ))}
      </section>
    </div>
  )
}
