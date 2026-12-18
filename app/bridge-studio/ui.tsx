'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Design, Record6, Run, ToolProps, Vehicle } from '../shared/contract'
import { DECK_XS, DISPLACEMENT_UNIT } from '../shared/config'
import { createGateway, DISPLAY, readExtras, stepForPhase, type Gateway, type StepDef, type StudioExtras, type WriteMode } from './flow'
import { fmtM, fmtPeak } from './format'
import { cloneDesign, STATE_INFO, stateOf, type Material } from './model'
import { createRunner, type RunFn, type Runner, type RunnerState } from './runner'
import s from './studio.module.css'

export { fmtM, fmtPeak, signed } from './format'

// ───────── 저장 관문 ─────────
/** 호스트 기록을 단일 원본으로 쓰되, 보낸 패치를 곧바로 화면에 반영하고 실패한 패치는 모아 두었다가 다시 보낸다. */
export function useGateway(mode: WriteMode, record: Record6, patch: ToolProps['patch']): { record: Record6; gw: Gateway } {
  const patchRef = useRef(patch)
  useEffect(() => { patchRef.current = patch }, [patch])
  const [gw] = useState(() => createGateway(mode, record, (p) => patchRef.current(p)))
  useEffect(() => { gw.sync(record) }, [gw, record])
  const current = useSyncExternalStore(gw.subscribe, gw.get, gw.get)
  return { record: current, gw }
}

// ───────── 호스트 보조 저장·제어 값 ─────────
/**
 * 호스트가 extras/onExtras를 넘기면 그 값을 원본으로 쓰고, 아니면 화면이 살아 있는 동안만 둔다.
 * get()은 방금 보낸 변경까지 반영해 연달아 일어나는 기록이 서로를 덮지 않는다.
 */
export function useExtras(raw: unknown, onExtras?: (e: StudioExtras) => void) {
  const hosted = useMemo(() => readExtras(raw), [raw])
  const [local, setLocal] = useState<StudioExtras>(hosted)
  const mirror = useRef<StudioExtras>(hosted)
  const hostRef = useRef(onExtras)
  useEffect(() => { hostRef.current = onExtras }, [onExtras])
  useEffect(() => { if (hostRef.current) mirror.current = hosted }, [hosted])
  const get = useCallback(() => mirror.current, [])
  const update = useCallback((fn: (e: StudioExtras) => StudioExtras) => {
    const next = fn(mirror.current)
    mirror.current = next
    const host = hostRef.current
    if (host) host(next)
    else setLocal(next)
  }, [])
  return { extras: onExtras ? hosted : local, get, update }
}

/** 호스트가 값을 주면 그 값을, 아니면 화면 안 상태를 쓴다. */
export function useControlled<T>(value: T | undefined, onChange: ((v: T) => void) | undefined, initial: T): [T, (v: T) => void] {
  const [local, setLocal] = useState<T>(initial)
  const set = useCallback((v: T) => {
    onChange?.(v)
    if (value === undefined) setLocal(v)
  }, [onChange, value])
  return [value === undefined ? local : value, set]
}

// ───────── 계산 요청 ─────────
export type RunDone = { run: Run; design: Design; vehicle: Vehicle; cached: boolean }
/**
 * 계산은 다음 틱에 돌려 편집 화면이 멈추지 않게 한다. 편집하면 invalidate로 늦게 온 응답을 버린다.
 * 러너는 효과 안에서 만들고 해제해 Strict Mode의 두 번 실행에도 안전하다.
 */
export function useRunner(fn: RunFn, onDone: (d: RunDone) => void) {
  const fnRef = useRef(fn)
  const doneRef = useRef(onDone)
  useEffect(() => { fnRef.current = fn; doneRef.current = onDone }, [fn, onDone])
  const [state, setState] = useState<RunnerState>({ status: 'idle' })
  const runnerRef = useRef<Runner | null>(null)
  const askRef = useRef<{ design: Design; vehicle: Vehicle } | null>(null)
  useEffect(() => {
    const runner = createRunner((d, v) => fnRef.current(d, v), (st) => {
      setState(st)
      const ask = askRef.current
      if (st.status === 'done' && ask) {
        askRef.current = null
        doneRef.current({ run: st.run, design: ask.design, vehicle: ask.vehicle, cached: st.cached })
      }
      if (st.status === 'error') askRef.current = null
    })
    runnerRef.current = runner
    return () => {
      runner.dispose()
      if (runnerRef.current === runner) runnerRef.current = null
    }
  }, [])
  const request = useCallback((design: Design, vehicle: Vehicle) => {
    const runner = runnerRef.current
    if (!runner) return
    askRef.current = { design: cloneDesign(design), vehicle }
    runner.request(design, vehicle)
  }, [])
  const invalidate = useCallback(() => {
    askRef.current = null
    runnerRef.current?.invalidate()
  }, [])
  return { state, request, invalidate }
}

