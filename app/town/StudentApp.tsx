'use client'

import { ReactNode, useCallback, useMemo, useState } from 'react'
import type { AidProps, Decision, Interview, Lesson, Record6, ToolProps } from '../shared/contract'
import { run } from '../shared/engine'
import { VEHICLE_LABEL } from '../shared/config'
import type { Mode } from '../shared/store'
import BridgeSvg, { runSummary } from '../drive/BridgeSvg'
import { LESSONS, LESSON_IDS, linkTexts, parsePhase, phaseName, progressOf } from './config'
import { useClassState, useGroupEntry } from './hooks'
import Shell, { SignalBar } from './Shell'
import { RescueSlot, ToolSlot } from './slots'
import Village from './Village'

type Props = {
  mode: Mode
  cls: string
  group: number
  /** 학생 기록 쓰기를 막는 미리보기. */
  readOnly?: boolean
  openAll?: boolean
  onExit?: () => void
  /** 가이드 시연 등에서 마을 위에 얹을 내용. */
  overlay?: ReactNode
  highlight?: Lesson | null
  onLessonChange?: (n: Lesson | null) => void
  banner?: ReactNode
  extra?: ReactNode
  groupsView?: Partial<Record<number, Record6>>
  toolMode?: ToolProps['mode']
}

export default function StudentApp({ mode, cls, group, readOnly, openAll, onExit, overlay, highlight, onLessonChange, banner, extra, groupsView, toolMode }: Props) {
  const { entry, record, patch, finish, celebrate, save, update, ready } = useGroupEntry(mode, cls, group, readOnly)
  const klass = useClassState(mode, cls, readOnly)
  const [view, setViewRaw] = useState<Lesson | null>(null)
  const [bridge, setBridge] = useState<null | 'top' | 'bottom'>(null)
  const [localPhase, setLocalPhase] = useState('')
  const open = useMemo<Lesson[]>(() => (openAll || mode !== 'class' ? LESSON_IDS : klass.state.open), [openAll, mode, klass.state.open])
  const phase = mode === 'class' ? klass.state.phase : (klass.state.phase || localPhase)
  const { done, bridges } = progressOf(record)

  const setView = useCallback((n: Lesson | null) => { setViewRaw(n); onLessonChange?.(n) }, [onLessonChange])

  // 저장소의 최신 기록에 이어 붙인다(연속 호출 유실 방지). 직전 항목과 같으면 중복으로 보고 건너뛴다.
  const addDecision = useCallback((d: Decision) => {
    update(e => {
      const last = e.record.decisions[e.record.decisions.length - 1]
      return last && JSON.stringify(last) === JSON.stringify(d) ? e : { ...e, record: { ...e.record, decisions: [...e.record.decisions, d] } }
    })
  }, [update])
  const addInterview = useCallback((v: Interview) => {
    update(e => {
      const last = e.record.interviews[e.record.interviews.length - 1]
      return last && JSON.stringify(last) === JSON.stringify(v) ? e : { ...e, record: { ...e.record, interviews: [...e.record.interviews, v] } }
    })
  }, [update])

  const aid: ToolProps['aid'] = p => {
    // 체험판 안내(tour)는 체험·시연 모드에서만 연다. 실제 수업에서는 수업 모듈의 '지금 할 일' 카드가 대신한다.
    if (p.kind === 'tour' && mode === 'class') return null
    const props: AidProps = { kind: p.kind, resident: p.resident, student: p.student, lesson: (view ?? 1) as Lesson, group, record, onDecision: addDecision, onInterview: addInterview, placement: 'inline' }
    return <RescueSlot {...props} />
  }

  const toolProps: ToolProps | null = view ? {
    lesson: view, role: 'student', mode: toolMode ?? (mode === 'class' ? 'class' : mode), group, record,
    groups: { [group]: record, ...(groupsView ?? {}) }, patch, finish: () => { finish(view); setView(null) }, home: () => setView(null),
    aid, run, links: linkTexts, phase,
    setPhase: s => { if (mode !== 'class') setLocalPhase(s) },
  } : null

  const help = klass.state.followups[String(group)]
  // 교사 진행 신호가 다른 차시를 가리키면 마을·다른 차시 화면 위에 알려 준다. 이동은 학생이 고른다.
  const signal = parsePhase(phase)
  const signalBar = signal && signal.lesson !== view && open.includes(signal.lesson) ? (
    <SignalBar>
      선생님 안내: 「{phaseName(phase)}」
      <button className="primary" onClick={() => setView(signal.lesson)}>{signal.lesson}차시로 가기</button>
    </SignalBar>
  ) : null
  const helpPanel = (
    <div>
      <h3>도움이 필요하면 알려요</h3>
      {klass.state.help[String(group)]
        ? <p role="status">선생님께 도움 신호를 보냈어요.</p>
        : <button className="primary" onClick={() => klass.update(c => ({ ...c, help: { ...c.help, [String(group)]: { at: Date.now(), text: view ? `${view}차시 도움 요청` : '마을에서 도움 요청' } } }))}>선생님 부르기</button>}
      {help && <p className="card">선생님 질문: {help}</p>}
    </div>
  )

  // 상단 다리 = 4차시(정상 실험 쌍 → 실패한 마지막 시도 쌍 → 최신 도면), 하단 다리 = 5차시(최종 → 최초 → 작업 도면). 도면과 결과는 항상 같은 쌍으로 보여 준다.
  const topRun = record.labRun ?? record.labTry
  const bottomRun = record.last ?? record.first
  const bridgeDesign = bridge === 'top' ? (record.lab ?? topRun?.design ?? record.labDraft) : (bottomRun?.design ?? record.draft)
  const bridgeRun = bridge === 'top' ? topRun : bottomRun

  return (
    <Shell
      title={view ? `${view}차시 · ${LESSONS[view - 1].place}` : '다시 잇는 우리 마을'}
      save={save} done={done} bridges={bridges}
      // 1·2·3·4·6차시 모듈은 저장을 마친 뒤 나가는 자체 '마을로' 버튼이 있어 겉 버튼을 숨긴다(중복·미저장 이탈 방지).
      onHome={!view ? onExit : view === 5 ? () => setView(null) : undefined}
      help={helpPanel} extra={extra} banner={banner || signalBar ? <>{banner}{signalBar}</> : undefined}
      status={view ? `${view}차시 활동 중 · 단계 이동은 화면 안의 버튼으로 · 차시 ${done}/6 · 다리 ${bridges}/2` : undefined}
      prev={{ label: '이전', disabled: true }}
      next={{ label: '다음', disabled: true }}
    >
      {toolProps ? (
        <div style={{ height: '100%', minHeight: 0, overflow: 'auto' }}>
          {/* 모둠·차시가 바뀌면 이전 모둠 기록이 남은 채로 수업 모듈이 초기화되지 않도록, 새 기록을 읽은 뒤에 새로 연다. */}
          {ready ? <ToolSlot key={`${group}:${view}`} {...toolProps} /> : <p role="status">기록을 불러오는 중…</p>}
        </div>
      ) : (
        <Village record={record} open={open} celebrated={entry.celebrated} onCelebrated={readOnly ? undefined : celebrate}
          onOpenLesson={setView} onOpenBridge={setBridge} highlight={highlight} overlay={overlay} />
      )}
      {bridge && (
        <div role="dialog" aria-label="교량 보기" style={{ position: 'absolute', inset: 12, zIndex: 30, display: 'grid', gridTemplateRows: 'auto 1fr auto', gap: 8 }} className="card">
          <strong>{bridge === 'top' ? '상단 다리 · 4차시 제출' : '하단 다리 · 5차시 제출'}{bridgeDesign?.color ? '' : ''}</strong>
          <div style={{ minHeight: 0 }}>
            {bridgeDesign ? <BridgeSvg design={bridgeDesign} view="front" color={bridgeDesign.color} label="학생이 설계한 교량" deflection={bridgeRun?.peak ? { profile: bridgeRun.profile, scale: 1.2 / bridgeRun.peak } : undefined} /> : <p>저장된 설계가 없어요.</p>}
          </div>
          <div>
            <div>{bridgeRun ? `${VEHICLE_LABEL[bridgeRun.vehicle]} 기준 · ` : ''}{runSummary(bridgeRun)}</div>
            <div style={{ color: 'var(--muted)', fontSize: '0.9em' }}>제출됨 · 통과 판정은 기준 보정 전이라 하지 않아요(비교 전용).</div>
            <button onClick={() => setBridge(null)}>닫기</button>
          </div>
        </div>
      )}
    </Shell>
  )
}
