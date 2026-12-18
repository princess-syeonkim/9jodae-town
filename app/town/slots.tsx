'use client'

import type { AidProps, ToolProps } from '../shared/contract'
import DrivePanel from '../drive/DrivePanel'
import LessonPanel from '../lessons/LessonPanel'
import RescuePanel from '../rescue/RescuePanel'

/**
 * 통합 슬롯: 마을·교사 화면은 이 파일만 거쳐 수업 모듈과 구조대를 부른다.
 * - 1·2·3·4·6차시: 인애 LessonPanel (학생·교사 화면 공용, role로 구분)
 * - 5차시: 서연 DrivePanel
 * - 구조대: 동녘 RescuePanel (AidProps)
 */
export function ToolSlot(props: ToolProps) {
  if (props.lesson === 5) return <DrivePanel {...props} />
  return <LessonPanel {...props} />
}

export function RescueSlot(props: AidProps) {
  return <RescuePanel {...props} />
}