// ───────── 단계와 교사 신호 ─────────
/**
 * 교사 신호(phase)가 바뀌면 그 단계로 간다. 학생이 직접 고른 단계 때문에 생긴 신호 변화는 되돌리지 않는다.
 * resume은 재진입 때 기록으로 짐작한 단계다. 신호가 없거나 신호와 같은 묶음일 때만 그 단계에서 다시 시작한다.
 */
export function useStep<S extends string>(steps: StepDef<S>[], phase: string, setPhase: (p: string) => void, resume: S): [S, (s: S) => void] {
  const [step, setStep] = useState<S>(() => {
    const byPhase = stepForPhase(steps, phase)
    if (!byPhase) return resume
    return steps.find((d) => d.id === resume)?.phase === phase ? resume : byPhase
  })
  const seen = useRef(phase)
  const own = useRef<string | null>(null)
  useEffect(() => {
    if (phase === seen.current) return
    seen.current = phase
    if (phase === own.current) return
    own.current = null
    const next = stepForPhase(steps, phase)
    if (next) setStep(next)
  }, [phase, steps])
  const go = useCallback((next: S) => {
    setStep(next)
    const def = steps.find((d) => d.id === next)
    if (!def) return
    if (def.phase === seen.current) { own.current = null; return }
    own.current = def.phase
    setPhase(def.phase)
  }, [steps, setPhase])
  return [step, go]
}

// ───────── 되돌리기 ─────────
type Hist = { cur: Design; past: Design[]; future: Design[] }
const UNDO_MAX = 100
/** 설계 편집 기록. 화면이 2D·입체를 오가도 유지되도록 상위 화면이 가진다. onChange는 실제로 바뀐 설계만 받는다. */
export function useDesignHistory(initial: Design, onChange: (d: Design) => void) {
  const [hist, setHist] = useState<Hist>(() => ({ cur: initial, past: [], future: [] }))
  const ref = useRef(hist)
  const changeRef = useRef(onChange)
  useEffect(() => { changeRef.current = onChange }, [onChange])
  const apply = useCallback((next: Hist) => {
    ref.current = next
    setHist(next)
    changeRef.current(next.cur)
  }, [])
  const commit = useCallback((d: Design) => {
    const h = ref.current
    apply({ cur: d, past: [...h.past, h.cur].slice(-UNDO_MAX), future: [] })
  }, [apply])
  /** 색처럼 구조와 무관한 변경: 되돌리기 목록에 넣지 않는다. */
  const replace = useCallback((d: Design) => {
    const h = ref.current
    apply({ ...h, cur: d })
  }, [apply])
  const undo = useCallback(() => {
    const h = ref.current
    if (!h.past.length) return false
    apply({ cur: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.cur, ...h.future] })
    return true
  }, [apply])
  const redo = useCallback(() => {
    const h = ref.current
    if (!h.future.length) return false
    apply({ cur: h.future[0], past: [...h.past, h.cur], future: h.future.slice(1) })
    return true
  }, [apply])
  return { design: hist.cur, canUndo: hist.past.length > 0, canRedo: hist.future.length > 0, commit, replace, undo, redo }
}
export type DesignHistory = ReturnType<typeof useDesignHistory>

// ───────── 동작 줄이기 ─────────
/** 호스트 설정(html[data-reduce])이 우선이고, 없으면 기기 설정을 따른다. */
export function useReducedMotion(): boolean {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const root = document.documentElement
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const read = () => {
      const v = root.dataset.reduce
      setOn(v === '1' ? true : v === '0' ? false : mq.matches)
    }
    read()
    const mo = new MutationObserver(read)
    mo.observe(root, { attributes: true, attributeFilter: ['data-reduce'] })
    mq.addEventListener('change', read)
    return () => { mo.disconnect(); mq.removeEventListener('change', read) }
  }, [])
  return on
}

