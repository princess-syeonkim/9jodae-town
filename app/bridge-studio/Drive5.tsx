'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Design, Run, Vehicle } from '../shared/contract'
import { FIXED_CROSSBEAMS, WIDTH_M } from '../shared/config'
import { CompareFacts, CompareStage, compareData, type CompareView } from './Compare'
import { DesignSvg } from './DesignSvg'
import { DesignChecks, Editor, SelectionInfo, type Locate, type Selection, type Tool } from './Editor'
import {
  addBackups, chooseTarget, colorName, DEFAULT_MEMBER, DEFAULT_ROAD, enterDrive, L5_STEPS, MEMBER_COLORS, peakXs, recordDrive,
  roadColorOf, ROAD_COLORS, safeColor, staleAgainst, VEHICLE_NAME, VEHICLE_ROLE, writeModeOf,
  type DriveTexts, type L5Step, type StudioProps,
} from './flow'
import { BackupBox, LostNotice, StartNotice } from './Lab4'
import {
  cloneDesign, diffDesign, isDeckId, isNormal, keyOfEdge, L5_KEPT, LAB_VEHICLE, lostBackups, materialInfo, NOTE, notes5Patch, readPlan4,
  readPlan5, readReason, reasonPatch, SOURCE_LABEL, startInputOf, targetOf, toggleTie, VEHICLES, type Edit, type Plan,
} from './model'
import { driveMessage, resumeL5, type Message } from './progress'
import s from './studio.module.css'
import {
  fmtM, fmtPeak, MaterialMeter, Notice, ProfileChart, StateBadge, StepTabs, TextField, useDesignHistory, useExtras, useGateway,
  useRunner, useStep, VehicleIcon, type RunDone, type Series,
} from './ui'
import { movingOf, Viewer3D } from './Viewer3D'

type Msg = Message & { step: L5Step }
const TOOLS_DRAW: Tool[] = ['draw', 'erase', 'select', 'pan']
const TOOLS_IMPROVE: Tool[] = ['draw', 'erase', 'select', 'tie', 'pan']

const DEFAULT_MSG: Record<L5Step, string> = {
  prep: '지난 설계를 불러왔어요. 목표 차량을 확인하고 DRAW로 가요.',
  draw: '옆면 모양을 빠르게 고쳐요. 4차시에 정한 바꿀 곳을 먼저 손봐요.',
  connect: '입체에서 점선 원을 눌러 양쪽 옆면을 가로로 이어요. 도로 가로보 7개는 자동이에요.',
  create: '다리 이름과 색을 정해요. 건너뛰어도 돼요. 색은 계산에 영향을 주지 않아요.',
  drive: '예상을 먼저 적고 차량을 보내요.',
  interpret: '처진 곳과 그 까닭을 적고 구조대에게 질문을 받아요.',
  improve: '바꿀 곳과 예상 효과를 적고, 고친 뒤 다시 시험해요.',
  compare: '전후를 같은 조건으로 비교하고 최종 이유를 적어 제출해요.',
}

/** 재진입 단계 짐작은 순수 함수라 progress.ts에 두고 테스트한다. */
export { resumeL5 }

/** 부재 색만 바꾼 사본. 같으면 그대로 돌려준다. 색은 구조가 아니라서 되돌리기 목록·계산과 무관하다. */
function withColor(d: Design, c: string | undefined): Design {
  if (d.color === c) return d
  const out = cloneDesign(d)
  if (c) out.color = c
  else delete out.color
  return out
}

/** 그 차량으로 한 가장 최근 시도(실패 포함). */
function latestFor(list: Run[], v: Vehicle | null): Run | null {
  if (!v) return null
  for (let i = list.length - 1; i >= 0; i--) if (list[i].vehicle === v) return list[i]
  return null
}

/**
 * 5차시 DRAW & DRIVE: 복원·목표 → DRAW → CONNECT → CREATE → DRIVE → 해석·질문 → 개선·재실험 → 비교·제출.
 * 4차시 필드(lab·labRun·interpretation·plan)는 읽기만 하고, 목표 차량(vehicle)은 비어 있을 때만 정한다.
 */
