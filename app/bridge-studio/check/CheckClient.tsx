'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AidProps, Decision, Design, Interview, Record6, Run, ToolProps, Vehicle } from '../../shared/contract'
import { run as sharedRun } from '../../shared/engine'
import { BridgeStudio } from '../BridgeStudio'
import { L4_STEPS, L5_STEPS, phaseSteps, readExtras, writeModeOf, type StudioExtras, type WriteMode } from '../flow'
import { buildBridge, verifyBridge } from '../geometry3d'
import { SOURCE_LABEL, startDrive, startInputOf, startLab, targetOf, withDefaults } from '../model'
import { localRun } from '../solver'
import { checkFixtures } from './fixtures'
import { checkKey, CHECK_PREFIX, clearCheck, dataModeOf, errorText, mergePatch, readJson, SETTINGS_KEY, writeJson, type CheckMode, type KV } from './store'
import c from './check.module.css'

/**
 * 개발 전용 독립 검증 화면. 부모 앱 없이 BridgeStudio를 ToolProps·콜백으로만 연결한다.
 * 가짜 호스트의 저장은 검사 이름공간만 쓰고, 화면은 patch·onExtras로만 기록을 바꾼다(호스트 저장이 단일 원본).
 */
type Role = ToolProps['role']
type EngineId = 'shared' | 'local' | 'error'
type Settings = { group: number; lesson: 4 | 5; role: Role; mode: CheckMode; engine: EngineId; saveFail: boolean; viewerFail: boolean }
type Data = { records: Record<string, unknown>; extras: Record<string, unknown> }
type Stats = { patches: number; keys: string[]; blocked: number; extras: number; finish: number; home: number }

const GROUPS = [1, 2, 3, 4, 5, 6, 7, 8]
const GROUP_NOTE: Record<number, string> = {
  1: '선택안에서 시작', 2: '실험·주행 완료', 3: '재실험 기록', 4: '불안정 설계', 5: '빈 설계', 6: '재료 초과', 7: '옛 기록', 8: '손상 기록',
}
const MODES: { id: CheckMode; label: string }[] = [
  { id: 'class', label: '수업' }, { id: 'free', label: '자유 탐구' }, { id: 'guided', label: '안내 체험' }, { id: 'preview', label: '교사 미리보기' },
]
const ENGINES: { id: EngineId; label: string }[] = [
  { id: 'shared', label: '공용 엔진' }, { id: 'local', label: '독립 해석기' }, { id: 'error', label: '계산 오류 흉내' },
]
const DATA_MODES: CheckMode[] = ['class', 'free', 'guided']
const WRITE_LABEL: Record<WriteMode, string> = { host: '호스트 저장', sandbox: '임시 시연 · 저장 안 함', readonly: '교사 보기 · 쓰기 없음' }
const DEFAULTS: Settings = { group: 1, lesson: 4, role: 'student', mode: 'class', engine: 'shared', saveFail: false, viewerFail: false }
const ZERO: Stats = { patches: 0, keys: [], blocked: 0, extras: 0, finish: 0, home: 0 }

const pickOf = <T extends string | number>(list: readonly T[], v: unknown, fallback: T): T => list.find((x) => x === v) ?? fallback
const MODE_IDS = MODES.map((m) => m.id)
const ENGINE_IDS = ENGINES.map((e) => e.id)
const ROLES: Role[] = ['student', 'teacher']
const LESSONS: (4 | 5)[] = [4, 5]

const isObj = (v: unknown): v is object => typeof v === 'object' && v !== null
function readSettings(v: unknown): Settings {
  if (!isObj(v)) return DEFAULTS
  const get = (k: string): unknown => Reflect.get(v, k)
  return {
    group: pickOf(GROUPS, get('group'), DEFAULTS.group),
    lesson: pickOf(LESSONS, get('lesson'), DEFAULTS.lesson),
    role: pickOf(ROLES, get('role'), DEFAULTS.role),
    mode: pickOf(MODE_IDS, get('mode'), DEFAULTS.mode),
    engine: pickOf(ENGINE_IDS, get('engine'), DEFAULTS.engine),
    saveFail: get('saveFail') === true,
    viewerFail: get('viewerFail') === true,
  }
}
function readPhases(v: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  const p: unknown = isObj(v) ? Reflect.get(v, 'phases') : undefined
  if (!isObj(p)) return out
  for (const [k, raw] of Object.entries(p)) {
    const value: unknown = raw
    if (typeof value === 'string') out[k] = value
  }
  return out
}

