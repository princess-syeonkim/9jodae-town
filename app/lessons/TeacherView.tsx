'use client'

import { useMemo, useState } from 'react'
import type { Assessment, Criterion, Lesson, Level as AssessLevel, Record6, ToolProps } from '../shared/contract'
import { ASSESS_LEVELS } from '../shared/config'
import s from './lessons.module.css'
import DesignView from './DesignView'
import Timer from './Timer'
import { RUBRIC } from './data'
import type { StepDef } from './data'
import { VEHICLE_TEXT, evidenceOf, extraMembers, lessonMissing, parseFields, runLabel, serializeDesign, sharedScale } from './model'

const GROUP_NOS = [1, 2, 3, 4, 5, 6, 7, 8]
const ANON = ['가', '나', '다', '라', '마', '바', '사', '아']

export function phaseOf(lesson: Lesson, step: StepDef) {
  return `L${lesson}:${step.id}`
}

/** 교사 옆 패널: 대본·발문·예상 오류·개입·타이머·진행 신호·모둠 진행. */
export function TeacherSide({ p, step, lesson }: { p: ToolProps; step: StepDef; lesson: Lesson }) {
  const signal = phaseOf(lesson, step)
  return (
    <aside className={s.teacher} aria-label="교사 진행 안내">
      <Timer key={signal} minutes={step.minutes} label={step.title} />
      <div className={s.tBlock}>
        <h4>학급 진행 신호</h4>
        <p className={s.muted}>지금: {p.phase || '없음'}</p>
        <button type="button" className={`${s.btn} ${p.phase === signal ? '' : s.accent}`} onClick={() => p.setPhase(signal)} disabled={p.phase === signal}>
          {p.phase === signal ? '이 단계 안내 중' : '모든 모둠에 이 단계 안내'}
        </button>
      </div>
      <div className={s.tBlock}>
        <h4>수업 대본</h4>
        <p>{step.script}</p>
      </div>
      {step.questions.length > 0 && (
        <div className={s.tBlock}>
          <h4>발문</h4>
          <ul>{step.questions.map((q) => <li key={q}>{q}</li>)}</ul>
        </div>
      )}
      {step.errors.length > 0 && (
        <div className={s.tBlock}>
          <h4>예상 오류</h4>
          <ul>{step.errors.map((q) => <li key={q}>{q}</li>)}</ul>
        </div>
      )}
      <div className={s.tBlock}>
        <h4>개입 안내</h4>
        <p>{step.intervene}</p>
      </div>
      <div className={s.tBlock}>
        <h4>모둠 진행 (완료 조건 기준)</h4>
        <div className={s.groups}>
          {GROUP_NOS.map((g) => {
            const r = p.groups[g]
            const miss = r ? lessonMissing(lesson, r).length : null
            return (
              <div key={g} className={`${s.gCell} ${miss === 0 ? s.gDone : ''}`}>
                {g}모둠
                <br />
                {miss === null ? '기록 없음' : miss === 0 ? '완료' : `남은 ${miss}`}
              </div>
            )
          })}
        </div>
      </div>
    </aside>
  )
}

/** 교사 가운데 화면: 차시별 학급 보기. */
export function TeacherBoard({ p, lesson }: { p: ToolProps; lesson: Lesson }) {
  if (lesson === 4) return <Compare4 groups={p.groups} />
  if (lesson === 6) return <Rubric p={p} />
  return <Summary groups={p.groups} lesson={lesson} />
}