export function Drive5(props: StudioProps) {
  const { role, mode, group, phase, setPhase, finish, aid } = props
  const wm = writeModeOf(role, mode)
  const { record: rec, gw } = useGateway(wm, props.record, props.patch)
  const { extras, update: updateExtras } = useExtras(props.extras, wm === 'host' ? props.onExtras : undefined)
  const [entry] = useState(() => enterDrive(startInputOf(props.raw ?? props.record)))
  const [lost] = useState(() => lostBackups(props.raw ?? props.record, L5_KEPT))
  const start = entry.start
  const [step, go] = useStep(L5_STEPS, phase, setPhase, entry.corrupt || lost.length ? 'prep' : resumeL5(props.record))

  const designRef = useRef<Design>(start.design)
  const colorRef = useRef<string | undefined>(start.design.color)
  const askStep = useRef<L5Step>('drive')
  const [color, setColorState] = useState<string | undefined>(start.design.color)
  const [msg, setMsg] = useState<Msg | null>(null)
  const [driveKey, setDriveKey] = useState(0)
  const [playPending, setPlayPending] = useState(false)
  const [, setTick] = useState(0)
  const [focus, setFocus] = useState<{ ids: string[]; n: number }>({ ids: [], n: 0 })
  const [selected, setSelected] = useState<Selection | null>(null)
  const [locate, setLocate] = useState<Locate | null>(null)
  const [vehicle, setVehicle] = useState<Vehicle | null>(() => targetOf(props.record))
  const [plan, setPlanState] = useState<Plan>(() => readPlan5(props.record))
  const [reason, setReasonState] = useState(() => readReason(props.record))
  const [show3d, setShow3d] = useState(false)
  const [view, setView] = useState<CompareView>('overlay')

  const onRunDone = useCallback(({ run }: RunDone) => {
    const d = designRef.current
    if (staleAgainst(d, run)) return
    const before = gw.get()
    const p = recordDrive(before, run, d)
    // 손상된 작업본은 첫 편집이나 주행 때 지금 화면의 설계로 바꾼다(원본은 보관함에 남겼다).
    gw.patch({ ...p, draft: cloneDesign(d) })
    setMsg({ step: askStep.current, ...driveMessage(run, before, p) })
    if (askStep.current === 'improve') setShow3d(true)
    // 입체 보기가 이번 커밋에 새로 붙을 수 있어, 붙은 뒤에 주행 신호를 올린다.
    setPlayPending(true)
  }, [gw])
  const runner = useRunner(props.run, onRunDone)
  const { invalidate, request } = runner
  const hist = useDesignHistory(start.design, (d) => {
    const prev = designRef.current
    const next = withColor(d, colorRef.current)
    designRef.current = next
    gw.patch({ draft: cloneDesign(next) })
    if (diffDesign(prev, next).count > 0) invalidate()
  })
  const { commit } = hist
  const design = useMemo(() => withColor(hist.design, color), [hist.design, color])

  const entered = useRef(false)
  useEffect(() => {
    if (entered.current) return
    entered.current = true
    // 원본을 먼저 보관하고 나서 새 작업본을 쓴다.
    const keep = [...entry.start.backups, ...lost]
    if (keep.length) updateExtras((e) => ({ ...e, backups: addBackups(e.backups, keep) }))
    if (entry.patch) gw.patch(entry.patch)
  }, [entry, lost, gw, updateExtras])

  useEffect(() => {
    if (!playPending) return
    setPlayPending(false)
    setDriveKey((k) => k + 1)
  }, [playPending])

  const history = rec.history ?? []
  const target = targetOf(rec)
  const shownRun = latestFor(history, vehicle)
  const freshShown = shownRun && !staleAgainst(design, shownRun) ? shownRun : null
  const targetRun = latestFor(history, target)
  const freshTarget = targetRun && !staleAgainst(design, targetRun) ? targetRun : null
  const evidence = targetRun ?? shownRun
  const running = runner.state.status === 'running'
  const runError = runner.state.status === 'error' ? runner.state.message : null
  const material = useMemo(() => materialInfo(design), [design])
  const moving = useMemo(() => movingOf(freshTarget ?? freshShown), [freshTarget, freshShown])
  const evMoving = useMemo(() => movingOf(evidence), [evidence])
  const exploreCount = target ? history.filter((h) => h.vehicle !== target).length : 0
  const memberColor = safeColor(color, DEFAULT_MEMBER)
  const roadColor = roadColorOf(rec.notes[5])
  const label = (rec.bridgeName ?? '').trim() || `${group}모둠 다리`
  const plan4 = readPlan4(rec.plan)
  const prediction = rec.drivePrediction ?? ''
  const interpretation = rec.driveInterpretation ?? ''

  const onEdit = useCallback((e: Edit) => {
    if (e.changed) {
      commit(e.design)
      setFocus((f) => ({ ids: e.focus, n: f.n + 1 }))
    }
    if (e.text) setMsg({ step, text: e.text, level: e.level })
  }, [commit, step])
  const onJoint = useCallback((id: string) => {
    const e = toggleTie(designRef.current, id)
    if (e.changed) commit(e.design)
    setMsg({ step: 'connect', text: e.text, level: e.level })
  }, [commit])
  const onUndo = () => { if (hist.undo()) setMsg({ step, text: '한 단계 되돌렸어요.', level: 'info' }) }
  const onRedo = () => { if (hist.redo()) setMsg({ step, text: '되돌린 것을 다시 했어요.', level: 'info' }) }
  const onReset = () => {
    commit(cloneDesign(start.design))
    setSelected(null)
    setMsg({ step, text: `처음 도면(${SOURCE_LABEL[start.source]})으로 되돌렸어요. ↶ 되돌리기로 취소할 수 있어요.`, level: 'info' })
  }
  const locateTarget = (t: string) => {
    setLocate((l) => ({ target: t, n: (l?.n ?? 0) + 1 }))
    if (step === 'improve') setShow3d(false)
    else if (step !== 'draw') go('draw')
  }

  const setColor = (c: string | undefined) => {
    colorRef.current = c
    setColorState(c)
    const next = withColor(designRef.current, c)
    designRef.current = next
    gw.patch({ draft: cloneDesign(next) })
  }
  const pickMember = (c: string) => {
    setColor(c === DEFAULT_MEMBER ? undefined : c)
    setMsg({ step: 'create', text: `부재 색: ${colorName(c)}. 색은 계산을 다시 하지 않아요.`, level: 'ok' })
  }
  const pickRoad = (c: string) => {
    gw.patch(notes5Patch(gw.get(), [[NOTE.road, c === DEFAULT_ROAD ? '' : c]]))
    setMsg({ step: 'create', text: `도로 색: ${colorName(c)}.`, level: 'ok' })
  }
  const resetColors = () => {
    setColor(undefined)
    gw.patch(notes5Patch(gw.get(), [[NOTE.road, '']]))
    setMsg({ step: 'create', text: '부재와 도로를 기본 색으로 되돌렸어요.', level: 'info' })
  }

  const pickVehicle = (v: Vehicle) => {
    if (running) return
    const p = chooseTarget(gw.get(), v)
    if (p) gw.patch(p)
    setVehicle(v)
    const t = targetOf(gw.get())
    const name = VEHICLE_NAME[v]
    const m: Message = p && t === v ? { text: `${name}를 목표 차량으로 정했어요. 첫 정상 계산부터 전후 비교의 기준이 돼요.`, level: 'ok' }
      : t === null ? { text: `보기 전용이라 목표 차량을 저장하지 않아요. ${name}로 둘러보기만 해요.`, level: 'info' }
      : v !== t ? { text: `${name}는 탐색이에요. 목표 차량(${VEHICLE_NAME[t]})이 아니라서 전후 비교에는 넣지 않아요.`, level: 'info' }
      : { text: `목표 차량 ${name}로 주행해요.`, level: 'ok' }
    setMsg({ step, ...m })
  }
  const drive = () => {
    if (!vehicle) { setMsg({ step: 'drive', text: '먼저 차량을 골라요.', level: 'warn' }); return }
    if (!prediction.trim()) {
      setMsg({ step: 'drive', text: '주행 전에 예상을 먼저 적어요. 어디가 가장 많이 처질까요?', level: 'warn' })
      document.getElementById('d5-prediction')?.focus()
      return
    }
    askStep.current = 'drive'
    setMsg({ step: 'drive', text: `계산 중이에요… ${VEHICLE_NAME[vehicle]} 하중으로 시험해요.`, level: 'info' })
    request(designRef.current, vehicle)
  }
  const retest = () => {
    const tv = target ?? vehicle ?? LAB_VEHICLE
    let text = `계산 중이에요… 목표 차량 ${VEHICLE_NAME[tv]}로 다시 시험해요.`
    if (!target) {
      const p = chooseTarget(gw.get(), tv)
      if (p) gw.patch(p)
      text = `목표 차량을 ${VEHICLE_NAME[tv]}로 정하고 다시 시험해요…`
    }
    setVehicle(tv)
    askStep.current = 'improve'
    setMsg({ step: 'improve', text, level: 'info' })
    request(designRef.current, tv)
  }
  const setPlan = (p: Plan) => {
    setPlanState(p)
    gw.patch(notes5Patch(gw.get(), [[NOTE.where, p.where], [NOTE.effect, p.effect]]))
  }
  const setReason = (v: string) => {
    setReasonState(v)
    gw.patch(reasonPatch(gw.get(), v))
  }
  const retrySave = () => { gw.retry(); setTick((t) => t + 1) }
  const submit = () => {
    if (gw.pending() && !gw.retry()) { setTick((t) => t + 1); return }
    finish()
  }
  const gaps: string[] = []
  if (!rec.first) gaps.push('목표 차량 최초 실험이 없어요.')
  if (!rec.last) gaps.push('고친 뒤 다시 시험한 결과가 없어요.')
  else if (!freshTarget) gaps.push('설계를 바꾼 뒤 다시 시험하지 않았어요.')
  if (!interpretation.trim()) gaps.push('결과 해석이 비어 있어요.')
  if (!reason.trim()) gaps.push('최종 이유가 비어 있어요.')

  const done: Record<L5Step, boolean> = {
    prep: target !== null,
    draw: hist.canUndo || (start.source === 'draft' && !entry.corrupt),
    connect: material.ties > 0,
    create: !!(rec.bridgeName ?? '').trim() || color !== undefined || roadColor !== DEFAULT_ROAD,
    drive: history.length > 0 && !!prediction.trim(),
    interpret: !!interpretation.trim(),
    improve: !!rec.last || !!(plan.where.trim() && plan.effect.trim()),
    compare: !!reason.trim(),
  }
  const writeTag = wm === 'sandbox' ? '임시 시연 · 저장 안 됨' : wm === 'readonly' ? '보기 전용' : `${group}모둠 · 자동 저장`
  const materialPanel = <section className={s.panel} aria-label="재료"><h3>재료</h3><MaterialMeter info={material} onPick={locateTarget} /></section>
  const picker = (
    <div className={s.vehicles} role="group" aria-label="차량 고르기">
      {VEHICLES.map((v) => (
        <button key={v} type="button" className={s.vehicle} aria-pressed={vehicle === v} data-target={target === v ? '1' : '0'}
          disabled={running} onClick={() => pickVehicle(v)} aria-label={`${VEHICLE_NAME[v]}${target === v ? ' (목표 차량)' : ''}`}>
          <VehicleIcon type={v} />
          <span>{VEHICLE_NAME[v]}</span>
        </button>
      ))}
    </div>
  )
  const plan4Box = plan4.where.trim() || plan4.effect.trim() || rec.interpretation.trim() ? (
    <section className={s.panel} aria-label="4차시에 정한 계획">
      <h3>4차시에 정한 계획</h3>
      {plan4.where.trim() || plan4.effect.trim() ? (
        <dl className={s.kv}>
          {plan4.where.trim() ? <><dt>바꿀 위치</dt><dd>{plan4.where}</dd></> : null}
          {plan4.effect.trim() ? <><dt>예상 효과</dt><dd>{plan4.effect}</dd></> : null}
        </dl>
      ) : null}
      {rec.interpretation.trim() ? <p className={s.hint}>4차시 해석: {rec.interpretation}</p> : null}
    </section>
  ) : null
  const errorNote = runError ? <Notice tone="bad">계산하지 못했어요({runError}). 다시 눌러 주세요.</Notice> : null

  let stage: ReactNode
  let side: ReactNode
  let main: { text: string; onClick: () => void; disabled?: boolean }
  if (step === 'prep') {
    const intro = start.source === 'base' ? '불러올 설계가 없어 기본 도로에서 시작해요.'
      : start.source === 'draft' ? '지난번 5차시 작업본에서 이어 해요.'
      : `${SOURCE_LABEL[start.source]}에서 복사해 5차시 작업본을 만들었어요. 4차시 원본은 그대로예요.`
    stage = (
      <>
        <div className={s.stageBar}>
          <strong>지난 설계 불러오기</strong>
          <span className={s.badge} data-tone={start.source === 'base' ? 'muted' : 'good'}>{SOURCE_LABEL[start.source]}</span>
        </div>
        <div className={s.stageBody}>
          <div className={s.intro}>
            <p className={s.hint} style={{ margin: 0 }}>{intro}</p>
            <div className={s.introThumb}>
              <DesignSvg design={design} memberColor={memberColor} roadColor={roadColor} title={`${label} 시작 도면`} />
            </div>
          </div>
        </div>
      </>
    )
    side = (
      <>
        <section className={s.panel} aria-label="목표 차량">
          <h3>목표 차량</h3>
          {target ? (
            <>
              <p className={s.vehicleTag} data-vehicle={target}><VehicleIcon type={target} />{VEHICLE_NAME[target]} · {VEHICLE_ROLE[target]}</p>
              <p className={s.hint}>
                {rec.first ? `최초 정상 계산(${rec.first.id})의 차량이라 바꾸지 않아요.` : '2차시에 정한 목표 차량이에요. 다른 차량은 DRIVE에서 탐색으로 시험할 수 있어요.'}
              </p>
            </>
          ) : (
            <>
              <p className={s.hint}>2차시에 정한 목표 차량이 없어요. 누구의 이동을 먼저 회복할지 골라요.</p>
              {picker}
            </>
          )}
        </section>
        {entry.corrupt ? (
          <Notice tone="warn">
            {start.source === 'draft'
              ? <p>저장된 5차시 작업본을 고쳐서 불러왔어요: {start.fixes.slice(0, 3).map((f) => f.text).join(' / ')}</p>
              : <p>저장된 5차시 작업본이 손상돼 {SOURCE_LABEL[start.source]}에서 다시 시작해요.</p>}
            <p className={s.hint}>원본은 아래 보관함에 남겼어요. 첫 편집이나 주행 때 새 작업본으로 저장해요.</p>
          </Notice>
        ) : <StartNotice start={start} />}
        <LostNotice lost={lost} />
        <BackupBox backups={extras.backups ?? []} />
        {plan4Box}
      </>
    )
    main = { text: 'DRAW로', onClick: () => go('draw') }
  } else if (step === 'draw') {
    stage = (
      <Editor design={design} tools={TOOLS_DRAW} onEdit={onEdit} onUndo={onUndo} onRedo={onRedo} canUndo={hist.canUndo} canRedo={hist.canRedo}
        onReset={onReset} memberColor={memberColor} roadColor={roadColor} selected={selected} onSelect={setSelected}
        moving={moving} overflow={material.overflow} focus={focus.ids} focusN={focus.n} locate={locate} label={`${label} 옆면 DRAW`} />
    )
    side = (
      <>
        {materialPanel}
        <SelectionInfo design={design} selected={selected} onEdit={onEdit} onSelect={setSelected} />
        <DesignChecks design={design} onLocate={locateTarget} />
        {plan4Box ?? (
          <section className={s.panel} aria-label="DRAW 도움말">
            <h3>DRAW 도움말</h3>
            <ul className={s.list}>
              <li>삼각형은 힘을 받아도 모양이 잘 변하지 않아요.</li>
              <li>반대편 옆면은 CONNECT에서 자동으로 똑같이 만들어져요.</li>
            </ul>
          </section>
        )}
      </>
    )
    main = { text: 'CONNECT로', onClick: () => go('connect') }
  } else if (step === 'connect') {
    const used = new Set(design.edges.flatMap((e) => [e.a, e.b]))
    const tied = new Set(design.ties)
    const byId = new Map<string, Design['nodes'][number]>()
    for (const n of design.nodes) {
      if (!isDeckId(n.id) && !byId.has(n.id) && (used.has(n.id) || tied.has(n.id))) byId.set(n.id, n)
    }
    const joints = [...byId.values()].sort((a, b) => a.x - b.x || a.y - b.y)
    stage = (
      <Viewer3D design={design} memberColor={memberColor} roadColor={roadColor} vehicle={vehicle ?? target} onJoint={onJoint}
        onBack={() => go('draw')} fail={props.viewerFail} label={`${label} 가로 연결`} />
    )
    side = (
      <>
        <section className={s.panel} aria-label="가로 연결">
          <h3>가로 연결 {material.ties}개</h3>
          <p className={s.hint}>
            반대편 옆면은 자동으로 똑같이 만들어져요. 도로 가로보 {FIXED_CROSSBEAMS}개는 늘 있어요.
            위쪽 점을 이으면 두 옆면이 묶여요(1개당 재료 {fmtM(WIDTH_M)}).
          </p>
          {joints.length ? (
            <div className={s.chips} role="group" aria-label="가로로 이을 점">
              {joints.map((n) => {
                const on = tied.has(n.id)
                return (
                  <button key={n.id} type="button" className={s.tool} aria-pressed={on} data-tie-chip={n.id} onClick={() => onJoint(n.id)}
                    aria-label={`점 ${n.id}, x ${n.x}m 높이 ${n.y}m`}>
                    {on ? '⇄ ' : ''}{n.id} <small>({n.x},{n.y})</small>
                  </button>
                )
              })}
            </div>
          ) : <p className={s.hint}>이을 수 있는 위쪽 점이 없어요. DRAW에서 도로 위에 부재를 더해요.</p>}
        </section>
        <Notice tone="info">가로 연결은 입체 모양과 재료에 반영돼요. 이 모형은 옆면 2D 계산이라 가로 방향 효과는 처짐 결과에 나타나지 않아요.</Notice>
        {materialPanel}
      </>
    )
    main = { text: 'CREATE로', onClick: () => go('create') }
  } else if (step === 'create') {
    stage = (
      <Viewer3D design={design} memberColor={memberColor} roadColor={roadColor} vehicle={vehicle ?? target}
        onBack={() => go('draw')} fail={props.viewerFail} label={`${label} 꾸미기`} />
    )
    side = (
      <>
        <section className={s.panel} aria-label="다리 이름">
          <TextField id="d5-name" label="다리 이름" single max={30} placeholder={`예: ${group}모둠 희망다리`}
            value={rec.bridgeName ?? ''} onChange={(v) => gw.patch({ bridgeName: v })} />
        </section>
        <section className={s.panel} aria-label="부재 색">
          <h3>부재 색</h3>
          <div className={s.swatches} role="group" aria-label="부재 색">
            {MEMBER_COLORS.map((c) => (
              <button key={c} type="button" className={s.swatch} style={{ background: c }} aria-pressed={memberColor === c}
                aria-label={`부재 ${colorName(c)}`} onClick={() => pickMember(c)}>
                {memberColor === c ? '✓' : ''}
              </button>
            ))}
          </div>
        </section>
        <section className={s.panel} aria-label="도로 색">
          <h3>도로 색</h3>
          <div className={s.swatches} role="group" aria-label="도로 색">
            {ROAD_COLORS.map((c) => (
              <button key={c} type="button" className={s.swatch} style={{ background: c }} aria-pressed={roadColor === c}
                aria-label={`도로 ${colorName(c)}`} onClick={() => pickRoad(c)}>
                {roadColor === c ? '✓' : ''}
              </button>
            ))}
          </div>
        </section>
        <div className={s.row}>
          <button type="button" onClick={resetColors} disabled={color === undefined && roadColor === DEFAULT_ROAD}>기본 색으로</button>
          <span className={s.hint}>이름과 색은 건너뛰어도 돼요.</span>
        </div>
      </>
    )
    main = { text: 'DRIVE로', onClick: () => go('drive') }
  } else if (step === 'drive') {
    stage = (
      <Viewer3D design={design} memberColor={memberColor} roadColor={roadColor} run={shownRun} vehicle={vehicle} driveKey={driveKey}
        onBack={() => go('draw')} fail={props.viewerFail} label={`${label} 주행 시험`} />
    )
    side = (
      <>
        <section className={s.panel} aria-label="차량">
          <h3>차량 고르기</h3>
          {picker}
          {vehicle ? (
            <p className={s.hint} style={{ marginBottom: 0 }}>
              {VEHICLE_NAME[vehicle]} · {VEHICLE_ROLE[vehicle]}{target && vehicle !== target ? ' · 탐색(전후 비교에서 빼요)' : ''}
            </p>
          ) : null}
          {target === null ? <p className={s.hint}>처음 고른 차량이 목표 차량이 돼요. 그 차량의 첫 정상 계산이 전후 비교의 기준이에요.</p> : null}
        </section>
        <section className={s.panel} aria-label="주행 전 예상">
          <TextField id="d5-prediction" label="주행 전 예상" rows={3}
            hint="차량이 지나갈 때 어디가 가장 많이 처질까요? 왜 그렇게 생각해요?"
            placeholder="예: 가운데가 가장 많이 처질 것 같아요. 아래 삼각형이 적어서요."
            value={prediction} onChange={(v) => gw.patch({ drivePrediction: v })} />
        </section>
        <section className={s.panel} aria-label="주행 결과">
          <h3>주행 결과</h3>
          <div className={s.row}><StateBadge run={shownRun} stale={!!shownRun && !freshShown} /></div>
          {shownRun ? (
            <dl className={s.kv} style={{ marginTop: 6 }}>
              <dt>차량</dt><dd>{VEHICLE_NAME[shownRun.vehicle]}{target ? (shownRun.vehicle === target ? ' (목표)' : ' (탐색)') : ''}</dd>
              <dt>실험 ID</dt><dd>{shownRun.id}</dd>
              {isNormal(shownRun) ? <><dt>최대 처짐</dt><dd>{fmtPeak(shownRun.peak)} · x={peakXs(shownRun).join(',')}m</dd></> : null}
            </dl>
          ) : <p className={s.hint}>아직 이 차량으로 주행하지 않았어요.</p>}
          {exploreCount ? <p className={s.hint}>다른 차량 탐색 {exploreCount}회 · 전후 비교에서 빼요</p> : null}
          {errorNote}
        </section>
      </>
    )
    main = running ? { text: '계산 중…', onClick: () => undefined, disabled: true }
      : freshShown ? { text: '해석하기', onClick: () => go('interpret') }
      : { text: '주행하기', onClick: drive }
  } else if (step === 'interpret') {
    const ev = evidence
    const evNormal = ev && isNormal(ev) ? ev : null
    const evPeaks = evNormal ? peakXs(evNormal) : []
    const evMove = new Set(evMoving)
    const evHot = ev ? ev.design.edges.filter((e) => evMove.has(e.a) || evMove.has(e.b)).map(keyOfEdge) : []
    const series: Series[] = evNormal ? [{ key: 'ev', label: `실험 ${evNormal.id}`, profile: evNormal.profile, tone: 'after' }] : []
    stage = (
      <>
        <div className={s.stageBar}>
          <strong>주행 결과 해석</strong>
          {ev ? <><StateBadge run={ev} /><span className={s.hint}>실험 {ev.id} · {VEHICLE_NAME[ev.vehicle]} · 그때의 설계</span></> : null}
        </div>
        <div className={s.stageBody}>
          {ev ? (
            <div className={s.split}>
              <DesignSvg design={ev.design} memberColor={safeColor(ev.design.color, DEFAULT_MEMBER)} roadColor={roadColor} picks={evPeaks}
                marks={{ hot: evHot }} title={`실험 ${ev.id} 때의 설계${evPeaks.length ? `, 가장 많이 처진 곳 x=${evPeaks.join(',')}m` : ''}`} />
              {evNormal ? (
                <div className={s.chartFit}><ProfileChart series={series} showNumbers peaks={evPeaks} /></div>
              ) : (
                <div className={s.center}>
                  <Notice tone="warn">계산할 수 없는 결과도 배움이에요. 왜 계산할 수 없었는지 해석하고, 빨간 부재 근처를 고쳐 보세요.</Notice>
                </div>
              )}
            </div>
          ) : <div className={s.center}><Notice tone="info">아직 주행 결과가 없어요. DRIVE에서 주행하면 여기에 그래프가 보여요.</Notice></div>}
        </div>
      </>
    )
    side = (
      <>
        <section className={s.panel} aria-label="결과 해석">
          <TextField id="d5-interpretation" label="결과 해석" rows={4}
            hint="예상과 비교해요. 어디가 많이 처졌나요? 왜 그럴까요?"
            placeholder="예: 가운데가 많이 처진 건 막대가 적어서라고 생각해요."
            value={interpretation} onChange={(v) => gw.patch({ driveInterpretation: v })} />
          {prediction.trim() ? <p className={s.hint} style={{ marginBottom: 0 }}>주행 전 예상: {prediction}</p> : null}
        </section>
        <section className={s.panel} aria-label="구조대">
          <h3>구조대에게 묻기</h3>
          {interpretation.trim().length >= 4 ? aid({ kind: 'coach', student: interpretation })
            : <p className={s.hint}>해석을 네 글자 이상 적으면 구조대가 질문해 줘요.</p>}
          {ev ? <p className={s.hint} style={{ marginBottom: 0 }}>근거 실험: {ev.id}</p> : null}
        </section>
      </>
    )
    main = { text: '개선하러 가기', onClick: () => go('improve') }
  } else if (step === 'improve') {
    stage = show3d ? (
      <Viewer3D design={design} memberColor={memberColor} roadColor={roadColor} run={targetRun} vehicle={target ?? vehicle} driveKey={driveKey}
        onBack={() => setShow3d(false)} fail={props.viewerFail} label={`${label} 재실험`}
        barExtra={<button type="button" className={s.tool} onClick={() => setShow3d(false)}>← 옆면 편집</button>} />
    ) : (
      <Editor design={design} tools={TOOLS_IMPROVE} onEdit={onEdit} onUndo={onUndo} onRedo={onRedo} canUndo={hist.canUndo} canRedo={hist.canRedo}
        onReset={onReset} memberColor={memberColor} roadColor={roadColor} selected={selected} onSelect={setSelected}
        moving={moving} overflow={material.overflow} focus={focus.ids} focusN={focus.n} locate={locate} label={`${label} 개선`}
        barExtra={<button type="button" className={s.tool} onClick={() => setShow3d(true)}>입체로 보기</button>} />
    )
    side = (
      <>
        <section className={s.panel} aria-label="개선 계획">
          <h3>개선 계획</h3>
          <TextField id="d5-where" label="바꿀 위치" rows={2} max={200} placeholder="예: 가운데 아래 x=6 근처"
            value={plan.where} onChange={(v) => setPlan({ ...plan, where: v })} />
          <TextField id="d5-effect" label="예상 효과" rows={2} max={200} placeholder="예: 삼각형을 더하면 가운데 처짐이 줄어들 것 같아요"
            value={plan.effect} onChange={(v) => setPlan({ ...plan, effect: v })} />
          {plan4.where.trim() || plan4.effect.trim() ? (
            <p className={s.hint} style={{ marginBottom: 0 }}>4차시 계획: {[plan4.where, plan4.effect].filter((t) => t.trim()).join(' / ')}</p>
          ) : null}
        </section>
        <section className={s.panel} aria-label="목표 차량 재실험">
          <h3>목표 차량 재실험</h3>
          <div className={s.row}><StateBadge run={targetRun} stale={!!targetRun && !freshTarget} /></div>
          <dl className={s.kv} style={{ marginTop: 6 }}>
            <dt>목표 차량</dt><dd>{target ? VEHICLE_NAME[target] : '아직 없음'}</dd>
            {rec.first ? <><dt>최초 정상</dt><dd>{rec.first.id} · 최대 {fmtPeak(rec.first.peak)}</dd></> : null}
            {rec.last ? <><dt>최신 재실험</dt><dd>{rec.last.id} · 최대 {fmtPeak(rec.last.peak)}</dd></> : null}
          </dl>
          {target === null ? <p className={s.hint}>다시 시험하면 {VEHICLE_NAME[vehicle ?? LAB_VEHICLE]}를 목표 차량으로 정해요.</p> : null}
          {errorNote}
        </section>
        {materialPanel}
        <SelectionInfo design={design} selected={selected} onEdit={onEdit} onSelect={setSelected} />
        <DesignChecks design={design} onLocate={locateTarget} />
      </>
    )
    main = running ? { text: '계산 중…', onClick: () => undefined, disabled: true }
      : freshTarget ? { text: '비교하기', onClick: () => go('compare') }
      : { text: targetRun ? '다시 시험하기' : '시험하기', onClick: retest }
  } else {
    const data = compareData(rec)
    const texts: DriveTexts = { prediction, interpretation, where: plan.where, effect: plan.effect, reason }
    stage = <CompareStage data={data} view={view} onView={setView} memberColor={memberColor} roadColor={roadColor} />
    side = (
      <>
        <section className={s.panel} aria-label="최종 이유">
          <TextField id="d5-reason" label="최종 이유" rows={4}
            hint="무엇을 바꿨고 결과가 어떻게 달라졌나요? 성공 기준과 함께 적어요."
            placeholder="예: 가운데 아래에 삼각형을 더해 최대 처짐이 줄었어요. 구급차가 덜 흔들리며 지나갈 수 있어요."
            value={reason} onChange={setReason} />
        </section>
        <CompareFacts data={data} criteria={rec.criteria} texts={texts} />
        {gaps.length ? (
          <section className={s.panel} aria-label="제출 전 확인">
            <h3>제출 전 확인</h3>
            <ul className={s.list} data-gaps={gaps.length}>{gaps.map((g) => <li key={g}><b aria-hidden="true">! </b>{g}</li>)}</ul>
            <p className={s.hint}>빠진 것이 있어도 제출할 수 있어요.</p>
          </section>
        ) : <Notice tone="good">필요한 기록이 모두 있어요.</Notice>}
      </>
    )
    main = { text: '제출하고 마을로', onClick: submit }
  }

  const saveError = gw.error()
  const shown: Message = saveError
    ? { text: `저장하지 못했어요. 내용은 화면에 남아 있어요. 다시 저장을 눌러 주세요. (${saveError})`, level: 'warn' }
    : (step === 'drive' || step === 'improve') && runError ? { text: '계산하지 못했어요. 같은 버튼을 다시 눌러 주세요.', level: 'warn' }
    : msg && msg.step === step ? msg
    : step === 'drive' && shownRun && !freshShown ? { text: '설계가 바뀌었어요. 주행하기를 눌러 다시 시험해요.', level: 'info' }
    : step === 'improve' && targetRun && !freshTarget ? { text: '설계를 고쳤어요. 다시 시험하기를 눌러 결과를 확인해요.', level: 'info' }
    : { text: DEFAULT_MSG[step], level: 'info' }

  return (
    <div className={s.root} data-lesson="5" data-step={step} data-write={wm}>
      <StepTabs steps={L5_STEPS} current={step} done={(x) => done[x]} onPick={go} extra={writeTag} />
      <div className={s.main} data-wide="0">
        <div className={s.stage}>{stage}</div>
        <aside className={s.side} aria-label="활동 도움말">{side}</aside>
      </div>
      <div className={s.bar}>
        <p className={s.msg} data-level={shown.level} aria-live="polite">{shown.text}</p>
        {saveError ? <button type="button" className="warn" onClick={retrySave}>다시 저장</button> : null}
        <button type="button" className={`primary ${s.mainBtn}`} onClick={main.onClick} disabled={main.disabled} data-main="1">{main.text}</button>
      </div>
    </div>
  )
}