// ───────── 작은 화면 조각 ─────────
export function StepTabs<S extends string>({ steps, current, done, onPick, extra }: {
  steps: StepDef<S>[]; current: S; done: (s: S) => boolean; onPick: (s: S) => void; extra?: ReactNode
}) {
  const idx = steps.findIndex((d) => d.id === current)
  const def = steps[idx] ?? steps[0]
  return (
    <div className={s.head}>
      <ol className={s.steps} aria-label="활동 단계">
        {steps.map((d, i) => (
          <li key={d.id}>
            <button type="button" className={s.step} aria-current={d.id === current ? 'step' : undefined}
              data-done={done(d.id) ? '1' : '0'} onClick={() => onPick(d.id)}
              aria-label={`${i + 1}단계 ${d.label} ${d.min}분${done(d.id) ? ' 완료' : ''}`}>
              <span>{done(d.id) && d.id !== current ? '✓ ' : ''}{d.label}</span>
              <small>{d.min}분</small>
            </button>
          </li>
        ))}
      </ol>
      <p className={s.task} aria-live="polite">
        <span aria-hidden="true">{idx + 1}</span>
        <span>{def.task}</span>
        {extra ? <em>{extra}</em> : null}
      </p>
    </div>
  )
}

export function Notice({ tone = 'info', mark, children }: { tone?: 'info' | 'good' | 'bad' | 'warn'; mark?: string; children: ReactNode }) {
  const sign = mark ?? (tone === 'bad' ? '△' : tone === 'good' ? '✓' : tone === 'warn' ? '!' : 'i')
  return (
    <div className={s.notice} data-tone={tone} role={tone === 'bad' || tone === 'warn' ? 'alert' : 'status'}>
      <b aria-hidden="true">{sign}</b>
      <div className={s.grow}>{children}</div>
    </div>
  )
}

export function StateBadge({ run, stale }: { run?: Run | null; stale?: boolean }) {
  if (stale) return <span className={s.badge} data-tone="muted">↻ 설계가 바뀌었어요 · 다시 실험</span>
  const info = STATE_INFO[stateOf(run)]
  return <span className={s.badge} data-tone={info.tone}><span aria-hidden="true">{info.mark}</span>{info.label}</span>
}

export function MaterialMeter({ info, onPick }: { info: Material; onPick?: (key: string) => void }) {
  const pct = Math.min(100, (info.total / info.limit) * 100)
  const over = info.over > 0
  return (
    <div className={s.meter}>
      <div className={s.meterNums}>
        <span>재료 <b>{fmtM(info.total)}</b> / 한도 {fmtM(info.limit)}</span>
        <span>{over ? <b style={{ color: '#a8402f' }}>▲ {fmtM(info.over)} 초과</b> : <>남은 목재 <b>{fmtM(info.remaining)}</b></>}</span>
      </div>
      <div className={s.meterTrack} role="meter" aria-valuemin={0} aria-valuemax={info.limit} aria-valuenow={Math.round(info.total * 10) / 10}
        aria-label={`재료 ${fmtM(info.total)} 사용, 한도 ${fmtM(info.limit)}`}>
        <div className={s.meterFill} data-over={over ? '1' : '0'} style={{ width: `${pct}%` }} />
      </div>
      <p className={s.hint} style={{ margin: 0 }}>
        옆면 {fmtM(info.side)}×2 + 고정 가로보 {fmtM(info.fixed)} + 가로 연결 {info.ties}개({fmtM(info.tieM)})
      </p>
      {over ? (
        <Notice tone="bad" mark="▲">
          한쪽 옆면에서 <b>{fmtM(info.cutSide)}</b> 줄이면 한도 안이에요(옆면 1m = 전체 2m).
          {info.overflow.length ? (
            <div className={s.chips} style={{ marginTop: 6 }} aria-label="한도를 넘긴 부재">
              {info.overflow.map((k) => (
                <button key={k} type="button" className={s.chip} data-tone="bad" onClick={() => onPick?.(k)}>
                  {k.startsWith('tie:') ? `가로 연결 ${k.slice(4)}` : k}
                </button>
              ))}
            </div>
          ) : null}
        </Notice>
      ) : null}
    </div>
  )
}

