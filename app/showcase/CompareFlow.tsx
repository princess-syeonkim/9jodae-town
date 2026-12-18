'use client'

import { useEffect, useRef, useState } from 'react'
import type { Record6 } from '../shared/contract'
import { VEHICLE_LABEL } from '../shared/config'
import { CompareStage, compareData } from '../bridge-studio/Compare'
import { DesignSvg } from '../bridge-studio/DesignSvg'
import { MODEL_LIMITS, readReason, reasonPatch } from '../bridge-studio/model'
import { fmtM, fmtPeak, signed } from '../bridge-studio/format'
import RetestPanel from '../inquiry-hub/RetestPanel'
import { LEVELS, SDG_TARGETS, composeGoals, goalsFrom, type Goal, type Level } from '../lessons/model'
import {
  EXAMPLE_LIMITS, confirmPatch, figures, goalFact, proposalConfirmed, readiness, reasonExample, statementExample, statementOf,
  statementPatch, trialOf, unconfirm, type Figures, type Trial,
} from './model'
import { GROUP } from './store'
import s from './showcase.module.css'

export type FlowStep = 0 | 1 | 2
export const FLOW_STEPS = ['두 설계 비교', '목표 판단', '제안서 확인'] as const

type View = Parameters<typeof CompareStage>[0]['view']

type Common = {
  record: Record6
  trial: Trial
  f: Figures
  /** 내용을 고치는 변경분. 확정된 제안서가 있으면 "작성 중"으로 되돌린다. */
  edit: (p: Partial<Record6>) => void
  onStep: (n: FlowStep) => void
  goWorkshop: () => void
}

/** 저장하는 동안 앞뒤 공백이 잘려도 입력 중인 글자가 사라지지 않도록, 입력은 이 칸이 들고 있다. */
function Area({ id, value, onChange, rows = 3, max = 400, placeholder, label }: {
  id: string; value: string; onChange: (v: string) => void; rows?: number; max?: number; placeholder?: string; label: string
}) {
  const [text, setText] = useState(value)
  const last = useRef(value)
  useEffect(() => {
    if (value !== last.current && value.trim() !== text.trim()) setText(value)
    last.current = value
  }, [value, text])
  return (
    <textarea
      id={id} className={s.field} rows={rows} maxLength={max} value={text} placeholder={placeholder} aria-label={label}
      onChange={e => { setText(e.target.value); onChange(e.target.value) }}
    />
  )
}

function Gauge({ a, b, limit }: { a: number | null; b: number | null; limit: number }) {
  const pct = (n: number) => `${Math.max(0, Math.min(100, (n / limit) * 100))}%`
  const used = b ?? a
  return (
    <div className={s.gauge} role="img" aria-label={used === null ? `재료 한도 ${limit}m, 아직 재지 않았어요` : `재료 한도 ${limit}m 가운데 ${fmtM(used)} 사용`}>
      <div className={s.gaugeTrack}>
        {b !== null && <i className={s.gaugeFill} style={{ width: pct(b) }} />}
        {a !== null && <b className={s.gaugeTick} style={{ left: pct(a) }} />}
      </div>
      <span><em>0</em><em>한도 {limit}m</em></span>
    </div>
  )
}

const dir = (n: number | null) => (n === null || n === 0 ? 'flat' : n < 0 ? 'down' : 'up')

/** 처음 실험과 최종 실험의 두 줄. 비교할 수 없을 때는 변화량을 만들지 않고 이유만 보여 준다. */
function Numbers({ f, compact }: { f: Figures; compact?: boolean }) {
  const { peak, material } = f
  const ok = f.status === 'ok'
  const empty = f.status === 'waiting' || f.status === 'none'
  const bPeak = peak.b !== null ? fmtPeak(peak.b) : empty ? '다시 실험 전' : '—'
  const bMat = material.b !== null ? fmtM(material.b) : empty ? '다시 실험 전' : '—'
  return (
    <div className={s.nums} data-compact={compact ? '1' : '0'}>
      <div className={s.numLine}>
        <span className={s.numLabel}>최대 상대 처짐</span>
        <div className={s.numRow}>
          <b>{peak.a !== null ? fmtPeak(peak.a) : '—'}</b><i aria-hidden>→</i><b data-empty={peak.b === null ? '1' : '0'}>{bPeak}</b>
          {ok && peak.delta !== null && (
            <span className={s.delta} data-dir={dir(peak.delta)}>
              {signed(peak.delta, 2)}{peak.percent !== null ? ` (${signed(peak.percent, 1)}%)` : ''}
            </span>
          )}
        </div>
        <small>아래로 처진 정도를 견준 상대 값 · 작을수록 덜 처져요</small>
      </div>
      <div className={s.numLine}>
        <span className={s.numLabel}>사용한 재료</span>
        <div className={s.numRow}>
          <b>{material.a !== null ? fmtM(material.a) : '—'}</b><i aria-hidden>→</i><b data-empty={material.b === null ? '1' : '0'}>{bMat}</b>
          {ok && material.delta !== null && <span className={s.delta} data-dir="flat">{signed(material.delta, 1)}m</span>}
        </div>
        <Gauge a={material.a} b={material.b} limit={material.limit} />
        <small>{material.left === null ? `한도 ${material.limit}m` : `한도 ${material.limit}m · 남은 재료 ${fmtM(material.left)}`}</small>
      </div>
    </div>
  )
}

