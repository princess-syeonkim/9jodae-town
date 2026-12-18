'use client'

import { useState } from 'react'
import type { Resident } from '../shared/contract'
import s from './lessons.module.css'
import Aid from './Aid'
import MapView from './MapView'
import { RESIDENT_INFO, VEHICLE_HINT } from './data'
import { useDraft, useFields, useSaver } from './hooks'
import { RESIDENTS, VEHICLES, VEHICLE_TEXT, cleanCriteria, interviewsOf, looksMeasurable, notePatch } from './model'
import { Card, DraftText, Example } from './ui'
import type { LessonCtx } from './ui'

export const NEED_KEYS = RESIDENTS.flatMap((r) => [`${RESIDENT_INFO[r].name} 요구`, `${RESIDENT_INFO[r].name} 충돌`])

/** 2차시 문제 정의서를 도움 질문에 넘길 학생 서술로 묶는다. */
export function definitionText(r: LessonCtx['p']['record']): string {
  const v = (t: string) => t.trim() || '(미작성)'
  return [
    `문제: ${v(r.problem)}`,
    `요구와 충돌: ${v(r.needs)}`,
    `우선순위: ${v(r.priority)}`,
    `시험 차량: ${r.vehicle ? VEHICLE_TEXT[r.vehicle] : '(미선택)'}`,
    `성공 기준: ${v(r.criteria.join(' / '))}`,
  ].join('\n')
}

export default function Lesson2({ p, stepId }: LessonCtx) {
  const r = p.record
  if (stepId === 'restore') return <Restore {...{ p }} />
  if (stepId === 'interview') return <Interviews p={p} />
  if (stepId === 'needs') return <Needs p={p} />
  if (stepId === 'define') return <Define p={p} />
  return (
    <div className={s.split}>
      <Card title="우리 문제 정의서">
        <pre style={{ whiteSpace: 'pre-wrap', margin: 0, font: 'inherit' }}>{definitionText(r)}</pre>
      </Card>
      <div className={s.stack}>
        <Aid
          p={p}
          kind="coach"
          student={definitionText(r)}
          title="도움 질문"
          fallback={
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>우리 기준은 어떤 주민의 요구에서 나왔나요?</li>
              <li>기준이 이루어졌는지 무엇으로 확인할 수 있나요?</li>
              <li>충돌하는 요구 중 하나를 포기했다면 그 이유는?</li>
            </ul>
          }
        />
        <DraftText label="질문을 읽고 받아들이거나 미룬 이유" rows={3} value={r.notes[2] ?? ''} toPatch={(v) => notePatch(r, 2, v)} />
      </div>
    </div>
  )
}

