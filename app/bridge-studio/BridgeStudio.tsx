'use client'

import { useMemo } from 'react'
import type { Record6 } from '../shared/contract'
import { Board, BOARD_GROUPS } from './Board'
import { Drive5 } from './Drive5'
import { L4_STEPS, L5_STEPS, phaseSteps, writeModeOf, type StudioProps } from './flow'
import { Lab4 } from './Lab4'
import { withDefaults } from './model'
import { Notice, StepTabs, useControlled } from './ui'
import s from './studio.module.css'

/**
 * 4차시 BRIDGE LAB · 5차시 DRAW & DRIVE 진입점. 호스트 ToolSlot이 lesson 4·5에서 ToolProps를 그대로 넘긴다.
 * - 기록은 한 번만 기본값으로 채워(withDefaults) 넘기고, 손상 판단용 원본(raw)은 따로 넘긴다.
 * - 수업 중 교사(class + teacher)는 쓰기 없는 모둠 비교판과 단계 신호만 본다.
 * - 모둠·차시·모드·역할이 바뀌면 화면을 새로 만들어 다른 기록이 섞이지 않게 한다.
 */
export function BridgeStudio(props: StudioProps) {
  const record = useMemo(() => withDefaults(props.record).record, [props.record])
  const { lesson, role, mode, group } = props
  if (lesson !== 4 && lesson !== 5) {
    return (
      <div className={s.root} data-lesson={lesson}>
        <Notice tone="info"><p>교량 실습실은 4·5차시 화면이에요.</p></Notice>
      </div>
    )
  }
  if (writeModeOf(role, mode) === 'readonly') return <TeacherBoard {...props} lesson={lesson} />
  const child: StudioProps = { ...props, record, raw: props.raw ?? props.record }
  const key = `${group}-${lesson}-${mode}-${role}`
  return lesson === 4 ? <Lab4 key={key} {...child} /> : <Drive5 key={key} {...child} />
}
export default BridgeStudio

const submitted = (r: Record6 | undefined, lesson: 4 | 5) => {
  const done: unknown = r?.completed
  return Array.isArray(done) && done.includes(lesson)
}

/** 수업 중 교사 화면: 8모둠 비교판(수치 공개 선택) + 호스트 단계 ID로 신호 보내기. 기록은 쓰지 않는다. */
function TeacherBoard(props: StudioProps & { lesson: 4 | 5 }) {
  const { lesson, phase, setPhase, groups } = props
  const [reveal, setReveal] = useControlled(props.revealNumbers, props.onRevealNumbers, false)
  const steps = useMemo(() => phaseSteps(lesson === 4 ? L4_STEPS : L5_STEPS), [lesson])
  const idx = steps.findIndex((d) => d.phase === phase)
  const current = steps[Math.max(0, idx)]
  const next = idx < 0 ? steps[0] : steps[idx + 1]
  const count = BOARD_GROUPS.filter((g) => submitted(groups[g], lesson)).length
  const where = idx < 0 ? '아직 단계 신호를 보내지 않았어요' : `지금 신호: ${current.label} ${current.min}분${next ? '' : ' · 마지막 단계예요'}`
  return (
    <div className={s.root} data-lesson={lesson} data-step={idx < 0 ? 'none' : current.id} data-write="readonly" data-teacher="1">
      <StepTabs steps={steps} current={current.id} done={(id) => steps.findIndex((d) => d.id === id) < idx}
        onPick={(id) => setPhase(id)} extra="교사 화면 · 단계를 누르면 모든 모둠에 신호가 가요" />
      <div className={s.main} data-wide="1">
        <div className={s.stage}>
          <Board lesson={lesson} groups={groups} role="teacher" revealNumbers={reveal} onRevealNumbers={setReveal} />
        </div>
      </div>
      <div className={s.bar}>
        <p className={s.msg} data-level="info" role="status">{where} · 제출 {count}/{BOARD_GROUPS.length}모둠</p>
        {next ? (
          <button type="button" className={`primary ${s.mainBtn}`} data-main="1" onClick={() => setPhase(next.phase)}>
            {idx < 0 ? '첫 단계 신호' : '다음 단계 신호'} ▶ {next.label}
          </button>
        ) : null}
      </div>
    </div>
  )
}

export { Lab4 } from './Lab4'
export { Drive5 } from './Drive5'
export { Editor, type EditorProps, type Tool } from './Editor'
export { Viewer3D, type ViewerProps } from './Viewer3D'
export { Board, type BoardProps } from './Board'
export { DesignSvg } from './DesignSvg'
export { CompareStage, compareData } from './Compare'
export { localRun, solve } from './solver'
export { buildBridge, verifyBridge } from './geometry3d'
export { lostBackups, materialInfo, withDefaults } from './model'
export { readExtras, writeModeOf, type StudioExtras, type StudioHostProps, type StudioProps } from './flow'