function Stepper({ step, onStep, record, f }: { step: FlowStep; onStep: (n: FlowStep) => void; record: Record6; f: Figures }) {
  const goalsDone = goalsFrom(record).length > 0 && !readiness(record).missing.includes('목표 판단과 근거')
  const done = [f.status === 'ok', goalsDone, proposalConfirmed(record)]
  return (
    <nav className={s.stepper} aria-label="비교와 제안 단계">
      {FLOW_STEPS.map((label, i) => (
        <button key={label} type="button" aria-current={step === i ? 'step' : undefined} data-done={done[i] ? '1' : '0'} onClick={() => onStep(i as FlowStep)}>
          <span>{done[i] ? '✓' : i + 1}</span>{label}
        </button>
      ))}
    </nav>
  )
}

function Empty({ f, goWorkshop }: { f: Figures; goWorkshop: () => void }) {
  return (
    <div className={s.emptyCard} role="status">
      <h2>{f.status === 'none' ? '아직 비교할 실험이 없어요' : '고친 설계로 다시 실험해 봐요'}</h2>
      <p>{f.note}</p>
      <button type="button" className={s.primary} onClick={goWorkshop}>교량 공방으로 가기</button>
    </div>
  )
}

// ───────── ⑥-1 두 설계 비교 ─────────

function Compare({ record, trial, f, edit, goWorkshop }: Common) {
  const [view, setView] = useState<View>('overlay' as View)
  const [pane, setPane] = useState<'figure' | 'numbers'>('figure')
  if (f.status === 'none' || f.status === 'waiting') return <Empty f={f} goWorkshop={goWorkshop} />
  const data = compareData({ first: trial.first ?? undefined, last: trial.final ?? undefined, history: record.history, vehicle: record.vehicle, criteria: record.criteria })
  const vehicle = trial.first ? VEHICLE_LABEL[trial.first.vehicle] : ''
  const reason = readReason(record)
  return (
    <div className={s.cmp} data-pane={pane}>
      <div className={s.swap} role="group" aria-label="보기 전환">
        <button type="button" aria-pressed={pane === 'figure'} onClick={() => setPane('figure')}>그림 비교</button>
        <button type="button" aria-pressed={pane === 'numbers'} onClick={() => setPane('numbers')}>숫자와 이유</button>
      </div>
      <section className={s.cmpStage} aria-label="두 설계 그림 비교" data-on={pane === 'figure' ? '1' : '0'}>
        <CompareStage data={data} view={view} onView={setView} memberColor={trial.final?.design.color ?? record.draft?.color} />
      </section>
      <section className={s.cmpSide} aria-label="숫자와 이유" data-on={pane === 'numbers' ? '1' : '0'}>
        <header className={s.cmpHead}>
          <h2>두 설계 비교</h2>
          {vehicle && <span className={s.chip}>{vehicle}로 실험</span>}
        </header>
        <Numbers f={f} />
        <p className={s.verdict} data-status={f.status} role="status">{f.note}</p>
        <div className={s.fieldBox}>
          <div className={s.fieldHead}>
            <label htmlFor="sc-reason">왜 이렇게 고쳤나요?</label>
            <button type="button" className={s.linkBtn} disabled={reason.trim() !== ''} onClick={() => edit(reasonPatch(record, reasonExample(record)))}>예시 문장 넣기</button>
          </div>
          <Area id="sc-reason" label="고친 이유" value={reason} rows={3} placeholder="무엇을 바꿨고, 왜 그렇게 생각했는지 적어요." onChange={v => edit(reasonPatch(record, v))} />
        </div>
        <details className={s.what}>
          <summary>다른 조건으로 확인해 보기</summary>
          <RetestPanel record={record} enabled onRecord={next => edit({ history: next.history })} />
        </details>
        <details className={s.what}>
          <summary>이 그림과 숫자가 말해 주지 않는 것</summary>
          <p className={s.foot}><b>변형 확대 표시</b> · 처짐이 잘 보이도록 그림에서는 실제보다 크게 그렸어요.</p>
          <ul>{MODEL_LIMITS.map(t => <li key={t}>{t}</li>)}</ul>
        </details>
        <p className={s.foot}><b>변형 확대 표시</b> · 그림의 처짐은 크게 그린 것이에요. 숫자는 상대 비교용이에요.</p>
      </section>
    </div>
  )
}