function Summary({ groups, lesson }: { groups: ToolProps['groups']; lesson: Lesson }) {
  const cols: Record<number, [string, (r: Record6) => string][]> = {
    1: [['표시', (r) => `${r.marks.length}개`], ['문제 한 줄', (r) => r.problem || '—']],
    2: [['인터뷰', (r) => `${r.interviews.length}회`], ['차량', (r) => (r.vehicle ? VEHICLE_TEXT[r.vehicle] : '—')], ['성공 기준', (r) => r.criteria.join(' / ') || '—']],
    3: [['대안', (r) => `${r.ideas.filter((d) => extraMembers(d) > 0).length}개`], ['선택 근거', (r) => r.strategy || '—'], ['예상', (r) => r.prediction || '—']],
  }
  const c = cols[lesson] ?? []
  return (
    <section className={s.card}>
      <h3 className={s.cardTitle}>학급 기록 한눈에 보기</h3>
      <table className={s.table}>
        <thead>
          <tr><th scope="col">모둠</th>{c.map(([h]) => <th key={h} scope="col">{h}</th>)}<th scope="col">남은 조건</th></tr>
        </thead>
        <tbody>
          {GROUP_NOS.map((g) => {
            const r = groups[g]
            return (
              <tr key={g}>
                <th scope="row">{g}</th>
                {c.map(([h, fn]) => <td key={h}>{r ? fn(r) : '기록 없음'}</td>)}
                <td>{r ? lessonMissing(lesson, r).join(', ') || '완료' : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

function Compare4({ groups }: { groups: ToolProps['groups'] }) {
  const [anon, setAnon] = useState(false)
  const [nums, setNums] = useState(false)
  // 정상 실험 쌍(lab·labRun)이 없으면 실패한 마지막 시도(labTry)를 보여 준다. 도면과 결과는 항상 같은 쌍.
  const shown = (r?: Record6) => (r?.labRun ? { d: r.lab ?? r.labRun.design, run: r.labRun } : r?.labTry ? { d: r.labTry.design, run: r.labTry } : null)
  const items = useMemo(() => {
    const list = GROUP_NOS.map((g) => ({ g, r: groups[g] }))
    const key = (r?: Record6) => { const v = shown(r); return v ? serializeDesign(v.d) : '' }
    // 익명일 때는 모둠 번호와 무관한 순서(도면 모양 순)로 섞는다.
    return anon ? [...list].sort((a, b) => key(a.r).localeCompare(key(b.r))) : list
  }, [groups, anon])
  const scale = sharedScale(GROUP_NOS.map((g) => groups[g]?.labRun))
  return (
    <section className={s.card}>
      <div className={s.row}>
        <h3 className={s.cardTitle} style={{ margin: 0 }}>4×2 같은 축척 비교 · 마을버스 공통 실험</h3>
        <span className={s.spacer} />
        <button type="button" className={`${s.chip} ${anon ? s.chipOn : ''}`} aria-pressed={anon} onClick={() => setAnon(!anon)}>익명 비교</button>
        <button type="button" className={`${s.chip} ${nums ? s.chipOn : ''}`} aria-pressed={nums} onClick={() => setNums(!nums)}>교사용 수치</button>
      </div>
      <div className={s.compare} style={{ marginTop: 8 }}>
        {items.map(({ g, r }, i) => {
          const v = shown(r)
          return (
            <div key={g} className={s.compareCell}>
              <b>{anon ? `${ANON[i]} 도면` : `${g}모둠`}</b>
              {v ? (
                <DesignView design={v.d} run={v.run} scale={scale} showNumbers={nums && !anon} small label={anon ? `${ANON[i]} 도면` : `${g}모둠 도면`} />
              ) : (
                <p>실험 전{r?.labDraft ? ' · 도면 작성 중' : ''}</p>
              )}
              {v && !r?.labRun && <p>정상 실험 없음 · 마지막 시도 {runLabel(v.run)}</p>}
              {!anon && r && <p>계획: {parseFields(r.plan)['바꿀 위치'] || r.plan || '—'}</p>}
            </div>
          )
        })}
      </div>
      {anon && <p className={s.muted}>익명 보기에는 도면과 실험 요약만 보여요. 수치와 글은 숨겨요.</p>}
    </section>
  )
}

function Rubric({ p }: { p: ToolProps }) {
  const groups = p.groups
  const [g, setG] = useState(GROUP_NOS.includes(p.group) ? p.group : 1)
  // 교사 전용 평가 장부(p.assess)가 주입되면 거기에 저장하고, 없으면(단독 실행) 이 화면에만 둔다.
  const [local, setLocal] = useState<Record<number, Assessment>>({})
  const saved = p.assess ? p.assess.get(g) : local[g]
  const levels = saved?.levels ?? {}
  const write = (a: Assessment) => (p.assess ? p.assess.set(g, a) : setLocal((m) => ({ ...m, [g]: a })))
  const pick = (id: Criterion, lv: AssessLevel) => {
    const next = { ...levels }
    if (next[id] === lv) delete next[id]
    else next[id] = lv
    write({ levels: next, note: saved?.note ?? '', at: Date.now() })
  }
  const r = groups[g]
  const ev = r ? evidenceOf(r) : null
  return (
    <section className={s.card}>
      <div className={s.row}>
        <h3 className={s.cardTitle} style={{ margin: 0 }}>공통 평가 요소 · 관찰 근거 (자동 채점 없음)</h3>
        <span className={s.spacer} />
        <select className={s.input} style={{ width: 'auto' }} value={g} onChange={(e) => setG(Number(e.target.value))} aria-label="모둠 선택">
          {GROUP_NOS.map((n) => <option key={n} value={n}>{n}모둠</option>)}
        </select>
      </div>
      {!r && <p className={s.muted}>이 모둠 기록이 없어요.</p>}
      <table className={s.table}>
        <thead><tr><th scope="col">평가 요소</th><th scope="col">관찰 근거(학생 기록)</th><th scope="col">교사 판단{p.assess ? ' · 저장됨' : ' (이 화면에만)'}</th></tr></thead>
        <tbody>
          {RUBRIC.map((row) => (
            <tr key={row.id}>
              <th scope="row">{row.area}</th>
              <td><ul style={{ margin: 0, paddingLeft: 16 }}>{(ev?.[row.id] ?? []).map((t) => <li key={t}>{t}</li>)}</ul></td>
              <td>
                <div className={s.stack} style={{ gap: 4 }}>
                  {row.levels.map((l, i) => {
                    const lv = ASSESS_LEVELS[i]
                    return (
                      <button key={l} type="button" className={`${s.chip} ${levels[row.id] === lv ? s.chipOn : ''}`} aria-pressed={levels[row.id] === lv} onClick={() => pick(row.id, lv)} style={{ textAlign: 'left' }}>
                        {lv} · {l}
                      </button>
                    )
                  })}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <label className={s.label} style={{ marginTop: 8 }}>
        교사 메모(피드백할 점)
        <textarea key={g} className={s.textarea} rows={2} defaultValue={saved?.note ?? ''}
          onBlur={(e) => { if (e.target.value !== (saved?.note ?? '')) write({ levels, note: e.target.value, at: Date.now() }) }} />
      </label>
    </section>
  )
}