export function TextField({ label, value, onChange, placeholder, rows = 3, max = 400, single, id, hint }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; rows?: number; max?: number; single?: boolean; id: string; hint?: string
}) {
  return (
    <label className={s.field} htmlFor={id}>
      <span>{label}</span>
      {hint ? <small className={s.hint}>{hint}</small> : null}
      {single ? (
        <input id={id} type="text" value={value} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <textarea id={id} value={value} rows={rows} maxLength={max} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      )}
      <small className={s.count} aria-hidden="true">{value.length}/{max}</small>
    </label>
  )
}

// ───────── 처짐 그래프(고정 배율) ─────────
export type Series = { key: string; label: string; profile: number[]; tone: 'after' | 'before' }
const CH = { w: 320, h: 150, x0: 26, x1: 306, y0: 24, y1: 126 }
const cx = (x: number) => CH.x0 + (x / DECK_XS[DECK_XS.length - 1]) * (CH.x1 - CH.x0)
const cy = (v: number) => CH.y0 + (Math.min(Math.max(v, 0), DISPLAY.chartMax) / DISPLAY.chartMax) * (CH.y1 - CH.y0)

/**
 * 모든 모둠·전후 비교가 같은 0~60 배율을 쓰는 처짐 그래프. 아래로 내려갈수록 많이 처진다.
 * 범위를 넘는 값은 바닥에 붙이고 ▼로 알린다. 숫자는 showNumbers일 때만.
 */
