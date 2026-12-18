import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Fetcher } from '../inquiry-hub/api'
import { AID_LIMIT_MS, createAidGuard } from './aidFetch'

const call = (g: ReturnType<typeof createAidGuard>, signal: AbortSignal = new AbortController().signal) =>
  g.fetcher('/api/rescue', { method: 'POST', headers: {}, body: '{}', signal })
const settle = (p: Promise<unknown>) => p.then(() => 'ok', () => 'cut')
const pendingOf = (g: ReturnType<typeof createAidGuard>) => { let n = -1; g.subscribe(v => { n = v })(); return n }
/** 응답이 오지 않다가 취소 신호를 받으면 실패하는 가짜 서버(fetch처럼 이미 취소된 신호도 바로 실패한다). */
const hanging: Fetcher = (_url, init) => new Promise((_ok, fail) => {
  const cut = () => fail(new Error('aborted'))
  if (init.signal.aborted) cut()
  else init.signal.addEventListener('abort', cut, { once: true })
})

describe('질문 도우미 대기(createAidGuard)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('응답이 없으면 8초 안에 끊어 카드로 넘어가게 한다', async () => {
    expect(AID_LIMIT_MS).toBeLessThan(8000)
    const g = createAidGuard(hanging)
    const out = settle(call(g))
    await vi.advanceTimersByTimeAsync(AID_LIMIT_MS - 1)
    expect(pendingOf(g)).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await out).toBe('cut')
    expect(pendingOf(g)).toBe(0)
  })

  it('"질문 카드로 계속"을 누르면 기다리지 않고 바로 끊는다', async () => {
    const g = createAidGuard(hanging)
    const out = settle(call(g))
    expect(pendingOf(g)).toBe(1)
    g.skip()
    expect(await out).toBe('cut')
    expect(pendingOf(g)).toBe(0)
  })

  it('새 요청이나 화면 전환으로 앞 요청이 취소되면 같이 정리된다', async () => {
    const g = createAidGuard(hanging)
    const first = new AbortController()
    const out = settle(call(g, first.signal))
    first.abort()
    expect(await out).toBe('cut')
    expect(pendingOf(g)).toBe(0)
    const already = new AbortController()
    already.abort()
    expect(await settle(call(g, already.signal))).toBe('cut')
    expect(pendingOf(g)).toBe(0)
  })

  it('정상 응답은 그대로 전하고, 본문을 다 읽으면 대기가 끝난다', async () => {
    const ok: Fetcher = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, text: '질문' }) })
    const g = createAidGuard(ok)
    const res = await call(g)
    expect(res.ok).toBe(true)
    expect(pendingOf(g)).toBe(1)
    expect(await res.json()).toEqual({ ok: true, text: '질문' })
    expect(pendingOf(g)).toBe(0)
  })
})