const slot = (mode: CheckMode, group: number) => `${dataModeOf(mode)}:${group}`

function browserKV(): { kv: KV | null; error: string | null } {
  try {
    return { kv: window.localStorage, error: null }
  } catch (e) {
    return { kv: null, error: `브라우저 저장소를 쓸 수 없어 이 화면 안에서만 기억해요: ${errorText(e)}` }
  }
}

/** 저장된 검사 기록을 읽고, 없는 칸은 가상 모둠 예시로 채운다. 깨진 값은 고치지 않고 그대로 넘긴다(화면의 손상 처리 검사). */
function loadAll(kv: KV | null, fixtures: Record<number, unknown>): { data: Data; errors: string[] } {
  const records: Record<string, unknown> = {}
  const extras: Record<string, unknown> = {}
  const errors: string[] = []
  for (const m of DATA_MODES) {
    for (const g of GROUPS) {
      const k = slot(m, g)
      const r = kv ? readJson(kv, checkKey('record', m, g)) : { value: undefined, error: null }
      if (r.error) errors.push(`${k} 기록 · ${r.error}`)
      records[k] = r.value === undefined ? structuredClone(fixtures[g]) : r.value
      const x = kv ? readJson(kv, checkKey('extras', m, g)) : { value: undefined, error: null }
      if (x.error) errors.push(`${k} 보조 저장 · ${x.error}`)
      if (x.value !== undefined) extras[k] = x.value
    }
  }
  return { data: { records, extras }, errors }
}

