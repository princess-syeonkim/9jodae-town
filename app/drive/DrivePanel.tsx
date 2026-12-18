'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { Design, Point, Run, ToolProps, Vehicle } from '../shared/contract'
import { COMPARISON_NOTE, MATERIAL_LIMIT_M, VEHICLE_LABEL } from '../shared/config'
import { GRID_H, GRID_W } from '../shared/defaults'
import { materialOf } from '../shared/engine'
import BridgeSvg, { runSummary } from './BridgeSvg'
import { STEPS, addEdge, clone, diffDesigns, edgeKey, pickDraft, pointId, removeEdge, stepStatus, toggleTie } from './logic'
import s from './DrivePanel.module.css'

const COLORS = ['#22675b', '#ce6251', '#e9a83a', '#68b7cd', '#203c50']
const VEHICLES: Vehicle[] = ['bus', 'ambulance', 'truck']

function Editor({ design, mode, onAdd, onRemove, onTie }: {
  design: Design; mode: 'add' | 'delete' | 'tie'
  onAdd: (p: Point, q: Point) => void; onRemove: (key: string) => void; onTie: (id: string) => void
}) {
  const [sel, setSel] = useState<Point | null>(null)
  useEffect(() => setSel(null), [mode])
  const pos = new Map(design.nodes.map(n => [n.id, n]))
  const pts: Point[] = []
  for (let y = 0; y <= GRID_H; y++) for (let x = 0; x <= GRID_W; x++) pts.push({ id: pointId(x, y), x, y })
  const click = (p: Point) => {
    if (mode === 'tie') return onTie(p.id)
    if (mode !== 'add') return
    if (!sel) return setSel(p)
    if (sel.id !== p.id) onAdd(sel, p)
    setSel(null)
  }
  return (
    <svg className={s.editor} viewBox={`-0.8 -${GRID_H + 0.8} ${GRID_W + 1.6} ${GRID_H + 1.9}`} role="group" aria-label="교량 설계 격자" preserveAspectRatio="xMidYMid meet">
      {pts.map(p => <circle key={p.id} cx={p.x} cy={-p.y} r={0.07} fill="#c9b08a" />)}
      {design.edges.map(e => {
        const a = pos.get(e.a), b = pos.get(e.b)
        if (!a || !b) return null
        const k = edgeKey(e)
        return (
          <g key={k}>
            <line x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke="#22675b" strokeWidth={0.14} strokeLinecap="round" />
            {mode === 'delete' && (
              <line x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} stroke="transparent" strokeWidth={0.6} style={{ cursor: 'pointer' }}
                role="button" tabIndex={0} aria-label={`부재 ${k} 삭제`} onClick={() => onRemove(k)} onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') onRemove(k) }} />
            )}
          </g>
        )
      })}
      {design.nodes.map(n => (
        <circle key={n.id} cx={n.x} cy={-n.y} r={design.ties.includes(n.id) ? 0.26 : 0.17}
          fill={design.ties.includes(n.id) ? '#e9a83a' : '#fff8e9'} stroke="#203c50" strokeWidth={0.06} />
      ))}
      {sel && <circle cx={sel.x} cy={-sel.y} r={0.3} fill="none" stroke="#ce6251" strokeWidth={0.1} />}
      {(mode === 'add' || mode === 'tie') && pts.map(p => {
        const disabled = mode === 'tie' && (!pos.has(p.id) || /^d\d+$/.test(p.id))
        if (disabled) return null
        return (
          <circle key={`h${p.id}`} cx={p.x} cy={-p.y} r={0.5} fill="transparent" style={{ cursor: 'pointer' }}
            role="button" tabIndex={0} aria-label={`격자 ${p.x},${p.y}`}
            onClick={() => click(p)} onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); click(p) } }} />
        )
      })}
    </svg>
  )
}

