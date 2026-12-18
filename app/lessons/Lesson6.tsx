'use client'

import type { Record6 } from '../shared/contract'
import { CHOICE_LABEL, MATERIAL_LIMIT_M } from '../shared/config'
import s from './lessons.module.css'
import DesignView from './DesignView'
import MapView from './MapView'
import { RESIDENT_INFO } from './data'
import { useDraft, useFields, useSaver } from './hooks'
import {
  ACTION_KEYS, LEVELS, REFLECTION_PROMPTS, RESIDENTS, SDG_TARGETS, VEHICLE_TEXT, composeGoals, draftProposal, goalsFrom,
  goalsWithoutEvidence, interviewsOf, missingEvidence, notePatch, runLabel,
} from './model'
import type { Goal } from './model'
import { Card, Example } from './ui'
import type { LessonCtx } from './ui'

export const L6_NOTE_KEYS = ['제안서 초안', '지자체 역할', '주민 의견을 모으는 이유', '받은 질문'] as const

export default function Lesson6({ p, stepId }: LessonCtx) {
  if (stepId === 'load') return <Load r={p.record} />
  if (stepId === 'judge') return <Judge p={p} />
  if (stepId === 'hearing') return <Hearing p={p} />
  if (stepId === 'action') return <Action p={p} />
  return <Reflect p={p} />
}

export function Load({ r }: { r: Record6 }) {
  const miss = missingEvidence(r)
  const l4 = r.labRun ? { d: r.lab ?? r.labRun.design, run: r.labRun } : r.labTry ? { d: r.labTry.design, run: r.labTry } : null
  const decisions = r.decisions.filter((d) => d.lesson === 4 || d.lesson === 5)
  const latest = decisions[decisions.length - 1]
  const mat = r.first ? `${r.first.material.toFixed(1)}m${r.last ? ` → ${r.last.material.toFixed(1)}m` : ''}` : '미실험'
  return (
    <div className={s.stack}>
      {miss.length > 0 && <p className={s.notice}>비어 있는 기록: {miss.join(', ')}. 없는 결과는 만들어 쓰지 않아요.</p>}
      <div className={s.split}>
        <Card title="1차시 지도 — 다리가 끊긴 뒤">
          <MapView phase="after" marks={r.marks} small label="1차시 지도 읽기 전용" />
          <p style={{ margin: '6px 0 0', fontWeight: 700 }}>{r.problem || '문제 한 줄 미작성'}</p>
        </Card>
        <Card title="2차시 기준">
          <p className={s.muted}>시험 차량: {r.vehicle ? VEHICLE_TEXT[r.vehicle] : '미선택'} · 우선순위: {r.priority || '미작성'}</p>
          {r.criteria.length ? (
            <ol style={{ margin: 0, paddingLeft: 20 }}>{r.criteria.map((c, i) => <li key={i}>{c}</li>)}</ol>
          ) : (
            <p className={s.muted}>성공 기준 미작성</p>
          )}
        </Card>
      </div>
      <div className={s.split3}>
        <Card title={`4차시 공통 실험 · ${runLabel(l4?.run)}`}>{l4 ? <DesignView design={l4.d} run={l4.run} small label="4차시 도면" /> : <p className={s.muted}>미실험</p>}</Card>
        <Card title={`5차시 최초 · ${runLabel(r.first)}`}>{r.first ? <DesignView design={r.first.design} run={r.first} small label="5차시 최초 실험" /> : <p className={s.muted}>미실험</p>}</Card>
        <Card title={`5차시 최종 · ${runLabel(r.last)}`}>{r.last ? <DesignView design={r.last.design} run={r.last} small label="5차시 최종 실험" /> : <p className={s.muted}>미실험</p>}</Card>
      </div>
      <Card title={`${r.bridgeName || '우리 다리'} — 실험 해석과 개선 기록`}>
        <dl className={s.facts}>
          <dt>재료(최초→최종)</dt><dd>{mat}{r.first ? ` · 한도 ${MATERIAL_LIMIT_M}m` : ''} · 실험 {r.history?.length ?? 0}회</dd>
          <dt>4차시 해석</dt><dd>{r.interpretation || '(미작성)'}</dd>
          <dt>5차시 해석</dt><dd>{r.driveInterpretation || '(미작성)'}</dd>
          <dt>5차시 개선 계획</dt><dd>{r.drivePlan || '(미작성)'}</dd>
          <dt>5차시 개선 근거</dt><dd>{r.driveJustification || '(미작성)'}</dd>
          <dt>구조대 질문 판단</dt>
          <dd>{latest ? `${decisions.length}건 · 최근 ${latest.lesson}차시 「${CHOICE_LABEL[latest.choice]}」 ${latest.reason}` : '기록 없음'}</dd>
        </dl>
      </Card>
    </div>
  )
}