function Restore({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  return (
    <div className={s.split}>
      <Card title="1차시 지도(다리가 끊긴 뒤)">
        <MapView phase="after" marks={r.marks} label="1차시에 표시한 지도" />
      </Card>
      <div className={s.stack}>
        <Card title="문제 한 줄">
          {r.problem ? <p style={{ margin: 0, fontWeight: 700 }}>{r.problem}</p> : <p className={s.warn}>1차시 문제 한 줄이 비어 있어요. 선생님께 알려 주세요.</p>}
        </Card>
        <Card title="표시한 곳">
          {r.marks.length ? (
            <ol style={{ margin: 0, paddingLeft: 20 }}>
              {r.marks.map((m, i) => (
                <li key={i}><b>{m.place}</b> {m.note}</li>
              ))}
            </ol>
          ) : (
            <p className={s.muted}>표시가 없어요.</p>
          )}
        </Card>
      </div>
    </div>
  )
}

function Interviews({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const { save } = useSaver()
  const [who, setWho] = useState<Resident | null>(null)
  const [ask, setAsk] = useState('')
  return (
    <div className={s.stack}>
      <div className={s.row} role="group" aria-label="주민 고르기">
        {RESIDENTS.map((id) => (
          <button key={id} type="button" className={`${s.chip} ${who === id ? s.chipOn : ''}`} aria-pressed={who === id} onClick={() => setWho(who === id ? null : id)}>
            {RESIDENT_INFO[id].name} <span className={s.muted}>({interviewsOf(r.interviews, id).length})</span>
          </button>
        ))}
      </div>
      {!who && <p className={s.notice}>만날 주민을 한 명 고르세요. 한 번에 한 명과 이야기해요.</p>}
      {who && (
        <div className={s.split}>
          <Aid
            p={p}
            kind="resident"
            resident={who}
            student=""
            title={`${RESIDENT_INFO[who].name}과 이야기`}
            fallback={
              <>
                <p className={s.muted}>가상 주민 카드</p>
                <p style={{ margin: 0 }}>{RESIDENT_INFO[who].card}</p>
                <label className={s.label}>
                  내가 할 질문
                  <input className={s.input} value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="언제·어디서·얼마나를 넣어 물어봐요" />
                </label>
                <Example>{RESIDENT_INFO[who].ask}</Example>
                <button
                  type="button"
                  className={`${s.btn} ${s.primary}`}
                  disabled={!ask.trim()}
                  onClick={() => {
                    if (save({ interviews: [...r.interviews, { resident: who, ask: ask.trim(), answer: RESIDENT_INFO[who].card, source: 'card' }] })) setAsk('')
                  }}
                >
                  질문하고 카드로 답 듣기
                </button>
              </>
            }
          />
          <Card title="인터뷰 기록">
            {interviewsOf(r.interviews, who).length ? (
              <ol style={{ margin: 0, paddingLeft: 20 }}>
                {interviewsOf(r.interviews, who).map((v, i) => (
                  <li key={i}>
                    <b>질문</b> {v.ask}
                    <br />
                    <b>답</b> {v.answer} <span className={s.tag}>{v.source === 'live' ? '대화' : '카드'}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={s.muted}>아직 기록이 없어요.</p>
            )}
          </Card>
        </div>
      )}
    </div>
  )
}

function Needs({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [f, set] = useFields(r.needs, NEED_KEYS, (needs) => ({ needs }))
  return (
    <Card title="요구와 충돌 표 — 내 말로 써요">
      <table className={s.table}>
        <thead>
          <tr>
            <th scope="col">주민</th>
            <th scope="col">원하는 것(요구)</th>
            <th scope="col">누구의 요구와 부딪히나(충돌)</th>
          </tr>
        </thead>
        <tbody>
          {RESIDENTS.map((id) => {
            const n = RESIDENT_INFO[id].name
            return (
              <tr key={id}>
                <th scope="row">{n} <span className={s.muted}>({interviewsOf(r.interviews, id).length}회)</span></th>
                <td><textarea aria-label={`${n} 요구`} className={s.textarea} rows={2} value={f[`${n} 요구`] ?? ''} onChange={(e) => set(`${n} 요구`, e.target.value)} /></td>
                <td><textarea aria-label={`${n} 충돌`} className={s.textarea} rows={2} value={f[`${n} 충돌`] ?? ''} onChange={(e) => set(`${n} 충돌`, e.target.value)} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <Example>상인: 트럭이 빨리 다니길 원함 → 환경 단체의 “공사 최소화”와 부딪힘</Example>
    </Card>
  )
}

function Define({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const { save } = useSaver()
  const [list, setList] = useDraft<string[]>([0, 1, 2].map((i) => r.criteria[i] ?? ''), (v) => ({ criteria: cleanCriteria(v) }))
  return (
    <div className={s.split}>
      <div className={s.stack}>
        <DraftText label="우선순위 — 누구의 어떤 이동을 먼저 회복할까요?" value={r.priority} toPatch={(priority) => ({ priority })} />
        <div className={s.label}>
          시험 차량 (자원 절약을 우선해도 꼭 골라요)
          <div className={s.row} role="radiogroup" aria-label="시험 차량">
            {VEHICLES.map((v) => (
              <button key={v} type="button" role="radio" aria-checked={r.vehicle === v} className={`${s.chip} ${r.vehicle === v ? s.chipOn : ''}`} onClick={() => save({ vehicle: v })}>
                {VEHICLE_TEXT[v]}
              </button>
            ))}
          </div>
          {r.vehicle && <span className={s.muted}>{VEHICLE_HINT[r.vehicle]}</span>}
        </div>
      </div>
      <Card title="성공 기준 2~3개 — 확인할 수 있게">
        <div className={s.stack}>
          {list.map((c, i) => (
            <label key={i} className={s.label}>
              기준 {i + 1}{i === 2 ? ' (선택)' : ''}
              <input className={s.input} value={c} onChange={(e) => setList(list.map((x, j) => (j === i ? e.target.value : x)))} />
              {c.trim() && (looksMeasurable(c) ? <span className={s.tag}>확인 방법이 보여요</span> : <span className={`${s.tag} ${s.tagWarn}`}>숫자·비교로 확인할 수 있게 바꿔 볼까요?</span>)}
            </label>
          ))}
          <Example>마을버스가 다리를 지날 때 많이 처지지 않는다 → “버스가 지날 때 처짐이 기준선 이하”</Example>
        </div>
      </Card>
    </div>
  )
}