export function CheckClient() {
  const [ready, setReady] = useState(false)
  const [kv, setKv] = useState<KV | null>(null)
  const [settings, setSettings] = useState<Settings>(DEFAULTS)
  const [phases, setPhases] = useState<Record<string, string>>({})
  const [reveal, setReveal] = useState(false)
  const [data, setData] = useState<Data>({ records: {}, extras: {} })
  const dataRef = useRef(data)
  const fixturesRef = useRef<Record<number, unknown>>({})
  const [resetN, setResetN] = useState(0)
  const [stats, setStats] = useState<Stats>(ZERO)
  const [status, setStatus] = useState('')
  const [inspect, setInspect] = useState(false)

  const commit = useCallback((next: Data) => {
    dataRef.current = next
    setData(next)
  }, [])

  useEffect(() => {
    const { kv: store, error } = browserKV()
    const fixtures = checkFixtures(sharedRun)
    fixturesRef.current = fixtures
    const loaded = loadAll(store, fixtures)
    const saved = store ? readJson(store, SETTINGS_KEY) : { value: undefined, error: null }
    setKv(store)
    commit(loaded.data)
    setSettings(readSettings(saved.value))
    setPhases(readPhases(saved.value))
    setStatus([error, saved.error, ...loaded.errors].filter((t) => !!t).join(' / '))
    setReady(true)
  }, [commit])

  const persist = useCallback((key: string, value: unknown) => {
    if (!kv) return
    try {
      writeJson(kv, key, value)
    } catch (e) {
      setStatus(`검사 저장소에 쓰지 못했어요: ${errorText(e)}`)
    }
  }, [kv])

  useEffect(() => {
    if (ready) persist(SETTINGS_KEY, { ...settings, phases })
  }, [ready, settings, phases, persist])

  const { group, lesson, role, mode, engine, saveFail, viewerFail } = settings
  const update = (p: Partial<Settings>) => setSettings((s) => ({ ...s, ...p }))
  const wm = writeModeOf(role, mode)
  const k = slot(mode, group)
  const recordKey = checkKey('record', mode, group)
  const extrasKey = checkKey('extras', mode, group)
  const raw = data.records[k]
  const extras = data.extras[k]
  const record = useMemo(() => withDefaults(raw).record, [raw])
  const groups = useMemo(() => {
    const out: Partial<Record<number, Record6>> = {}
    for (const g of GROUPS) out[g] = withDefaults(data.records[slot(mode, g)]).record
    return out
  }, [data.records, mode])

  const writeRecord = useCallback((p: Partial<Record6>) => {
    const cur = dataRef.current
    const next = mergePatch(cur.records[k], p)
    commit({ ...cur, records: { ...cur.records, [k]: next } })
    persist(recordKey, next)
  }, [commit, persist, k, recordKey])

  const patch = useCallback((p: Partial<Record6>) => {
    if (wm !== 'host') { setStats((st) => ({ ...st, blocked: st.blocked + 1 })); return }
    if (saveFail) throw new Error('저장소가 응답하지 않아요(검사: 저장 실패 흉내)')
    writeRecord(p)
    setStats((st) => ({ ...st, patches: st.patches + 1, keys: Object.keys(p) }))
  }, [wm, saveFail, writeRecord])

  const onExtras = useCallback((e: StudioExtras) => {
    if (wm !== 'host') { setStats((st) => ({ ...st, blocked: st.blocked + 1 })); return }
    const cur = dataRef.current
    commit({ ...cur, extras: { ...cur.extras, [k]: e } })
    persist(extrasKey, e)
    setStats((st) => ({ ...st, extras: st.extras + 1 }))
  }, [wm, commit, persist, k, extrasKey])

  const finish = useCallback(() => {
    setStats((st) => ({ ...st, finish: st.finish + 1 }))
    if (wm !== 'host') { setStatus('finish() 호출 · 임시 시연이라 제출 기록은 바꾸지 않아요'); return }
    const done = withDefaults(dataRef.current.records[k]).record.completed
    if (!done.includes(lesson)) writeRecord({ completed: [...done, lesson] })
    setStatus(`finish() 호출 · ${group}모둠 ${lesson}차시를 제출 완료로 표시했어요`)
  }, [wm, k, lesson, group, writeRecord])

  const home = useCallback(() => {
    setStats((st) => ({ ...st, home: st.home + 1 }))
    setStatus('home() 호출 · 실제 앱에서는 마을 화면으로 돌아가요')
  }, [])

  const onDecision = useCallback((d: Decision) => {
    if (wm !== 'host') { setStatus('임시 시연이라 질문 판단을 저장하지 않았어요'); return }
    writeRecord({ decisions: [...withDefaults(dataRef.current.records[k]).record.decisions, d] })
    setStatus(`AI 구조대 판단(${d.choice})을 ${group}모둠 기록에 남겼어요`)
  }, [wm, k, group, writeRecord])

  const onInterview = useCallback((v: Interview) => {
    if (wm !== 'host') return
    writeRecord({ interviews: [...withDefaults(dataRef.current.records[k]).record.interviews, v] })
  }, [wm, k, writeRecord])

  const aid = useCallback((p: Pick<AidProps, 'kind' | 'resident' | 'student'>) => (
    <FakeAid {...p} lesson={lesson} group={group} record={record} onDecision={onDecision} onInterview={onInterview} write={wm} />
  ), [lesson, group, record, onDecision, onInterview, wm])

  const runFn = useCallback((d: Design, v: Vehicle): Run => {
    if (engine === 'error') throw new Error('계산 서버가 응답하지 않아요(검사: 계산 오류 흉내)')
    return engine === 'local' ? localRun(d, v) : sharedRun(d, v)
  }, [engine])
  const links = useCallback((): string[] => [], [])

  const shared = mode === 'class' || mode === 'preview'
  const phaseKey = shared ? `class:${lesson}` : `${mode}:${lesson}:${group}`
  const phase = phases[phaseKey] ?? ''
  /** 수업 중 학생과 교사 미리보기의 단계 이동은 수업 신호를 바꾸지 않는다(호스트 규칙). */
  const setPhase = useCallback((p: string) => {
    if (mode === 'preview' || (mode === 'class' && role === 'student')) return
    setPhases((cur) => ({ ...cur, [phaseKey]: p }))
  }, [mode, role, phaseKey])
  const signals = useMemo(() => phaseSteps(lesson === 4 ? L4_STEPS : L5_STEPS), [lesson])

  const reset = () => {
    if (!window.confirm('검사용 저장을 모두 지우고 8모둠 예시로 되돌릴까요?')) return
    const removed = kv ? clearCheck(kv) : 0
    commit(loadAll(kv, fixturesRef.current).data)
    setPhases({})
    setReveal(false)
    setStats(ZERO)
    setResetN((n) => n + 1)
    setStatus(`검사 키 ${removed}개를 지우고 예시로 되돌렸어요(${CHECK_PREFIX}… 밖은 건드리지 않아요)`)
  }

  if (!ready) return <div className={c.page}><p className={c.loading}>검사 화면을 준비하고 있어요…</p></div>

  return (
    <div className={c.page} data-check-ready="1" data-write={wm} data-patches={stats.patches} data-blocked={stats.blocked}>
      <header className={c.bar}>
        <h1 className={c.title}>교량 실습실 독립 검증 <span className={c.badge}>개발용</span></h1>
        <label className={c.field}>모둠
          <select value={group} onChange={(e) => update({ group: pickOf(GROUPS, Number(e.target.value), 1) })}>
            {GROUPS.map((g) => <option key={g} value={g}>{g}모둠 · {GROUP_NOTE[g]}</option>)}
          </select>
        </label>
        <label className={c.field}>차시
          <select value={lesson} onChange={(e) => update({ lesson: pickOf(LESSONS, Number(e.target.value), 4) })}>
            <option value={4}>4차시 BRIDGE LAB</option>
            <option value={5}>5차시 DRAW &amp; DRIVE</option>
          </select>
        </label>
        <label className={c.field}>역할
          <select value={role} onChange={(e) => update({ role: pickOf(ROLES, e.target.value, 'student') })}>
            <option value="student">학생</option>
            <option value="teacher">교사</option>
          </select>
        </label>
        <label className={c.field}>모드
          <select value={mode} onChange={(e) => update({ mode: pickOf(MODE_IDS, e.target.value, 'class') })}>
            {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        {shared ? (
          <label className={c.field}>수업 신호
            <select value={phases[`class:${lesson}`] ?? ''} onChange={(e) => { const v = e.target.value; setPhases((cur) => ({ ...cur, [`class:${lesson}`]: v })) }}>
              <option value="">신호 없음</option>
              {signals.map((d) => <option key={d.id} value={d.id}>{d.label} · {d.min}분</option>)}
            </select>
          </label>
        ) : null}
        <label className={c.field}>계산
          <select value={engine} onChange={(e) => update({ engine: pickOf(ENGINE_IDS, e.target.value, 'shared') })}>
            {ENGINES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <label className={c.toggle}><input type="checkbox" checked={saveFail} onChange={(e) => update({ saveFail: e.target.checked })} />저장 실패</label>
        <label className={c.toggle}><input type="checkbox" checked={viewerFail} onChange={(e) => update({ viewerFail: e.target.checked })} />입체 실패</label>
        <button type="button" className={c.btn} aria-pressed={inspect} onClick={() => setInspect((v) => !v)}>검사 정보</button>
        <button type="button" className={c.btn} onClick={reset}>초기화</button>
        <p className={c.status} role="status">
          {group}모둠 · {WRITE_LABEL[wm]}{wm === 'host' ? ` · ${recordKey}` : ''}{status ? ` · ${status}` : ''}
        </p>
      </header>
      <div className={c.body}>
        <main className={c.frame}>
          <BridgeStudio key={resetN} lesson={lesson} role={role} mode={mode} group={group} record={record} groups={groups}
            patch={patch} finish={finish} home={home} aid={aid} run={runFn} links={links} phase={phase} setPhase={setPhase}
            raw={raw} extras={extras} onExtras={onExtras} revealNumbers={reveal} onRevealNumbers={setReveal} viewerFail={viewerFail} />
        </main>
        {inspect ? <Inspector lesson={lesson} raw={raw} record={record} extras={extras} write={wm} stats={stats} storageKey={recordKey} /> : null}
      </div>
    </div>
  )
}
export default CheckClient

/** AI 구조대 자리(동녘 담당)의 가짜 구현. 실제 AidProps 모양 그대로 받아, 학생 글과 근거 실험 ID가 실시간으로 넘어오는지 보여 준다. */
function FakeAid(props: AidProps & { write: WriteMode }) {
  const { kind, lesson, group, record, student, write, onDecision } = props
  const ev = lesson === 4 ? record.labRun : (record.last ?? record.first)
  const mine = record.decisions.filter((d) => d.lesson === lesson).length
  const hold = () => onDecision({
    lesson, student, question: '가장 많이 처진 곳과 그 까닭이 실험 결과와 맞나요?', evidence: ev?.id ?? '',
    choice: 'hold', reason: '검사용 가짜 응답이에요', change: '', source: 'card',
  })
  return (
    <section className={c.aid} data-aid={kind} data-evidence={ev?.id ?? ''} aria-label="AI 구조대 자리(검사용 가짜)">
      <h4>AI 구조대 자리 · 검사용 가짜 ({kind})</h4>
      <p className={c.quote} data-student="1">{student}</p>
      <p className={c.small}>근거 실험 {ev ? ev.id : '없음'} · {group}모둠 {lesson}차시 판단 {mine}개{write === 'host' ? '' : ' · 임시 시연이라 저장 안 함'}</p>
      <button type="button" className={c.btn} onClick={hold}>보류로 기록</button>
    </section>
  )
}

type EngineLine = { name: string; run: Run | null; error: string | null }
function tryRun(name: string, fn: (d: Design, v: Vehicle) => Run, d: Design, v: Vehicle): EngineLine {
  try {
    return { name, run: fn(d, v), error: null }
  } catch (e) {
    return { name, run: null, error: errorText(e) }
  }
}
const close = (a: number | null, b: number | null) => a === b || (a !== null && b !== null && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a)))
const agree = (a: Run | null, b: Run | null) => !!a && !!b && a.outcome === b.outcome && close(a.peak, b.peak) && close(a.location, b.location) && close(a.material, b.material)
const num = (v: number | null, unit = '') => (v === null ? '—' : `${Math.round(v * 100) / 100}${unit}`)