function Judge({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const { save } = useSaver()
  const [goals, setGoals] = useDraft<Goal[]>(goalsFrom(r), (g) => ({ justification: composeGoals(g) }))
  const [limits, setLimits] = useDraft<string>(r.limits, (limits) => ({ limits }))
  const [f, set] = useFields(r.notes[6] ?? '', L6_NOTE_KEYS, (t) => notePatch(r, 6, t))
  const lacking = goalsWithoutEvidence(goals)
  const draft = f['제안서 초안'] ?? ''
  const edit = (i: number, g: Partial<Goal>) => setGoals(goals.map((x, j) => (j === i ? { ...x, ...g } : x)))

  return (
    <div className={s.split}>
      <div className={s.stack}>
        {!goals.length && <p className={s.warn}>2차시 성공 기준이 없어 판정할 수 없어요. 남은 한계에 적어요.</p>}
        {goals.map((g, i) => (
          <Card key={i} title={`기준 ${i + 1}. ${g.criterion}`}>
            <div className={s.row} role="radiogroup" aria-label={`기준 ${i + 1} 판정`}>
              {LEVELS.map((l) => (
                <button key={l} type="button" role="radio" aria-checked={g.level === l} className={`${s.chip} ${g.level === l ? s.chipOn : ''}`} onClick={() => edit(i, { level: l })}>
                  {l}
                </button>
              ))}
            </div>
            <label className={s.label}>
              근거 (실험 결과·주민 기록에서)
              <textarea className={s.textarea} rows={2} value={g.evidence} onChange={(e) => edit(i, { evidence: e.target.value })} />
            </label>
            {lacking.includes(i) && <span className={`${s.tag} ${s.tagWarn}`}>판정과 근거가 모두 필요해요</span>}
          </Card>
        ))}
        <div className={s.label}>
          연결할 SDG 세부목표
          <div className={s.row}>
            {SDG_TARGETS.map((t) => (
              <button key={t.id} type="button" className={`${s.chip} ${r.sdg === t.id ? s.chipOn : ''}`} aria-pressed={r.sdg === t.id} onClick={() => save({ sdg: t.id })} title={t.text}>
                {t.id} {t.text}
              </button>
            ))}
          </div>
        </div>
        <label className={s.label}>
          아직 남은 한계 한 가지
          <textarea className={s.textarea} rows={2} value={limits} onChange={(e) => setLimits(e.target.value)} />
        </label>
      </div>
      <Card title="공청회 제안서">
        <div className={s.stack}>
          <button type="button" className={s.btn} onClick={() => set('제안서 초안', draftProposal({ ...r, justification: composeGoals(goals), limits }))}>
            {draft ? '기록으로 초안 다시 만들기' : '기록으로 초안 만들기'}
          </button>
          <label className={s.label}>
            초안 — 우리 말로 고쳐요
            <textarea className={s.textarea} rows={10} value={draft} onChange={(e) => set('제안서 초안', e.target.value)} />
          </label>
          <div className={s.row}>
            <button type="button" className={`${s.btn} ${s.primary}`} disabled={!draft.trim()} onClick={() => save({ proposal: draft.trim() })}>
              제안서 확정
            </button>
            {r.proposal ? (r.proposal === draft.trim() ? <span className={s.tag}>확정됨</span> : <span className={`${s.tag} ${s.tagWarn}`}>확정본과 달라요</span>) : <span className={s.muted}>아직 확정 전</span>}
          </div>
        </div>
      </Card>
    </div>
  )
}

function Hearing({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [f, set] = useFields(r.notes[6] ?? '', L6_NOTE_KEYS, (t) => notePatch(r, 6, t))
  const area = (k: (typeof L6_NOTE_KEYS)[number], label: string) => (
    <label className={s.label}>
      {label}
      <textarea className={s.textarea} rows={2} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
    </label>
  )
  return (
    <div className={s.split}>
      <div className={s.stack}>
        <Card title="1분 발표 — 우리 제안서">
          {r.proposal ? <pre style={{ whiteSpace: 'pre-wrap', margin: 0, font: 'inherit' }}>{r.proposal}</pre> : <p className={s.warn}>확정한 제안서가 없어요. 앞 단계에서 확정해요.</p>}
        </Card>
        {area('받은 질문', '다른 모둠에게 받은 질문과 우리 답')}
      </div>
      <div className={s.stack}>
        <Card title="주민 역할 카드 — 다른 모둠에게 질문할 때">
          <ul className={s.markList}>
            {RESIDENTS.map((id) => {
              const last = interviewsOf(r.interviews, id).at(-1)
              return (
                <li key={id}>
                  <b>{RESIDENT_INFO[id].name}</b> <span className={s.muted}>{last ? `우리가 들은 말: ${last.answer}` : RESIDENT_INFO[id].card}</span>
                </li>
              )
            })}
          </ul>
          <p className={s.muted}>발표는 모둠이 직접 해요. 도우미가 대신 발표하지 않아요.</p>
        </Card>
        {area('지자체 역할', '군청·시청(지방자치단체)은 이 과정에서 무엇을 하나요?')}
        {area('주민 의견을 모으는 이유', '다리를 짓기 전에 주민 의견을 모으는 이유는?')}
      </div>
    </div>
  )
}

function Action({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [f, set] = useFields(r.action, ACTION_KEYS, (action) => ({ action }))
  const help: Record<(typeof ACTION_KEYS)[number], string> = {
    '제안 대상': '누구에게 전할까요? (기관·부서)',
    '제안 내용': '실제 우리 동네에서 바꾸고 싶은 것',
    '전달 방법': '어떻게 전할까요?',
  }
  return (
    <Card title="실제 우리 동네 제안">
      <div className={s.split3}>
        {ACTION_KEYS.map((k) => (
          <label key={k} className={s.label}>
            {k}
            <span className={s.muted}>{help[k]}</span>
            <textarea className={s.textarea} rows={4} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
          </label>
        ))}
      </div>
      <Example>대상: 구청 안전총괄과 / 내용: 비 오는 날 물이 고이는 통학로 배수 점검 / 방법: 학생 자치회 이름으로 구청 누리집 주민 제안</Example>
    </Card>
  )
}

function Reflect({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [list, setList] = useDraft<string[]>(REFLECTION_PROMPTS.map((_, i) => r.reflection[i] ?? ''), (reflection) => ({ reflection }))
  return (
    <div className={s.stack}>
      <p className={s.notice}>이름 없이 써요. 이 마을과 계산 모형은 수업을 위해 단순하게 만든 것이라 실제 다리·하천과 다를 수 있어요.</p>
      <div className={s.split3}>
        {REFLECTION_PROMPTS.map((q, i) => (
          <label key={q} className={`${s.card} ${s.label}`}>
            {q}
            <textarea className={s.textarea} rows={5} value={list[i]} onChange={(e) => setList(list.map((x, j) => (j === i ? e.target.value : x)))} />
          </label>
        ))}
      </div>
    </div>
  )
}
