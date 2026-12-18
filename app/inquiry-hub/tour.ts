// tour 안내의 진행 상태. RescuePanel에는 일시정지·드래그 개념이 없어 호스트가 이 상태기계로 새 안내를 허용할지 판단한다.
import { createRequestGate, type GateToken } from '../rescue/gate'

export type TourState = { step: number; paused: boolean; collapsed: boolean; dragging: boolean; screen: string }

export function createTourController(total: number, screen = 'town') {
  const gate = createRequestGate()
  const s: TourState = { step: 0, paused: false, collapsed: false, dragging: false, screen }
  const canAnnounce = () => !s.paused && !s.dragging
  return {
    state: () => ({ ...s }),
    pause: () => { s.paused = true },
    resume: () => { s.paused = false },
    collapse: () => { s.collapsed = true },
    expand: () => { s.collapsed = false },
    dragStart: () => { s.dragging = true },
    dragEnd: () => { s.dragging = false },
    canAnnounce,
    // 새 안내를 요청한다. 정지·드래그 중이면 null, 아니면 응답을 받을 토큰을 준다(접힌 상태에서도 단계는 유지).
    request(): GateToken | null {
      if (!canAnnounce() || s.step >= total) return null
      return gate.begin(`${s.screen}:${s.step}`)
    },
    // 응답이 도착했을 때 아직 유효한 경우에만 단계를 올린다.
    accept(t: GateToken): boolean {
      if (!gate.isCurrent(t)) return false
      s.step += 1
      return true
    },
    // 화면이 바뀌면 진행 중이던 응답을 취소한다.
    changeScreen(next: string) { gate.cancel(); s.screen = next },
  }
}