// ───────── ⑥-2 목표 판단 ─────────

const tone = (l: Level | '') => (l === '충족' ? 'ok' : l === '일부' ? 'mid' : l === '부족' ? 'low' : 'none')

function Judge({ record, edit }: Common) {
  const goals = goalsFrom(record)
  const set = (i: number, part: Partial<Goal>) => edit({ justification: composeGoals(goals.map((g, k) => (k === i ? { ...g, ...part } : g))) })
  if (!goals.length) {
    return <div className={s.emptyCard} role="status"><h2>성공 기준이 아직 없어요</h2><p>3차시에서 기준을 정하면 여기서 판단할 수 있어요.</p></div>
  }
  return (
    <section className={s.judge} aria-label="목표 판단">
      <header className={s.judgeHead}>
        <h2>우리가 세운 목표를 이뤘을까요?</h2>
        <p>실험 숫자는 근거로만 보여 줘요. 이뤘는지는 우리 모둠이 판단해요.</p>
      </header>
      <ul className={s.goals}>
        {goals.map((g, i) => {
          const fact = goalFact(g.criterion, record)
          return (
            <li key={i} className={s.goal} data-tone={tone(g.level)}>
              <span className={s.goalNo}>목표 {i + 1}</span>
              <h3>{g.criterion}</h3>
              <p className={s.goalFact} data-empty={fact ? '0' : '1'}>{fact || '두 설계를 견주고 나면 실험 근거를 불러올 수 있어요.'}</p>
              <div className={s.levels} role="group" aria-label={`목표 ${i + 1} 판단`}>
                {LEVELS.map(l => (
                  <button key={l} type="button" aria-pressed={g.level === l} data-tone={tone(l)} onClick={() => set(i, { level: g.level === l ? '' : l })}>{l}</button>
                ))}
              </div>
              <div className={s.fieldHead}>
                <label htmlFor={`sc-goal-${i}`}>판단한 까닭</label>
                <button type="button" className={s.linkBtn} disabled={!fact} onClick={() => set(i, { evidence: fact })}>실험에서 근거 불러오기</button>
              </div>
              <Area id={`sc-goal-${i}`} label={`목표 ${i + 1} 판단 근거`} value={g.evidence} rows={3} placeholder="실험 결과에서 무엇을 보고 그렇게 판단했나요?" onChange={v => set(i, { evidence: v })} />
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// ───────── ⑥-3 제안서 확인 ─────────

function Mark({ children }: { children: string }) {
  return <span className={s.unfilled}>{children}</span>
}

function Proposal({ record, trial, f, edit, onStep, onConfirm }: Common & { onConfirm: () => void }) {
  const ready = readiness(record)
  const confirmed = proposalConfirmed(record)
  const goals = goalsFrom(record)
  const statement = statementOf(record)
  const shown = trial.final ?? trial.first
  const vehicle = shown ? VEHICLE_LABEL[shown.vehicle] : record.vehicle ? VEHICLE_LABEL[record.vehicle] : ''
  const sample = statementExample(record)
  const isSample = statement.trim() !== '' && statement.trim() === sample.trim()
  const target = SDG_TARGETS.find(t => t.id === record.sdg)
  return (
    <article className={s.sheet} data-confirmed={confirmed ? '1' : '0'} aria-label="마을 회의장 제안서">
      <header className={s.sheetHead}>
        <div>
          <p className={s.kicker}>마을 회의장 제안서 · {GROUP}모둠</p>
          <h2>{record.problem || '우리 모둠이 고른 문제'}{vehicle && <small> · {vehicle}</small>}</h2>
          {record.needs.trim() && <p className={s.voice}>주민의 목소리 · {record.needs}</p>}
        </div>
        <span className={s.stamp} data-on={confirmed ? '1' : '0'}>{confirmed ? '확정됨' : '작성 중'}</span>
      </header>

      <div className={s.sheetBody}>
        <section className={s.sheetMain}>
          <div className={s.fieldHead}>
            <label htmlFor="sc-statement">우리 모둠은 누구를 위해 어떤 길을 제안하나요?{isSample && <em className={s.sampleTag}>예시 문장 · 고쳐 써도 돼요</em>}</label>
            <button type="button" className={s.linkBtn} disabled={statement.trim() !== ''} onClick={() => edit(statementPatch(record, sample))}>예시 문장 넣기</button>
          </div>
          <Area id="sc-statement" label="우리 모둠의 제안 한 문장" value={statement} rows={2} max={300} placeholder="예) 우리는 ○○를 위해 ○○ 길을 제안해요." onChange={v => edit(statementPatch(record, v))} />

          <div className={s.evidence}>
            <div className={s.mini}>
              {shown
                ? <DesignSvg design={shown.design} compact title={trial.final ? '최종 설계' : '처음 설계'} />
                : <p className={s.placeholder}>미작성 · 공방에서 설계하면 그림이 나타나요.</p>}
              <span>{trial.final ? '최종 설계' : shown ? '처음 설계(다시 실험 전)' : ''}</span>
            </div>
            <Numbers f={f} compact />
          </div>

          <div className={s.block}>
            <div className={s.fieldHead}>
              <h3>남은 한계 {!record.limits.trim() && <Mark>미작성</Mark>}</h3>
              <button type="button" className={s.linkBtn} disabled={record.limits.trim() !== ''} onClick={() => edit({ limits: EXAMPLE_LIMITS })}>예시 넣기</button>
            </div>
            <Area id="sc-limits" label="남은 한계" value={record.limits} rows={2} placeholder="이 제안이 아직 말해 주지 못하는 것은 무엇인가요?" onChange={v => edit({ limits: v })} />
          </div>
        </section>

        <aside className={s.sheetSide} aria-label="목표 판단과 SDG 연결">
          <div className={s.block}>
            <h3>목표 판단 <button type="button" className={s.linkBtn} onClick={() => onStep(1)}>고치기</button></h3>
            {goals.length === 0 ? <Mark>미작성</Mark> : (
              <ul className={s.goalList}>
                {goals.map((g, i) => (
                  <li key={i} data-tone={tone(g.level)}>
                    <b>{g.level || '미작성'}</b><span>{g.criterion}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={s.block}>
            <h3>SDG 11 연결 {!record.sdg && <Mark>미작성</Mark>}</h3>
            <div className={s.sdg} role="group" aria-label="SDG 11 세부목표">
              {SDG_TARGETS.map(t => (
                <button key={t.id} type="button" aria-pressed={record.sdg === t.id} onClick={() => edit({ sdg: record.sdg === t.id ? '' : t.id })} title={t.text}>
                  <b>{t.id}</b>{t.text}
                </button>
              ))}
            </div>
            {target && <p className={s.foot}>11 지속가능한 도시와 공동체 · {target.id} {target.text}</p>}
          </div>
        </aside>
      </div>

      <footer className={s.sheetFoot}>
        {confirmed
          ? <p>마을 기록으로 남아 있어요. 내용을 고치면 다시 확정해야 해요.</p>
          : ready.ok
            ? <p>필요한 칸을 모두 채웠어요. 확정하면 마을 기록으로 남아요.</p>
            : <p data-warn="1">아직 빠진 것 · {ready.missing.join(' · ')}</p>}
        <button type="button" className={s.primary} disabled={!ready.ok || confirmed} onClick={onConfirm}>{confirmed ? '제안서 확정됨' : '제안서 확정'}</button>
      </footer>
    </article>
  )
}

export default function CompareFlow({ record, step, onStep, patch, onConfirm, goWorkshop }: {
  record: Record6
  step: FlowStep
  onStep: (n: FlowStep) => void
  patch: (p: Partial<Record6>) => void
  onConfirm: (p: Partial<Record6>) => void
  goWorkshop: () => void
}) {
  const trial = trialOf(record)
  const f = figures(trial.first, trial.final, trial.blocked)
  const edit = (p: Partial<Record6>) => patch(unconfirm(record, p))
  const common: Common = { record, trial, f, edit, onStep, goWorkshop }
  return (
    <div className={s.flow} data-step={step}>
      <Stepper step={step} onStep={onStep} record={record} f={f} />
      <div className={s.flowBody}>
        {step === 0 && <Compare {...common} />}
        {step === 1 && <Judge {...common} />}
        {step === 2 && <Proposal {...common} onConfirm={() => { const p = confirmPatch(record); if (p) onConfirm(p) }} />}
      </div>
    </div>
  )
}
