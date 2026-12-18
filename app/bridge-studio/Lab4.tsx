'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Design } from '../shared/contract'
import { MATERIAL_LIMIT_M } from '../shared/config'
import { Board } from './Board'
import { DesignSvg } from './DesignSvg'
import { DesignChecks, Editor, SelectionInfo, type Locate, type Selection, type Tool } from './Editor'
import {
  addBackups, DEFAULT_MEMBER, DEFAULT_ROAD, L4_STEPS, peakXs, recordLab, safeColor, staleAgainst, VEHICLE_NAME, writeModeOf,
  type L4Step, type StudioProps,
} from './flow'
import {
  BACKUP_LABEL, cloneDesign, isNormal, keyOfEdge, L4_KEPT, LAB_VEHICLE, lostBackups, materialInfo, NOTE, pickText, readPick, readPlan4,
  setNoteFields, SOURCE_LABEL, startInputOf, startLab, writePlan4, type Backup, type Edit, type Plan, type Start,
} from './model'
import { resumeL4, runMessage } from './progress'
import s from './studio.module.css'
import {
  fmtM, fmtPeak, MaterialMeter, Notice, ProfileChart, StateBadge, StepTabs, TextField, useControlled, useDesignHistory, useExtras,
  useGateway, useRunner, useStep, type RunDone, type Series,
} from './ui'
import { movingOf, Viewer3D } from './Viewer3D'

type Level = Edit['level']
type Msg = { step: L4Step; text: string; level: Level }
const TOOLS4: Tool[] = ['draw', 'erase', 'select', 'pan']

const DEFAULT_MSG: Record<L4Step, string> = {
  intro: '시작 도면과 오늘의 규칙을 확인하고 설계를 시작해요.',
  design: '두 점을 차례로 누르거나 끌어서 부재를 이어요. 삼각형이 많을수록 모양이 덜 변해요.',
  present: '입체로 돌려 보며 우리 다리의 모양과 까닭을 소개해요.',
  test: '모두 같은 통학버스·하중·배율로 실험해요.',
  interpret: '그래프에서 가장 많이 처진 곳을 누르고 그 까닭을 적어요.',
  plan: '5차시에 바꿀 위치와 예상 효과를 적고 제출해요.',
}

/** 재진입 단계 짐작·실험 결과 안내는 순수 함수라 progress.ts에 두고 테스트한다. 예전 경로로도 쓸 수 있게 다시 내보낸다. */
export { resumeL4, runMessage }

/** 시작 도면을 고쳐 불러왔거나 손상된 후보를 건너뛰었을 때의 안내. */
export function StartNotice({ start }: { start: Start }) {
  if (!start.fixes.length && !start.skipped.length) return null
  return (
    <Notice tone="warn">
      {start.skipped.length ? <p>읽을 수 없는 저장 도면({start.skipped.map((x) => SOURCE_LABEL[x]).join(', ')})은 건너뛰었어요.</p> : null}
      {start.fixes.length ? <p>저장된 도면을 고쳐서 불러왔어요: {start.fixes.slice(0, 3).map((f) => f.text).join(' / ')}</p> : null}
      <p className={s.hint}>원본은 아래 보관함에 남겼어요.</p>
    </Notice>
  )
}