function Teacher({ props }: { props: ToolProps }) {
  return (
    <div className={s.teacher}>
      <div className="card">
        <h3>5차시 수업 진행 신호</h3>
        <div className={s.row}>
          {STEPS.map(st => <button key={st.id} className={props.phase === st.id ? 'primary' : ''} onClick={() => props.setPhase(st.id)}>{st.label} · {st.min}분</button>)}
        </div>
        <div className={s.row}>
          {props.phase.startsWith('L5:') && <button onClick={() => props.setPhase('')}>신호 끄기</button>}
          <p className={s.hint}>누르면 학생 화면에 &lsquo;그 단계로 가기&rsquo; 안내가 떠요. 학생은 자기 속도로 단계를 오갈 수 있어요.</p>
        </div>
      </div>
      <div className={s.groups}>
        {[1, 2, 3, 4, 5, 6, 7, 8].map(g => {
          const r = props.groups[g]
          const st = r ? stepStatus(r) : '시작 전'
          const label = STEPS.find(x => x.id === st.replace(':done', ''))?.label ?? st
          return (
            <div key={g} className="card">
              <strong>{g}모둠</strong>
              <div>{r ? `${label}${st.endsWith('done') ? ' 완료' : ''}` : '기록 없음'}</div>
              <div className={s.hint}>{r ? `재실험 ${r.history?.length ?? 0}회 · ${runSummary(r.last ?? r.first)}` : ''}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function DrivePanel(props: ToolProps) {
  const { record, patch, run, role } = props
  const readOnly = role === 'teacher' && props.mode !== 'preview'
  const [step, setStep] = useState(() => {
    const st = stepStatus(record).replace(':done', '')
    const i = STEPS.findIndex(x => x.id === st)
    return i < 0 ? 0 : i
  })
  const [mode, setMode] = useState<'add' | 'delete' | 'tie'>('add')
  const [view, setView] = useState<'front' | 'top' | 'iso'>('front')
  const [yaw, setYaw] = useState(30)
  const [undo, setUndo] = useState<Design[]>([])
  const [redo, setRedo] = useState<Design[]>([])
  const inited = useRef(false)
  const draft = record.draft
  const vehicle = record.vehicle

  useEffect(() => {
    if (readOnly || inited.current || record.draft) return
    inited.current = true
    patch({ draft: pickDraft(record.lab, undefined).draft })
  }, [readOnly, record.draft, record.lab, patch])

  const lab = record.lab
  const labUsable = lab ? run(lab, vehicle ?? 'bus').peak !== null : false
  const preview: Run | null = useMemo(() => (draft && vehicle ? run(draft, vehicle) : null), [draft, vehicle, run])
  const material = draft ? materialOf(draft) : 0
  const over = material > MATERIAL_LIMIT_M
  const diff = draft && record.first ? diffDesigns(record.first.design, draft) : null
  const signalled = STEPS.findIndex(x => x.id === props.phase)

  if (readOnly) return <Teacher props={props} />

  const commit = (next: Design) => {
    if (!draft) return
    setUndo(u => [...u, clone(draft)]); setRedo([])
    patch({ draft: next })
  }
  const doUndo = () => { const prev = undo[undo.length - 1]; if (!prev || !draft) return; setUndo(u => u.slice(0, -1)); setRedo(r => [...r, clone(draft)]); patch({ draft: prev }) }
  const doRedo = () => { const nxt = redo[redo.length - 1]; if (!nxt || !draft) return; setRedo(r => r.slice(0, -1)); setUndo(u => [...u, clone(draft)]); patch({ draft: nxt }) }

  const execute = (isFirst: boolean) => {
    if (!draft || !vehicle) return
    const r = run(draft, vehicle)
    if (r.peak === null) return
    const history = [...(record.history ?? []), r]
    patch(isFirst ? { first: r, history } : { last: r, history })
  }

  const canFirstRun = !!draft && !!vehicle && !!record.drivePrediction?.trim() && !!preview && preview.peak !== null && !over && !record.first
  const canRerun = !!draft && !!vehicle && !!record.first && !!record.interpretation.trim() && !!record.plan.trim() && !!diff && diff.count > 0 && !!preview && preview.peak !== null && !over
  const scale = (() => {
    const peaks = [record.first?.peak, record.last?.peak].filter((x): x is number => typeof x === 'number' && x > 0)
    return peaks.length ? 1.2 / Math.max(...peaks) : 1
  })()
  const color = draft?.color ?? COLORS[0]

  const editorBlock = draft && (
    <div className={s.editWrap}>
      <div className={s.row}>
        {(step === 1 || step === 5) && (<>
          <button className={mode === 'add' ? 'primary' : ''} aria-pressed={mode === 'add'} onClick={() => setMode('add')}>부재 추가</button>
          <button className={mode === 'delete' ? 'primary' : ''} aria-pressed={mode === 'delete'} onClick={() => setMode('delete')}>부재 삭제</button>
        </>)}
        {step === 2 && <button className={mode === 'tie' ? 'primary' : ''} aria-pressed onClick={() => setMode('tie')}>선택 가로보 켜기·끄기</button>}
        <button onClick={doUndo} disabled={!undo.length}>실행취소</button>
        <button onClick={doRedo} disabled={!redo.length}>다시실행</button>
        <span className="badge">재료 {material.toFixed(1)}m / 한도 {MATERIAL_LIMIT_M}m</span>
      </div>
      <div className={s.canvas}>
        <Editor design={draft} mode={step === 2 ? 'tie' : mode}
          onAdd={(p, q) => commit(addEdge(draft, p, q))} onRemove={k => commit(removeEdge(draft, k))} onTie={id => commit(toggleTie(draft, id))} />
      </div>
      {step === 2 && <p className={s.hint}>한쪽만 그려도 반대편 옆면이 자동으로 복제돼요. 도로 가로보는 자동이고, 금색 점은 선택 가로보예요.</p>}
      {over && <p role="alert" className={s.alert}>재료가 한도 {MATERIAL_LIMIT_M}m를 넘었어요. 부재를 줄이면 실험할 수 있어요.</p>}
      {preview && preview.peak === null && <p role="status" className={s.alert}>{preview.outcome === 'unstable' ? '아직 계산할 수 없어요: 삼각형이 이어진 모양으로 부재를 더해 구조가 흔들리지 않게 해 보세요.' : '입력에 문제가 있어 계산할 수 없어요. 연결이 끊긴 점이나 겹친 부재를 확인해요.'}</p>}
    </div>
  )

  return (
    <div className={s.panel}>
      <nav className={s.steps} aria-label="5차시 활동">
        {STEPS.map((st, i) => (
          <button key={st.id} className={i === step ? 'primary' : ''} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
            {i + 1}. {st.label}<span className={s.min}> {st.min}분</span>
          </button>
        ))}
      </nav>
      {signalled >= 0 && signalled !== step && (
        <p role="status" className={s.signal}>
          선생님이 「{STEPS[signalled].label}」 단계를 안내하고 있어요.
          <button className="primary" onClick={() => setStep(signalled)}>그 단계로 가기</button>
        </p>
      )}
      <div className={s.body}>
        {step === 0 && (
          <div className={s.col}>
            <h3>내 설계 불러오기</h3>
            <p>{lab ? (labUsable ? '3차시 실험 설계를 복사해 왔어요. 원본은 그대로 남아요.' : '3차시 설계가 아직 계산되지 않아요. DRAW에서 삼각형으로 보완해 보세요.') : '3차시 설계가 없어서 기본 도로에서 시작해요. DRAW에서 직접 만들어요.'}</p>
            <h3>실험 차량</h3>
            {record.first
              ? <p>최초 실험 차량: <strong>{vehicle ? VEHICLE_LABEL[vehicle] : ''}</strong> (고정)</p>
              : (
                <div className={s.row} role="radiogroup" aria-label="실험 차량">
                  {VEHICLES.map(v => <button key={v} role="radio" aria-checked={vehicle === v} className={vehicle === v ? 'primary' : ''} onClick={() => patch({ vehicle: v })}>{VEHICLE_LABEL[v]}</button>)}
                </div>
              )}
            {!vehicle && <p className={s.hint}>2차시에 차량을 고르지 않았어요. 직접 골라 주세요.</p>}
            <button className="primary" disabled={!vehicle} onClick={() => setStep(1)}>DRAW 시작</button>
          </div>
        )}
        {(step === 1 || step === 2) && editorBlock}
        {step === 3 && draft && (
          <div className={s.create}>
            <div className={s.col}>
              <label>교량 이름<input type="text" value={record.bridgeName ?? ''} onChange={e => patch({ bridgeName: e.target.value })} maxLength={30} /></label>
              <div className={s.row} role="radiogroup" aria-label="교량 색상">
                {COLORS.map(c => <button key={c} role="radio" aria-checked={color === c} aria-label={`색상 ${c}`} style={{ background: c, width: 44, outline: color === c ? '3px solid var(--honey)' : undefined }} onClick={() => commit({ ...draft, color: c })} />)}
              </div>
              <div className={s.row}>
                {(['front', 'top', 'iso'] as const).map(v => <button key={v} className={view === v ? 'primary' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{v === 'front' ? '정면' : v === 'top' ? '위' : '입체'}</button>)}
              </div>
              {view === 'iso' && <label>초기 시점 {yaw}°<input type="range" min={-80} max={80} value={yaw} onChange={e => setYaw(Number(e.target.value))} /></label>}
              <p className={s.hint}>SVG 투영으로 그린 입체 표현이에요. 실제 물리 3D가 아니에요.</p>
            </div>
            <div className={s.canvas}><BridgeSvg design={draft} view={view} yaw={yaw} color={color} label={record.bridgeName || '내 교량'} /></div>
          </div>
        )}
        {step === 4 && draft && (
          <div className={s.drive}>
            <div className={s.col}>
              <p>차량: <strong>{vehicle ? VEHICLE_LABEL[vehicle] : '선택 필요'}</strong></p>
              <label>먼저 예측해 보세요. 어디가 가장 많이 처질까요?
                <textarea rows={3} value={record.drivePrediction ?? ''} onChange={e => patch({ drivePrediction: e.target.value })} disabled={!!record.first} />
              </label>
              <p className={s.hint}>미리 계산: {runSummary(preview ?? undefined)}</p>
              <button className="primary" disabled={!canFirstRun} onClick={() => execute(true)}>{record.first ? '실험 완료' : '목표 차량 실험하기'}</button>
              {!record.first && !record.drivePrediction?.trim() && <p className={s.hint}>예측을 쓰면 실험할 수 있어요.</p>}
              {record.first && (<>
                <label>결과를 해석해 보세요. 어디가 왜 처졌나요?
                  <textarea rows={4} value={record.driveInterpretation ?? ''} onChange={e => patch({ driveInterpretation: e.target.value, interpretation: e.target.value, notes: { ...record.notes, 5: e.target.value } })} />
                </label>
                {record.interpretation.trim() ? props.aid({ kind: 'coach', student: record.interpretation }) : <p className={s.hint}>해석을 쓰면 구조대에게 물어볼 수 있어요.</p>}
              </>)}
            </div>
            <div className={s.canvas}>
              <BridgeSvg design={record.first?.design ?? draft} view="front" color={color} deflection={record.first?.peak ? { profile: record.first.profile, scale } : undefined} label="실험 결과" />
              <p className={s.hint}>{runSummary(record.first)} · {COMPARISON_NOTE}</p>
            </div>
          </div>
        )}
        {step === 5 && draft && (
          <div className={s.improve}>
            {!record.first || !record.interpretation.trim()
              ? <p role="status">DRIVE에서 먼저 실험하고 해석을 쓰면 개선할 수 있어요.</p>
              : (<>
                <div className={s.col}>
                  <label>바꿀 위치와 예상 효과 (한 가지만 바꿔요)
                    <textarea rows={3} value={record.plan} onChange={e => patch({ plan: e.target.value, notes: { ...record.notes, 5: e.target.value } })} />
                  </label>
                  {editorBlock}
                  <div>
                    <strong>바뀐 부분</strong>
                    <ul>
                      {diff && diff.count === 0 && <li>아직 바뀐 부분이 없어요.</li>}
                      {diff?.added.map(k => <li key={`a${k}`}>추가: {k}</li>)}
                      {diff?.removed.map(k => <li key={`r${k}`}>삭제: {k}</li>)}
                      {diff?.tiesAdded.map(k => <li key={`ta${k}`}>가로보 추가: {k}</li>)}
                      {diff?.tiesRemoved.map(k => <li key={`tr${k}`}>가로보 삭제: {k}</li>)}
                    </ul>
                    {diff && diff.count > 1 && <p role="alert" className={s.alert}>여러 요소가 함께 바뀌었어요. 한 가지만 바꿔야 효과를 비교할 수 있어요.</p>}
                  </div>
                  <button className="primary" disabled={!canRerun} onClick={() => execute(false)}>같은 차량으로 다시 실험</button>
                  {!record.plan.trim() && <p className={s.hint}>바꿀 위치와 예상 효과를 먼저 써요.</p>}
                </div>
                {record.last && record.first && (
                  <div className={s.compare}>
                    {([['최초', record.first], ['최종', record.last]] as const).map(([name, r]) => (
                      <div key={name} className="card">
                        <strong>{name}</strong>
                        <div className={s.thumb}><BridgeSvg design={r.design} view="front" color={color} deflection={r.peak ? { profile: r.profile, scale } : undefined} label={`${name} 도면`} /></div>
                        <div>{runSummary(r)}</div>
                      </div>
                    ))}
                    <p className={s.hint}>같은 배율·같은 차량 기준 비교예요. 성공 기준: {record.criteria.length ? record.criteria.join(', ') : '(2차시 기준 없음)'}</p>
                    <label>근거를 적어 제출해요
                      <textarea rows={3} value={record.justification} onChange={e => patch({ justification: e.target.value })} />
                    </label>
                    <button className="primary" disabled={!record.justification.trim()} onClick={props.finish}>5차시 제출</button>
                  </div>
                )}
              </>)}
          </div>
        )}
      </div>
    </div>
  )
}
