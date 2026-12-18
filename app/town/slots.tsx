'use client'

import type { AidProps, ToolProps } from '../shared/contract'
import DrivePanel from '../drive/DrivePanel'

/**
 * 임시 슬롯: 인애(LessonPanel)·동녘(RescuePanel) 모듈이 같은 작업본에 들어오면
 * 이 파일에서만 import로 교체한다. 5차시는 서연의 DrivePanel을 직접 연결한다.
 * 임시 슬롯에는 완료 처리 버튼을 두지 않는다.
 */
export function ToolSlot(props: ToolProps) {
  if (props.lesson === 5) return <DrivePanel {...props} />
  return <LessonSlot {...props} />
}

export function LessonSlot(props: ToolProps) {
  return (
    <div role="status" className="card">
      {props.lesson}차시 활동 모듈이 아직 연결되지 않았어요. 모듈이 들어오면 이 자리에 표시돼요.
    </div>
  )
}

export function RescueSlot(props: Pick<AidProps, 'kind'> & Partial<AidProps>) {
  return (
    <div role="status" className="card">
      구조대 모듈이 아직 연결되지 않았어요. ({props.kind})
    </div>
  )
}