/** 손상된 저장 원본 보관함. 교사가 복구할 수 있게 원문을 그대로 보여 준다. */
export function BackupBox({ backups }: { backups: Backup[] }) {
  if (!backups.length) return null
  return (
    <details className={s.panel} data-backups={backups.length}>
      <summary>원본 보관함 {backups.length}개</summary>
      <ul className={s.list}>
        {backups.map((b, i) => (
          <li key={`${b.from}-${i}`}>
            <b>{BACKUP_LABEL[b.from]}</b> · {b.reason}
            <pre className={s.raw}>{b.raw.slice(0, 600)}</pre>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** 읽지 못해 빈 값으로 시작한 기록 필드 안내. 화면이 새 값을 쓰기 전에 원본을 보관함에 남긴다. */
export function LostNotice({ lost }: { lost: Backup[] }) {
  if (!lost.length) return null
  return (
    <Notice tone="warn">
      <p>읽지 못한 저장 기록({lost.map((b) => BACKUP_LABEL[b.from]).join(', ')})은 빈 값으로 시작해요.</p>
      <p className={s.hint}>원본은 아래 보관함에 남겼어요.</p>
    </Notice>
  )
}

/** 4차시 BRIDGE LAB: 도입 → 설계 → 발표 → 공동 실험(8모둠 비교판) → 해석·구조대 → 개선 계획. */
export function Lab4(props: StudioProps) {
  const { role, mode, group, phase, setPhase, finish, aid, groups } = props
  const wm = writeModeOf(role, mode)
  const { record: rec, gw } = useGateway(wm, props.record, props.patch)
  const { extras, get: getExtras, update: updateExtras } = useExtras(props.extras, wm === 'host' ? props.onExtras : undefined)
  const [reveal, setReveal] = useControlled(props.revealNumbers, props.onRevealNumbers, false)
  const [start] = useState(() => startLab(startInputOf(props.raw ?? props.record)))
  const [lost] = useState(() => lostBackups(props.raw ?? props.record, L4_KEPT))
  const [step, go] = useStep(L4_STEPS, phase, setPhase, start.skipped.length || lost.length ? 'intro' : resumeL4(props.record))

  const designRef = useRef<Design>(start.design)
  const [msg, setMsg] = useState<Msg | null>(null)
  const [driveKey, setDriveKey] = useState(0)
  const [showBoard, setShowBoard] = useState(false)
  const [, setTick] = useState(0)
  const [focus, setFocus] = useState<{ ids: string[]; n: number }>({ ids: [], n: 0 })
  const [selected, setSelected] = useState<Selection | null>(null)
  const [locate, setLocate] = useState<Locate | null>(null)
  const [plan, setPlanState] = useState<Plan>(() => readPlan4(props.record.plan))

  const onRunDone = useCallback(({ run }: RunDone) => {
    if (staleAgainst(designRef.current, run)) return
    const out = recordLab(designRef.current, run, getExtras().lab4Runs)
    gw.patch(out.patch)
    updateExtras((e) => ({ ...e, lab4Runs: out.attempts }))
    setDriveKey((k) => k + 1)
    setMsg({ step: 'test', ...runMessage(run) })
  }, [gw, getExtras, updateExtras])
  const runner = useRunner(props.run, onRunDone)
  const { invalidate, request } = runner
  const hist = useDesignHistory(start.design, (d) => {
    designRef.current = d
    gw.patch({ lab: cloneDesign(d) })
    invalidate()
  })
  const { commit } = hist
  const design = hist.design

  const backedUp = useRef(false)
  useEffect(() => {
    const keep = [...start.backups, ...lost]
    if (backedUp.current || !keep.length) return
    backedUp.current = true
    updateExtras((e) => ({ ...e, backups: addBackups(e.backups, keep) }))
  }, [start, lost, updateExtras])

  const memberColor = safeColor(design.color, DEFAULT_MEMBER)
  const material = useMemo(() => materialInfo(design), [design])
  const labRun = rec.labRun ?? null
  const stale = staleAgainst(design, labRun)
  const fresh = labRun && !stale ? labRun : null
  const normal = isNormal(fresh) ? fresh : null
  const moving = useMemo(() => movingOf(fresh), [fresh])
  const hot = useMemo(() => {
    const m = new Set(moving)
    return design.edges.filter((e) => m.has(e.a) || m.has(e.b)).map(keyOfEdge)
  }, [design, moving])
  const peaks = normal ? peakXs(normal) : []
  const pick = readPick(rec.notes[4])
  const running = runner.state.status === 'running'
  const runError = runner.state.status === 'error' ? runner.state.message : null
  const attempts = extras.lab4Runs?.length ?? 0
  const series: Series[] = normal ? [{ key: 'lab', label: `실험 ${normal.id}`, profile: normal.profile, tone: 'after' }] : []
  const label = `${group}모둠 다리`

  const onEdit = useCallback((e: Edit) => {
    if (e.changed) {
      commit(e.design)
      setFocus((f) => ({ ids: e.focus, n: f.n + 1 }))
    }
    if (e.text) setMsg({ step: 'design', text: e.text, level: e.level })
  }, [commit])
  const onUndo = () => { if (hist.undo()) setMsg({ step: 'design', text: '한 단계 되돌렸어요.', level: 'info' }) }
  const onRedo = () => { if (hist.redo()) setMsg({ step: 'design', text: '되돌린 것을 다시 했어요.', level: 'info' }) }
  const onReset = () => {
    const d = cloneDesign(start.design)
    const color = designRef.current.color
    if (color) d.color = color
    else delete d.color
    commit(d)
    setSelected(null)
    setMsg({ step: 'design', text: `처음 도면(${SOURCE_LABEL[start.source]})으로 되돌렸어요. ↶ 되돌리기로 취소할 수 있어요.`, level: 'info' })
  }
  const locateTarget = (target: string) => {
    setLocate((l) => ({ target, n: (l?.n ?? 0) + 1 }))
    setShowBoard(false)
    if (step !== 'design') go('design')
  }
  const setPick = (x: number) => {
    const cur = gw.get()
    gw.patch({ notes: { ...cur.notes, 4: setNoteFields(cur.notes[4], [[NOTE.pick, pickText(x)]]) } })
    setMsg({ step: 'interpret', text: `x=${x}m를 가장 많이 처진 곳으로 골랐어요. 그 까닭을 적어요.`, level: 'ok' })
  }
  const setPlan = (p: Plan) => {
    setPlanState(p)
    gw.patch({ plan: writePlan4(gw.get().plan, p) })
  }
  const retrySave = () => { gw.retry(); setTick((t) => t + 1) }
  const runTest = () => {
    setShowBoard(false)
    setMsg({ step: 'test', text: '계산 중이에요… 모두 같은 통학버스·하중으로 실험해요.', level: 'info' })
    request(designRef.current, LAB_VEHICLE)
  }
  const submit = () => {
    if (gw.pending() && !gw.retry()) { setTick((t) => t + 1); return }
    finish()
  }

  const gaps: string[] = []
  if (!labRun) gaps.push('공동 실험 결과가 없어요.')
  else if (stale) gaps.push('설계를 바꾼 뒤 다시 실험하지 않았어요.')
  if (!rec.interpretation.trim()) gaps.push('결과 해석이 비어 있어요.')
  if (!plan.where.trim() || !plan.effect.trim()) gaps.push('바꿀 위치나 예상 효과가 비어 있어요.')

  const done: Record<L4Step, boolean> = {
    intro: !!(rec.lab || labRun),
    design: !!rec.lab,
    present: !!labRun,
    test: !!labRun,
    interpret: !!rec.interpretation.trim(),
    plan: !!(plan.where.trim() && plan.effect.trim()),
  }
  const writeTag = wm === 'sandbox' ? '임시 시연 · 저장 안 됨' : wm === 'readonly' ? '보기 전용' : `${group}모둠 · 자동 저장`
  const material3 = <section className={s.panel} aria-label="재료"><h3>재료</h3><MaterialMeter info={material} onPick={locateTarget} /></section>

  let stage: ReactNode
  let side: ReactNode
  let main: { text: string; onClick: () => void; disabled?: boolean }
  if (step === 'intro') {
    stage = (
      <>
        <div className={s.stageBar}>
          <strong>오늘의 시작 도면</strong>
          <span className={s.badge} data-tone={start.source === 'base' ? 'muted' : 'good'}>{SOURCE_LABEL[start.source]}</span>
        </div>
        <div className={s.stageBody}>
          <div className={s.intro}>
            <p className={s.hint} style={{ margin: 0 }}>
              {start.source === 'base' ? '불러올 설계가 없어 기본 도로에서 시작해요.' : `${SOURCE_LABEL[start.source]}에서 이어서 설계해요.`}
            </p>
            <div className={s.introThumb}>
              <DesignSvg design={design} memberColor={memberColor} roadColor={DEFAULT_ROAD} title={`${label} 시작 도면`} />
            </div>
          </div>
        </div>
      </>
    )
    side = (
      <>
        <section className={s.panel} aria-label="오늘의 규칙">
          <h3>오늘의 규칙</h3>
          <ul className={s.list}>
            <li>재료는 양쪽 옆면과 가로보를 합해 {fmtM(MATERIAL_LIMIT_M)}까지 써요.</li>
            <li>모든 모둠이 같은 <b>통학버스</b>·같은 하중·같은 그래프 배율로 실험해요.</li>
            <li>계산할 수 없거나 재료를 넘겨도 그대로 제출할 수 있어요. 까닭을 해석하는 것도 배움이에요.</li>
          </ul>
        </section>
        <section className={s.panel} aria-label="2차시에 정한 것">
          <h3>2차시에 정한 것</h3>
          {rec.problem.trim() ? <p>{rec.problem}</p> : <p className={s.hint}>문제 정의가 아직 없어요.</p>}
          {rec.criteria.length ? <ul className={s.list}>{rec.criteria.map((c, i) => <li key={`${i}-${c}`}>{c}</li>)}</ul> : null}
          {rec.vehicle ? <p className={s.hint}>5차시 목표 차량은 {VEHICLE_NAME[rec.vehicle]}예요. 오늘은 모두 통학버스로 실험해요.</p> : null}
        </section>
        <StartNotice start={start} />
        <LostNotice lost={lost} />
        <BackupBox backups={extras.backups ?? []} />
      </>
    )
    main = { text: '설계 시작', onClick: () => go('design') }
  } else if (step === 'design') {
    stage = (
      <Editor design={design} tools={TOOLS4} onEdit={onEdit} onUndo={onUndo} onRedo={onRedo} canUndo={hist.canUndo} canRedo={hist.canRedo}
        onReset={onReset} memberColor={memberColor} roadColor={DEFAULT_ROAD} selected={selected} onSelect={setSelected}
        moving={moving} overflow={material.overflow} focus={focus.ids} focusN={focus.n} locate={locate} label={`${label} 옆면 설계`} />
    )
    side = (
      <>
        {material3}
        <SelectionInfo design={design} selected={selected} onEdit={onEdit} onSelect={setSelected} />
        <DesignChecks design={design} onLocate={locateTarget} />
        {moving.length ? <Notice tone="bad">지난 실험에서 흔들린 곳을 빨간 점으로 보여 줘요(참고). 그 근처에 삼각형을 더해 보세요.</Notice> : null}
        <section className={s.panel} aria-label="설계 도움말">
          <h3>설계 도움말</h3>
          <ul className={s.list}>
            <li>삼각형은 힘을 받아도 모양이 잘 변하지 않아요.</li>
            <li>아래 도로 점과 도로 부재는 지울 수 없어요.</li>
            <li>길게 끌면 여러 칸을 한 번에 이어요.</li>
          </ul>
        </section>
      </>
    )
    main = { text: '발표 준비로', onClick: () => go('present') }
  } else if (step === 'present') {
    stage = <Viewer3D design={design} memberColor={memberColor} roadColor={DEFAULT_ROAD} vehicle={LAB_VEHICLE} onBack={() => go('design')} fail={props.viewerFail} label={`${label} 입체 보기`} />
    side = (
      <>
        <section className={s.panel} aria-label="발표 도움말">
          <h3>이렇게 소개해요</h3>
          <ol className={s.list}>
            <li>어떤 모양으로 만들었나요?</li>
            <li>왜 그 모양을 골랐나요?</li>
            <li>어디가 가장 많이 처질 것 같나요?</li>
          </ol>
        </section>
        <section className={s.panel} aria-label="3차시 전략">
          <h3>3차시 전략</h3>
          {rec.strategy.trim() ? <p>{rec.strategy}</p> : <p className={s.hint}>3차시 전략이 없어요. 모양과 까닭을 말로 소개해요.</p>}
          {rec.prediction.trim() ? <p className={s.hint}>3차시 예상: {rec.prediction}</p> : null}
        </section>
        {material3}
      </>
    )
    main = { text: '공동 실험으로', onClick: () => go('test') }
  } else if (step === 'test') {
    stage = showBoard ? (
      <Board lesson={4} groups={{ ...groups, [group]: rec }} mine={group} role={role} revealNumbers={reveal}
        onRevealNumbers={role === 'teacher' ? setReveal : undefined}
        barExtra={<button type="button" className={s.tool} onClick={() => setShowBoard(false)}>← 우리 다리</button>} />
    ) : (
      <Viewer3D design={design} memberColor={memberColor} roadColor={DEFAULT_ROAD} run={labRun} vehicle={LAB_VEHICLE} driveKey={driveKey}
        onBack={() => go('design')} fail={props.viewerFail} label={`${label} 공동 실험`}
        barExtra={<button type="button" className={s.tool} onClick={() => setShowBoard(true)}>모둠 비교판</button>} />
    )
    side = (
      <>
        <section className={s.panel} aria-label="실험 결과">
          <h3>실험 결과</h3>
          <div className={s.row}><StateBadge run={labRun} stale={stale} /></div>
          <dl className={s.kv} style={{ marginTop: 6 }}>
            <dt>차량</dt><dd>{VEHICLE_NAME[LAB_VEHICLE]} (모든 모둠 같음)</dd>
            <dt>조건</dt><dd>{fresh ? fresh.conditions : '같은 하중 · 같은 배율'}</dd>
            <dt>시도</dt><dd>{attempts}회</dd>
            {fresh ? <><dt>실험 ID</dt><dd>{fresh.id}</dd></> : null}
            {normal && reveal ? <><dt>최대 처짐</dt><dd>{fmtPeak(normal.peak)} · x={peaks.join(',')}m</dd></> : null}
          </dl>
          {runError ? <Notice tone="bad">계산하지 못했어요({runError}). 실험하기를 다시 눌러 주세요.</Notice> : null}
        </section>
        {normal ? (
          <section className={s.panel} aria-label="처짐 그래프">
            <h3>처짐 그래프</h3>
            <ProfileChart series={series} showNumbers={reveal} peaks={peaks} />
          </section>
        ) : null}
        {material3}
      </>
    )
    main = running ? { text: '계산 중…', onClick: () => undefined, disabled: true }
      : fresh ? { text: '해석하기', onClick: () => go('interpret') }
      : { text: '실험하기', onClick: runTest }
  } else if (step === 'interpret') {
    const why = !labRun ? '아직 실험 결과가 없어요. 공동 실험에서 실험하기를 눌러요.'
      : stale ? '설계가 바뀌었어요. 다시 실험하면 그래프가 보여요.'
      : '계산할 수 없는 결과도 배움이에요. 왜 계산할 수 없었는지 해석해요.'
    stage = (
      <>
        <div className={s.stageBar}>
          <strong>처짐 해석</strong>
          <StateBadge run={labRun} stale={stale} />
          {normal ? <span className={s.hint}>그래프에서 가장 아래로 내려간 곳을 눌러요</span> : null}
        </div>
        <div className={s.stageBody}>
          <div className={s.split}>
            <DesignSvg design={design} memberColor={memberColor} roadColor={DEFAULT_ROAD} pick={pick} picks={reveal ? peaks : undefined}
              marks={{ hot }} title={`${label} 옆면 도면${pick !== null ? `, 고른 곳 x=${pick}m` : ''}`} />
            {normal ? (
              <div className={s.chartFit}>
                <ProfileChart series={series} showNumbers={reveal} peaks={peaks} pick={pick} onPick={setPick} />
              </div>
            ) : <div className={s.center}><Notice tone={labRun && !stale ? 'warn' : 'info'}>{why}</Notice></div>}
          </div>
        </div>
      </>
    )
    side = (
      <>
        <section className={s.panel} aria-label="가장 많이 처진 곳">
          <h3>가장 많이 처진 곳</h3>
          {!normal ? <p className={s.hint}>정상 계산 결과가 있어야 고를 수 있어요.</p>
            : pick === null ? <p className={s.hint}>그래프에서 가장 아래로 내려간 곳을 눌러요.</p>
            : <p>우리가 고른 곳: <b>x={pick}m</b>{reveal ? (peaks.includes(pick) ? ' · 계산 결과와 같아요' : ` · 계산 결과는 x=${peaks.join(',')}m`) : ''}</p>}
        </section>
        <section className={s.panel} aria-label="결과 해석">
          <TextField id="l4-interpretation" label="결과 해석" rows={4}
            hint="어디가 많이 처졌나요? 왜 그럴까요? 계산할 수 없었다면 그 까닭을 적어요."
            placeholder="예: 가운데가 가장 많이 처졌어요. 가운데에 삼각형이 적어서 같아요."
            value={rec.interpretation} onChange={(v) => gw.patch({ interpretation: v })} />
        </section>
        <section className={s.panel} aria-label="구조대">
          <h3>구조대에게 묻기</h3>
          {rec.interpretation.trim().length >= 4 ? aid({ kind: 'coach', student: rec.interpretation })
            : <p className={s.hint}>해석을 네 글자 이상 적으면 구조대가 질문해 줘요.</p>}
        </section>
      </>
    )
    main = { text: '계획 세우기', onClick: () => go('plan') }
  } else {
    stage = (
      <>
        <div className={s.stageBar}>
          <strong>5차시 개선 계획</strong>
          {pick !== null ? <span className={s.badge} data-tone="warn">고른 곳 x={pick}m</span> : null}
        </div>
        <div className={s.stageBody}>
          <div className={s.intro}>
            <p className={s.hint} style={{ margin: 0, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
              {rec.interpretation.trim() ? `우리 해석: ${rec.interpretation.trim()}` : '해석을 아직 적지 않았어요. 해석·구조대 단계에서 적을 수 있어요.'}
            </p>
            <div className={s.introThumb}>
              <DesignSvg design={design} memberColor={memberColor} roadColor={DEFAULT_ROAD} pick={pick} picks={reveal ? peaks : undefined}
                title={`${label}: 바꿀 곳 계획`} />
            </div>
          </div>
        </div>
      </>
    )
    side = (
      <>
        <section className={s.panel} aria-label="개선 계획">
          <h3>5차시 개선 계획</h3>
          <TextField id="l4-where" label="바꿀 위치" rows={2} max={200} placeholder="예: 가운데 아래 x=6 근처"
            value={plan.where} onChange={(v) => setPlan({ ...plan, where: v })} />
          <TextField id="l4-effect" label="예상 효과" rows={2} max={200} placeholder="예: 삼각형을 더하면 가운데 처짐이 줄어들 것 같아요"
            value={plan.effect} onChange={(v) => setPlan({ ...plan, effect: v })} />
        </section>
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
  const shown: { text: string; level: Level } = saveError
    ? { text: `저장하지 못했어요. 내용은 화면에 남아 있어요. 다시 저장을 눌러 주세요. (${saveError})`, level: 'warn' }
    : step === 'test' && runError ? { text: '계산하지 못했어요. 실험하기를 다시 눌러 주세요.', level: 'warn' }
    : msg && msg.step === step ? msg
    : step === 'test' && fresh ? runMessage(fresh)
    : step === 'test' && stale ? { text: '설계가 바뀌었어요. 실험하기를 눌러 다시 실험해요.', level: 'info' }
    : { text: DEFAULT_MSG[step], level: 'info' }
  const wide = step === 'test' && showBoard

  return (
    <div className={s.root} data-lesson="4" data-step={step} data-write={wm}>
      <StepTabs steps={L4_STEPS} current={step} done={(x) => done[x]} onPick={go} extra={writeTag} />
      <div className={s.main} data-wide={wide ? '1' : '0'}>
        <div className={s.stage}>{stage}</div>
        {wide ? null : <aside className={s.side} aria-label="활동 도움말">{side}</aside>}
      </div>
      <div className={s.bar}>
        <p className={s.msg} data-level={shown.level} aria-live="polite">{shown.text}</p>
        {saveError ? <button type="button" className="warn" onClick={retrySave}>다시 저장</button> : null}
        <button type="button" className={`primary ${s.mainBtn}`} onClick={main.onClick} disabled={main.disabled} data-main="1">{main.text}</button>
      </div>
    </div>
  )
}
