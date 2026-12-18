import { describe, expect, it } from 'vitest'
import type { Design, Run, Vehicle } from '../shared/contract'
import { run as engineRun } from '../shared/engine'
import { warren } from '../shared/fixtures'
import { cloneDesign } from './model'
import { createRunner, runKey, type RunFn, type RunnerState, type Scheduler } from './runner'

/** 손으로 넘기는 스케줄러: flush 전에는 계산하지 않아 '계산 중' 상태와 취소를 확인할 수 있다. */
function manual() {
  let queue: (() => void)[] = []
  const schedule: Scheduler = (fn) => {
    queue.push(fn)
    return () => { queue = queue.filter((f) => f !== fn) }
  }
  return {
    schedule,
    flush() { const fs = queue; queue = []; for (const f of fs) f() },
    size: () => queue.length,
  }
}
const settle = () => new Promise<void>((r) => setTimeout(r, 0))

function harness(fn: RunFn) {
  const states: RunnerState[] = []
  const s = manual()
  const runner = createRunner(fn, (st) => states.push(st), s.schedule)
  return { states, runner, flush: s.flush, size: s.size }
}

/** 응답 시점을 테스트가 정하는 비동기 계산. */
function deferredFn() {
  const waits: { d: Design; v: Vehicle; resolve: (r: Run) => void; reject: (e: Error) => void }[] = []
  const fn: RunFn = (d, v) => new Promise<Run>((resolve, reject) => { waits.push({ d, v, resolve, reject }) })
  return { fn, waits }
}

const moved = () => {
  const d = warren()
  const n = d.nodes.find((p) => p.id === 'n5_3')
  if (!n) throw new Error('fixture changed')
  n.y = 4
  return d
}

describe('runKey: 다시 계산할 때만 바뀐다', () => {
  it('색은 키에 들어가지 않고, 점 이동·차량 변경은 들어간다', () => {
    const d = warren()
    expect(runKey({ ...cloneDesign(d), color: '#22675b' }, 'bus')).toBe(runKey(d, 'bus'))
    expect(runKey(moved(), 'bus')).not.toBe(runKey(d, 'bus'))
    expect(runKey(d, 'truck')).not.toBe(runKey(d, 'bus'))
  })
})

describe('createRunner', () => {
  it('먼저 계산 중을 알리고 다음 틱에 계산한다(편집 화면이 멈추지 않는다)', async () => {
    let calls = 0
    const h = harness((d, v) => { calls++; return engineRun(d, v) })
    h.runner.request(warren(), 'bus')
    expect(h.states.map((s) => s.status)).toEqual(['running'])
    expect(calls).toBe(0)
    h.flush()
    await settle()
    expect(h.states.map((s) => s.status)).toEqual(['running', 'done'])
    const last = h.states[1]
    expect(last.status === 'done' && !last.cached && last.run.outcome === 'compare').toBe(true)
  })

  it('같은 구조·차량은 캐시를 쓰고 색 변경·회전은 다시 계산하지 않는다', async () => {
    let calls = 0
    const h = harness((d, v) => { calls++; return engineRun(d, v) })
    h.runner.request(warren(), 'bus')
    h.flush()
    await settle()
    h.runner.request({ ...warren(), color: '#d9952b' }, 'bus')
    expect(calls).toBe(1)
    expect(h.size()).toBe(0)
    const hit = h.states[h.states.length - 1]
    expect(hit.status === 'done' && hit.cached).toBe(true)
  })

  it('계산 중에 설계를 바꿔도 요청 시점의 사본으로 계산한다', async () => {
    const seen: Design[] = []
    const h = harness((d, v) => { seen.push(d); return engineRun(d, v) })
    const d = warren()
    h.runner.request(d, 'bus')
    d.edges.pop()
    d.nodes[0].x = 99
    h.flush()
    await settle()
    expect(seen[0].edges.length).toBe(warren().edges.length)
    expect(seen[0].nodes[0].x).toBe(0)
  })

  it('늦게 도착한 이전 응답은 화면에 내보내지 않지만 캐시에는 남긴다', async () => {
    const { fn, waits } = deferredFn()
    const h = harness(fn)
    const a = warren(), b = moved()
    h.runner.request(a, 'bus')
    h.flush()
    h.runner.request(b, 'bus')
    h.flush()
    expect(waits.length).toBe(2)
    waits[1].resolve(engineRun(b, 'bus'))
    await settle()
    waits[0].resolve(engineRun(a, 'bus'))
    await settle()
    const done = h.states.filter((s) => s.status === 'done')
    expect(done.length).toBe(1)
    expect(done[0].status === 'done' && done[0].key).toBe(runKey(b, 'bus'))
    expect(h.runner.peek(a, 'bus')?.id).toBe(engineRun(a, 'bus').id)
  })

  it('invalidate는 예약된 계산을 취소하고 대기 상태로 돌린다', () => {
    let calls = 0
    const h = harness((d, v) => { calls++; return engineRun(d, v) })
    h.runner.request(warren(), 'bus')
    h.runner.invalidate()
    h.flush()
    expect(calls).toBe(0)
    expect(h.states.map((s) => s.status)).toEqual(['running', 'idle'])
  })

  it('계산이 실패하면 오류를 알리고, 같은 요청을 다시 하면 새로 계산한다', async () => {
    let fail = true
    const h = harness((d, v) => {
      if (fail) throw new Error('엔진 응답 없음')
      return engineRun(d, v)
    })
    h.runner.request(warren(), 'bus')
    h.flush()
    await settle()
    const err = h.states[h.states.length - 1]
    expect(err.status === 'error' && err.message).toBe('엔진 응답 없음')
    fail = false
    h.runner.request(warren(), 'bus')
    h.flush()
    await settle()
    const ok = h.states[h.states.length - 1]
    expect(ok.status === 'done' && !ok.cached).toBe(true)
  })

  it('비동기 거절과 형식이 틀린 응답도 오류로 바꾼다', async () => {
    const { fn, waits } = deferredFn()
    const h = harness(fn)
    h.runner.request(warren(), 'bus')
    h.flush()
    waits[0].reject(new Error('timeout'))
    await settle()
    expect(h.states[h.states.length - 1]).toMatchObject({ status: 'error', message: 'timeout' })

    const bad = harness((d, v) => {
      const r = engineRun(d, v)
      Reflect.deleteProperty(r, 'profile')
      return Promise.resolve(r)
    })
    bad.runner.request(warren(), 'bus')
    bad.flush()
    await settle()
    expect(bad.states[bad.states.length - 1]).toMatchObject({ status: 'error', message: '계산 결과 형식이 올바르지 않아요' })
  })

  it('정리(dispose) 뒤에는 아무것도 내보내지 않는다', async () => {
    const { fn, waits } = deferredFn()
    const h = harness(fn)
    h.runner.request(warren(), 'bus')
    h.flush()
    h.runner.dispose()
    waits[0].resolve(engineRun(warren(), 'bus'))
    await settle()
    expect(h.states.map((s) => s.status)).toEqual(['running'])
  })
})