export function ProfileChart({ series, showNumbers, peaks = [], pick, onPick, label }: {
  series: Series[]; showNumbers?: boolean; peaks?: number[]; pick?: number | null; onPick?: (x: number) => void; label?: string
}) {
  const valid = series.filter((x) => x.profile.length === DECK_XS.length)
  const clipped = valid.some((x) => x.profile.some((v) => v > DISPLAY.chartMax))
  const main = valid.find((x) => x.tone === 'after') ?? valid[0]
  const peakText = main && showNumbers ? `가장 많이 처진 곳 x=${peaks.join(',') || '-'}m, 최대 ${fmtPeak(Math.max(...main.profile))}` : ''
  const aria = label ?? (valid.length ? `처짐 그래프(같은 배율 0~${DISPLAY.chartMax}). ${peakText}` : '처짐 그래프: 계산 결과 없음')
  return (
    <div className={s.chartWrap}>
      <svg className={s.chart} viewBox={`0 0 ${CH.w} ${CH.h}`} role="img" aria-label={aria}>
        <rect x={CH.x0} y={CH.y0} width={CH.x1 - CH.x0} height={CH.y1 - CH.y0} fill="#f7f1e3" rx={4} />
        {[20, 40, 60].map((v) => (
          <g key={v}>
            <line x1={CH.x0} x2={CH.x1} y1={cy(v)} y2={cy(v)} stroke="#d8c9ad" strokeDasharray="3 4" />
            {showNumbers ? <text x={CH.x0 - 4} y={cy(v) + 3} fontSize={9} textAnchor="end" fill="#6b7f8c">{v}</text> : null}
          </g>
        ))}
        <line x1={CH.x0 - 6} x2={CH.x1 + 6} y1={CH.y0} y2={CH.y0} stroke="#56636e" strokeWidth={4} strokeLinecap="round" />
        <path d={`M${CH.x0} ${CH.y0 + 2} l-7 11 h14 z`} fill="#8a6a46" />
        <path d={`M${CH.x1} ${CH.y0 + 2} l-7 9 h14 z`} fill="#8a6a46" />
        <circle cx={CH.x1 - 4} cy={CH.y0 + 14} r={2.4} fill="#8a6a46" />
        <circle cx={CH.x1 + 4} cy={CH.y0 + 14} r={2.4} fill="#8a6a46" />
        {pick !== undefined && pick !== null ? <rect x={cx(pick) - 18} y={CH.y0 - 18} width={36} height={CH.y1 - CH.y0 + 22} rx={6} fill="rgba(233,168,58,.28)" stroke="#e9a83a" strokeWidth={2} /> : null}
        {valid.map((sr) => {
          const pts = DECK_XS.map((x, i) => `${cx(x)},${cy(sr.profile[i])}`)
          const after = sr.tone === 'after'
          return (
            <g key={sr.key} data-series={sr.key}>
              {after ? <path d={`M${cx(0)},${CH.y0} L${pts.join(' L')} L${cx(DECK_XS[DECK_XS.length - 1])},${CH.y0} Z`} fill="rgba(34,103,91,.12)" /> : null}
              <polyline points={pts.join(' ')} fill="none" stroke={after ? '#22675b' : '#8a9aa5'} strokeWidth={after ? 3 : 2.5} strokeDasharray={after ? undefined : '6 4'} strokeLinejoin="round" />
              {DECK_XS.map((x, i) => {
                const v = sr.profile[i]
                return (
                  <g key={x}>
                    <circle cx={cx(x)} cy={cy(v)} r={after ? 3.6 : 3} fill={after ? '#22675b' : '#fffdf6'} stroke={after ? '#fffdf6' : '#8a9aa5'} strokeWidth={1.5} />
                    {v > DISPLAY.chartMax ? <text x={cx(x)} y={CH.y1 + 13} fontSize={11} textAnchor="middle" fill="#a8402f">▼</text> : null}
                  </g>
                )
              })}
            </g>
          )
        })}
        {main && showNumbers ? peaks.map((x) => {
          const i = DECK_XS.indexOf(x)
          const v = i >= 0 ? main.profile[i] : null
          return v === null ? null : <text key={x} x={cx(x)} y={Math.min(cy(v) + 16, CH.h - 4)} fontSize={11} fontWeight={700} textAnchor="middle" fill="#203c50">{fmtPeak(v)}</text>
        }) : null}
        {!valid.length ? <text x={CH.w / 2} y={(CH.y0 + CH.y1) / 2 + 4} textAnchor="middle" fontSize={13} fill="#6b7f8c">계산 결과가 없어 그래프를 그리지 않아요</text> : null}
        {DECK_XS.map((x) => <text key={x} x={cx(x)} y={CH.h - 2} fontSize={9.5} textAnchor="middle" fill="#6b7f8c">{x}</text>)}
        {onPick && valid.length ? (
          <g role="radiogroup" aria-label="가장 많이 처진 곳 고르기">
            {DECK_XS.map((x) => (
              <rect key={x} role="radio" aria-checked={pick === x} aria-label={`x=${x}m`} tabIndex={0}
                x={cx(x) - 20} y={CH.y0 - 20} width={40} height={CH.h - CH.y0 + 20} fill="transparent" style={{ cursor: 'pointer' }}
                onClick={() => onPick(x)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(x) } }} />
            ))}
          </g>
        ) : null}
      </svg>
      <div className={s.legend}>
        {valid.map((sr) => <span key={sr.key}><i data-k={sr.tone} />{sr.label}</span>)}
        <span>가로: 위치(m) · 세로: 처짐(아래로 클수록 많이, {DISPLACEMENT_UNIT} 0~{DISPLAY.chartMax} 고정)</span>
        {clipped ? <span style={{ color: '#a8402f', fontWeight: 700 }}>▼ 범위 밖: 그래프 바닥보다 더 처졌어요</span> : null}
      </div>
    </div>
  )
}

// ───────── 차량 그림 ─────────
export function VehicleIcon({ type }: { type: Vehicle }) {
  const body = type === 'bus' ? '#e9a83a' : type === 'ambulance' ? '#fbf6ec' : '#3d6f99'
  return (
    <svg viewBox="0 0 46 24" aria-hidden="true">
      {type === 'truck' ? (
        <>
          <rect x={2} y={4} width={28} height={13} rx={2} fill={body} stroke="#203c50" />
          <path d="M30 8 h8 l5 5 v4 h-13 z" fill="#8fb4cf" stroke="#203c50" />
        </>
      ) : (
        <rect x={2} y={4} width={41} height={13} rx={4} fill={body} stroke="#203c50" />
      )}
      {type === 'ambulance' ? <path d="M20 7 h4 v3 h3 v4 h-3 v3 h-4 v-3 h-3 v-4 h3 z" fill="#ce6251" /> : null}
      {type === 'bus' ? <rect x={6} y={7} width={30} height={4} rx={1} fill="#fff8e9" /> : null}
      <circle cx={11} cy={19} r={3.5} fill="#203c50" />
      <circle cx={35} cy={19} r={3.5} fill="#203c50" />
    </svg>
  )
}

export { s as studioStyles }
