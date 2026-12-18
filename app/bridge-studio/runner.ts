import type { Design, Run, Vehicle } from '../shared/contract'
import { designHash } from '../shared/engine'
import { cloneDesign, cloneRun, isRunShape } from './model'

/** 호스트가 넘기는 계산 함수. 지금은 동기(props.run)지만 비동기 응답도 받는다. */
export type RunFn = (d: Design, v: Vehicle) => Run | Promise<Run>

export type RunnerState =
  | { status: 'idle' }
  | { status: 'running'; key: string; vehicle: Vehicle }
  | { status: 'done'; key: string; vehicle: Vehicle; run: Run; cached: boolean }
  | { status: 'error'; key: string; vehicle: Vehicle; message: string }

/** 캐시 키: 모델·차량·구조(점·부재·가로 연결)만. 색·시점·이름은 넣지 않아 회전·색 변경은 다시 계산하지 않는다. */
export const runKey = (d: Design, v: Vehicle) => designHash(d, v)

export type Scheduler = (fn: () => void) => () => void
const nextTick: Scheduler = (fn) => {
  const t = setTimeout(fn, 0)
  return () => clearTimeout(t)
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

export type Runner = {
  /** 계산을 요청한다. 먼저 'running'을 알려 화면이 멈추지 않게 하고, 다음 틱에 계산한다. */
  request(design: Design, vehicle: Vehicle): number
  /** 편집 등으로 이전 요청을 무효화한다. 늦게 도착한 응답은 버린다. */
  invalidate(): void
  dispose(): void
  peek(design: Design, vehicle: Vehicle): Run | null
}

export function createRunner(fn: RunFn, onState: (s: RunnerState) => void, schedule: Scheduler = nextTick): Runner {
  const cache = new Map<string, Run>()
  let token = 0
  let cancel: (() => void) | null = null
  let disposed = false
  const emit = (t: number, s: RunnerState) => { if (!disposed && t === token) onState(s) }
  const stop = () => { cancel?.(); cancel = null }

  return {
    request(design, vehicle) {
      const key = runKey(design, vehicle)
      const t = ++token
      stop()
      const hit = cache.get(key)
      if (hit) { emit(t, { status: 'done', key, vehicle, run: cloneRun(hit), cached: true }); return t }
      emit(t, { status: 'running', key, vehicle })
      const snapshot = cloneDesign(design)
      cancel = schedule(() => {
        cancel = null
        let out: Run | Promise<Run>
        try { out = fn(snapshot, vehicle) } catch (e) { emit(t, { status: 'error', key, vehicle, message: messageOf(e) }); return }
        Promise.resolve(out).then(
          (r) => {
            if (!isRunShape(r)) { emit(t, { status: 'error', key, vehicle, message: '계산 결과 형식이 올바르지 않아요' }); return }
            cache.set(key, cloneRun(r))
            emit(t, { status: 'done', key, vehicle, run: cloneRun(r), cached: false })
          },
          (e: unknown) => emit(t, { status: 'error', key, vehicle, message: messageOf(e) }),
        )
      })
      return t
    },
    invalidate() {
      token++
      stop()
      if (!disposed) onState({ status: 'idle' })
    },
    dispose() {
      disposed = true
      token++
      stop()
    },
    peek(design, vehicle) {
      const hit = cache.get(runKey(design, vehicle))
      return hit ? cloneRun(hit) : null
    },
  }
}
