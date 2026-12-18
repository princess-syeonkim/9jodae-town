'use client'

import { useState } from 'react'
import type { Record6 } from '../shared/contract'
import s from './lessons.module.css'
import MapView from './MapView'
import { useDraft, useFields } from './hooks'
import { PLACES, addMark, lessonMissing, notePatch, removeMark, updateMark } from './model'
import type { Mark } from './model'
import { Card, DraftText, Example } from './ui'
import type { LessonCtx } from './ui'

export const L1_NOTE_KEYS = ['집중호우 대처 행동', '통학로 불편'] as const

export default function Lesson1({ p, stepId }: LessonCtx) {
  const r = p.record
  if (stepId === 'open')
    return (
      <div className={s.split}>
        <Card title="지난여름, 우리 마을">
          <MapView phase="before" marks={[]} label="폭우 전 마을" />
        </Card>
        <div className={s.stack}>
          <p className={s.notice}>이 마을과 피해 이야기는 수업을 위해 만든 가상 사례예요.</p>
          <Card title="떠올려 봐요">
            <p style={{ margin: 0 }}>지난여름 집중호우로 강물이 넘쳐 마을 다리가 끊겼어요. 눈이 내린 지금도 주민들은 먼 길을 돌아 학교·병원·시장에 가요.</p>
          </Card>
          <p className={s.muted}>폭우가 온 날 우리 마을에서 무엇이 멈췄을지 모둠에서 이야기해요.</p>
        </div>
      </div>
    )
  if (stepId === 'compare') return <Compare marks={r.marks} />
  if (stepId === 'mark' || stepId === 'explain') return <Marks p={p} explain={stepId === 'explain'} />
  if (stepId === 'problem')
    return (
      <div className={s.split}>
        <Card title="우리 지도">
          <MapView phase="after" marks={r.marks} label="표시한 지도" />
        </Card>
        <div className={s.stack}>
          <DraftText label="우리 모둠이 풀 문제 한 줄" value={r.problem} toPatch={(problem) => ({ problem })} placeholder="누구의 이동을 어떻게 회복할까요?" />
          <Example>강 건너 병원에 다니는 어르신의 이동 시간이 길어졌다.</Example>
          <p className={s.notice}>SDG 11.5 — 재난으로 피해를 입는 사람을 줄여요. 다리는 방법이고, 문제는 “누가 무엇을 못 하고 있는가”예요.</p>
        </div>
      </div>
    )
  const miss = lessonMissing(1, r)
  return (
    <div className={s.split}>
      <Card title="오늘 기록">
        <MapView phase="after" marks={r.marks} label="오늘 지도" />
      </Card>
      <Card title="확인">
        <p style={{ margin: 0 }}>표시 {r.marks.length}개 · 문제: {r.problem || '미작성'}</p>
        {miss.length ? <p className={s.warn}>아직 빈 곳: {miss.join(', ')}</p> : <p className={s.tag}>모두 저장됐어요</p>}
        <p className={s.muted}>다음 시간에는 이 지도를 들고 주민을 만나요.</p>
      </Card>
    </div>
  )
}

function Compare({ marks }: { marks: Record6['marks'] }) {
  const [phase, setPhase] = useState<'before' | 'after'>('before')
  return (
    <div className={s.stack}>
      <div className={s.row} role="radiogroup" aria-label="지도 시점">
        {(['before', 'after'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={phase === k} className={`${s.chip} ${phase === k ? s.chipOn : ''}`} onClick={() => setPhase(k)}>
            {k === 'before' ? '끊기기 전' : '끊긴 뒤'}
          </button>
        ))}
        <span className={s.muted}>학교·병원·시장·공장으로 가는 길을 손가락으로 따라가 봐요.</span>
      </div>
      <MapView phase={phase} marks={marks} label="전후 비교 지도" />
    </div>
  )
}

function Marks({ p, explain }: Pick<LessonCtx, 'p'> & { explain: boolean }) {
  const r = p.record
  const [marks, setMarks] = useDraft<Mark[]>(r.marks, (m) => ({ marks: m }), 400)
  const [place, setPlace] = useState<string>(PLACES[0])
  const [sel, setSel] = useState<number | null>(null)
  const [f, set] = useFields(r.notes[1] ?? '', L1_NOTE_KEYS, (t) => notePatch(r, 1, t))
  return (
    <div className={s.split}>
      <div className={s.stack}>
        {!explain && (
          <div className={s.row} role="radiogroup" aria-label="표시할 장소">
            {PLACES.map((pl) => (
              <button key={pl} type="button" role="radio" aria-checked={place === pl} className={`${s.chip} ${place === pl ? s.chipOn : ''}`} onClick={() => setPlace(pl)}>
                {pl}
              </button>
            ))}
          </div>
        )}
        <MapView
          phase="after"
          marks={marks}
          selected={sel}
          label="표시 지도"
          onTap={explain ? undefined : (x, y) => { setMarks(addMark(marks, place, x, y)); setSel(marks.length) }}
          onSelect={setSel}
          onMove={(i, x, y) => setMarks(updateMark(marks, i, { x, y }))}
        />
      </div>
      <div className={s.stack}>
        <Card title={explain ? '표시마다 이유 쓰기' : '표시 목록'}>
          {!marks.length && <p className={s.muted}>지도를 눌러 “{place}”를 표시해요.</p>}
          <ul className={s.markList}>
            {marks.map((m, i) => (
              <li key={i} className={s.markItem} onFocus={() => setSel(i)}>
                <span className={s.markNo} aria-hidden>{i + 1}</span>
                <div className={s.stack} style={{ gap: 4 }}>
                  <select aria-label={`${i + 1}번 장소`} className={s.select} value={m.place} onChange={(e) => setMarks(updateMark(marks, i, { place: e.target.value }))}>
                    {[...new Set([...PLACES, m.place])].map((pl) => <option key={pl}>{pl}</option>)}
                  </select>
                  {explain && <input aria-label={`${i + 1}번 설명`} className={s.input} value={m.note} placeholder="누가, 어디서, 얼마나 불편한가요?" onChange={(e) => setMarks(updateMark(marks, i, { note: e.target.value }))} />}
                </div>
                <button type="button" className={`${s.btn} ${s.danger}`} aria-label={`${i + 1}번 표시 지우기`} onClick={() => { setMarks(removeMark(marks, i)); setSel(null) }}>지우기</button>
              </li>
            ))}
          </ul>
          {sel !== null && marks[sel] && <p className={s.muted}>{sel + 1}번 선택됨 — 끌거나 지도에서 방향키로 옮겨요.</p>}
        </Card>
        {explain && (
          <Card title="생각해 봐요">
            {L1_NOTE_KEYS.map((k) => (
              <label key={k} className={s.label}>
                {k === '집중호우 대처 행동' ? '집중호우 경보가 오면 우리는 무엇을 해야 하나요?' : '내 통학로에서 비가 오면 불편한 곳 한 가지'}
                <textarea className={s.textarea} rows={2} value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} />
              </label>
            ))}
          </Card>
        )}
      </div>
    </div>
  )
}
