'use client'

import { useState } from 'react'
import type { Design } from '../shared/contract'
import s from './lessons.module.css'
import { PullPush, Racking, VehicleBend } from './ConceptLab'
import DesignView from './DesignView'
import GridEditor from './GridEditor'
import { useDraft, useFields, useSaver } from './hooks'
import { VEHICLE_TEXT, baseDesign, extraMembers, lessonMissing, notePatch, pickIdea } from './model'
import { Card, DraftText, Example } from './ui'
import type { LessonCtx } from './ui'

export const L3_NOTE_KEYS = ['처짐 예상', '처짐 관찰', '모양 관찰'] as const
const MAX_IDEAS = 3

export default function Lesson3({ p, stepId }: LessonCtx) {
  const r = p.record
  if (stepId === 'goal')
    return (
      <div className={s.split}>
        <Card title="2차시에 정한 성공 기준">
          {r.criteria.length ? <ol style={{ margin: 0, paddingLeft: 20 }}>{r.criteria.map((c, i) => <li key={i}><b>{c}</b></li>)}</ol> : <p className={s.warn}>성공 기준이 비어 있어요. 선생님께 알려 주세요.</p>}
        </Card>
        <Card title="우리 모둠 선택">
          <p style={{ margin: 0 }}>시험 차량: <b>{r.vehicle ? VEHICLE_TEXT[r.vehicle] : '미선택'}</b></p>
          <p style={{ margin: 0 }}>우선순위: {r.priority || '미작성'}</p>
          <p className={s.muted}>오늘은 이 기준을 지킬 다리 구조의 원리를 실험해요.</p>
        </Card>
      </div>
    )
  if (stepId === 'force') return <Forces p={p} />
  if (stepId === 'shape') return <Shapes p={p} />
  if (stepId === 'ideas') return <Ideas p={p} />
  if (stepId === 'choose') return <Choose p={p} />
  const miss = lessonMissing(3, r)
  return (
    <div className={s.split}>
      <Card title="선택한 대안">{r.ideas[0] ? <DesignView design={r.ideas[0]} label="선택안" /> : <p className={s.muted}>대안이 없어요.</p>}</Card>
      <Card title="확인">
        {miss.length ? <p className={s.warn}>아직 빈 곳: {miss.join(', ')}</p> : <p className={s.tag}>모두 저장됐어요</p>}
        <p className={s.muted}>다음 시간 설계 공방에서 이 선택안으로 시작해요.</p>
      </Card>
    </div>
  )
}

function Forces({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [f, set] = useFields(r.notes[3] ?? '', L3_NOTE_KEYS, (t) => notePatch(r, 3, t))
  const [pos, setPos] = useState(0)
  const predicted = !!f['처짐 예상']?.trim()
  return (
    <div className={s.split}>
      <div className={s.stack}>
        <Card title="당기기와 누르기">
          <PullPush />
        </Card>
      </div>
      <div className={s.stack}>
        <label className={s.label}>
          먼저 예상해요 — 차가 어디 있을 때 가장 많이 처질까요?
          <textarea className={s.textarea} rows={2} value={f['처짐 예상'] ?? ''} onChange={(e) => set('처짐 예상', e.target.value)} />
        </label>
        {predicted ? (
          <Card title="차량을 옮기며 관찰">
            <VehicleBend pos={pos} onPos={setPos} />
            <label className={s.label}>
              관찰한 것
              <textarea className={s.textarea} rows={2} value={f['처짐 관찰'] ?? ''} onChange={(e) => set('처짐 관찰', e.target.value)} />
            </label>
          </Card>
        ) : (
          <p className={s.muted}>예상을 쓰면 관찰 그림이 열려요.</p>
        )}
      </div>
    </div>
  )
}

function Shapes({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [f, set] = useFields(r.notes[3] ?? '', L3_NOTE_KEYS, (t) => notePatch(r, 3, t))
  return (
    <div className={s.stack}>
      <Card title="옆에서 밀어 보기">
        <Racking />
      </Card>
      <label className={s.label}>
        세 모양은 어떻게 달랐나요? 왜 그럴까요?
        <textarea className={s.textarea} rows={2} value={f['모양 관찰'] ?? ''} onChange={(e) => set('모양 관찰', e.target.value)} />
      </label>
    </div>
  )
}

function Ideas({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const [ideas, setIdeas] = useDraft<Design[]>(r.ideas.length ? r.ideas : [baseDesign()], (v) => ({ ideas: v }), 500)
  const [open, setOpen] = useState(0)
  const cur = Math.min(open, ideas.length - 1)
  return (
    <div className={s.stack}>
      <div className={s.row} role="tablist" aria-label="대안">
        {ideas.map((d, i) => (
          <button key={i} type="button" role="tab" aria-selected={cur === i} className={`${s.chip} ${cur === i ? s.chipOn : ''}`} onClick={() => setOpen(i)}>
            대안 {i + 1} · 부재 {extraMembers(d)}
          </button>
        ))}
        {ideas.length < MAX_IDEAS && (
          <button type="button" className={s.btn} onClick={() => { setIdeas([...ideas, baseDesign()]); setOpen(ideas.length) }}>+ 대안 추가</button>
        )}
        {ideas.length > 1 && (
          <button type="button" className={`${s.btn} ${s.danger}`} onClick={() => { setIdeas(ideas.filter((_, i) => i !== cur)); setOpen(0) }}>대안 {cur + 1} 지우기</button>
        )}
      </div>
      <GridEditor key={`${cur}-${ideas.length}`} compact showTie={false} value={ideas[cur]} onChange={(d) => setIdeas(ideas.map((x, i) => (i === cur ? d : x)))} label={`3차시 대안 ${cur + 1}`} />
    </div>
  )
}

function Choose({ p }: Pick<LessonCtx, 'p'>) {
  const r = p.record
  const { save } = useSaver()
  const drawn = r.ideas.filter((d) => extraMembers(d) > 0).length
  return (
    <div className={s.split}>
      <div className={s.stack}>
        {r.lab && <p className={s.notice}>4차시 도면이 이미 저장돼 있어 선택을 바꿔도 덮어쓰지 않아요.</p>}
        {drawn < 2 && <p className={s.warn}>부재가 있는 대안이 2개 이상 필요해요.</p>}
        <div className={s.split}>
          {r.ideas.map((d, i) => (
            <div key={i} className={s.card}>
              <DesignView design={d} small label={`대안 ${i + 1}`} />
              <button type="button" className={`${s.chip} ${i === 0 ? s.chipOn : ''}`} aria-pressed={i === 0} onClick={() => save({ ideas: pickIdea(r.ideas, i) })}>
                {i === 0 ? '선택됨' : '이 대안 선택'}
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className={s.stack}>
        <DraftText label="선택 근거 — 어떤 주민 요구를 지키나요? 오늘 실험 중 무엇이 근거인가요?" rows={3} value={r.strategy} toPatch={(strategy) => ({ strategy })} />
        <DraftText label="예상 — 차가 지나갈 때 어디가 가장 걱정되나요?" rows={2} value={r.prediction} toPatch={(prediction) => ({ prediction })} />
        <Example>어르신 병원 이동을 위해 버스가 안전해야 해서, 옆으로 밀어도 모양을 지킨 삼각형을 가운데에 많이 넣었다.</Example>
      </div>
    </div>
  )
}