/** 호스트 기록 기준 검사: 저장된 도면이 입체에 그대로 반영되는지, 공용 엔진과 독립 해석기가 같은 결과를 내는지. */
function Inspector(props: { lesson: 4 | 5; raw: unknown; record: Record6; extras: unknown; write: WriteMode; stats: Stats; storageKey: string }) {
  const { lesson, raw, record, write, stats, storageKey } = props
  const saved = lesson === 4 ? record.lab : record.draft
  const start = useMemo(() => (lesson === 4 ? startLab(startInputOf(raw)) : startDrive(startInputOf(raw))), [lesson, raw])
  const design = saved ?? start.design
  const vehicle: Vehicle = lesson === 4 ? 'bus' : (targetOf(record) ?? 'bus')
  const check = useMemo(() => verifyBridge(design, buildBridge(design, undefined, 0)), [design])
  const lines = useMemo(() => [tryRun('공용 엔진', sharedRun, design, vehicle), tryRun('독립 해석기', localRun, design, vehicle)], [design, vehicle])
  const same = agree(lines[0].run, lines[1].run)
  const ex = readExtras(props.extras)
  return (
    <aside className={c.drawer} aria-label="검사 정보">
      <p className={c.small}>부모 앱 없이 BridgeStudio를 props·콜백으로만 연결한 독립 검증이에요. 저장은 {CHECK_PREFIX} 이름공간만 써요.</p>
      <dl className={c.kv}>
        <dt>쓰기</dt><dd>{WRITE_LABEL[write]}</dd>
        <dt>저장 키</dt><dd>{write === 'host' ? storageKey : '없음'}</dd>
        <dt>patch</dt><dd data-check="patches">{stats.patches}회{stats.keys.length ? ` · 최근 ${stats.keys.join(', ')}` : ''}</dd>
        <dt>막힌 쓰기</dt><dd data-check="blocked" className={stats.blocked ? c.bad : c.ok}>{stats.blocked}회</dd>
        <dt>onExtras</dt><dd>{stats.extras}회 · 시도 {ex.lab4Runs?.length ?? 0} · 보관 {ex.backups?.length ?? 0}</dd>
        <dt>finish·home</dt><dd>{stats.finish}회 · {stats.home}회</dd>
      </dl>
      <h3 className={c.h3}>입체 반영 ({saved ? (lesson === 4 ? '저장된 lab' : '저장된 draft') : `시작 도면 · ${SOURCE_LABEL[start.source]}`})</h3>
      <p data-check="bridge" className={check.ok ? c.ok : c.bad}>
        {check.ok ? '✓' : '✗'} 옆면 부재 {check.members}/{check.expected} · 가로 연결 {design.ties.length}
      </p>
      {check.problems.length ? <ul>{check.problems.slice(0, 6).map((t) => <li key={t}>{t}</li>)}</ul> : null}
      <h3 className={c.h3}>엔진 비교 · {vehicle}</h3>
      <table className={c.table}>
        <thead><tr><th>계산</th><th>결과</th><th>최대 처짐</th><th>위치</th><th>재료</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.name}>
              <th>{l.name}</th>
              {l.run ? <><td>{l.run.outcome}</td><td>{num(l.run.peak)}</td><td>{num(l.run.location, 'm')}</td><td>{num(l.run.material, 'm')}</td></> : <td colSpan={4}>{l.error}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p data-check="engines" className={same ? c.ok : c.bad}>{same ? '✓ 두 계산이 같아요' : '✗ 두 계산이 달라요'}</p>
      <details>
        <summary>호스트 기록(JSON)</summary>
        <pre>{JSON.stringify(raw, null, 2)}</pre>
      </details>
      <details>
        <summary>보조 저장(JSON)</summary>
        <pre>{JSON.stringify(props.extras ?? null, null, 2)}</pre>
      </details>
    </aside>
  )
}
