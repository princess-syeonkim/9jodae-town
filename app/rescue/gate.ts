// 학생이 다른 모둠·역할로 전환했을 때 늦게 도착한 응답을 버리기 위한 게이트.
export type GateToken = { seq: number; scope: string; signal: AbortSignal }

export function createRequestGate() {
  let seq = 0
  let scope = ''
  let ctl: AbortController | null = null
  return {
    begin(nextScope: string): GateToken {
      ctl?.abort()
      ctl = new AbortController()
      seq += 1
      scope = nextScope
      return { seq, scope: nextScope, signal: ctl.signal }
    },
    isCurrent(t: GateToken) {
      return t.seq === seq && t.scope === scope && !t.signal.aborted
    },
    cancel() {
      ctl?.abort()
      seq += 1
    },
  }
}
