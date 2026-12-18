'use client'

import type { AidProps, ToolProps } from '../shared/contract'

/** 임시 슬롯: 인애·동녘 모듈이 작업본에 들어오면 이 파일에서만 교체한다. */
export function LessonSlot(props: ToolProps) {
  return (
    <div role="status">
      {props.lesson}차시 활동 모듈 연결 대기 중입니다.
    </div>
  )
}

export function RescueSlot(props: AidProps) {
  return (
    <div role="status">
      구조대 모듈 연결 대기 중입니다. ({props.kind})
    </div>
  )
}
