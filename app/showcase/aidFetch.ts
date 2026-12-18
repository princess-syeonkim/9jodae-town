import type { Fetcher } from '../inquiry-hub/api'

/** 질문 도우미 요청을 기다리는 최대 시간. 카드로 바꾸는 시간까지 합쳐 8초를 넘기지 않도록 InquiryHub 기본(10초)보다 짧게 둔다. */
export const AID_LIMIT_MS = 7500

export type AidGuard = {
  fetcher: Fetcher
  /** 기다리지 않고 지금 보이는 질문 카드로 계속한다. 진행 중인 요청을 끊으면 InquiryHub가 같은 카드로 대체한다. */
  skip: () => void
  /** 진행 중인 요청 수를 알려 준다. 구독하는 즉시 현재 값을 한 번 보낸다. */
  subscribe: (fn: (pending: number) => void) => () => void
}

const direct: Fetcher = (url, init) => fetch(url, init)

/**
 * InquiryAid의 `fetcher`로 꽂아 쓴다. 요청마다 제한 시간과 건너뛰기를 붙이고,
 * 먼저 보낸 요청이 취소되면(새 요청·화면 전환) 같이 정리한다.
 */
export function createAidGuard(base: Fetcher = direct, limitMs: number = AID_LIMIT_MS): AidGuard {
  const open = new Set<() => void>()
  const watchers = new Set<(pending: number) => void>()
  const emit = () => watchers.forEach(fn => fn(open.size))

  const fetcher: Fetcher = (url, init) => {
    const own = new AbortController()
    let over = false
    const stop = () => { own.abort(); end() }
    const end = () => {
      if (over) return
      over = true
      clearTimeout(timer)
      init.signal.removeEventListener('abort', stop)
      open.delete(stop)
      emit()
    }
    const timer = setTimeout(stop, limitMs)
    open.add(stop)
    emit()
    if (init.signal.aborted) stop()
    else init.signal.addEventListener('abort', stop, { once: true })
    return base(url, { ...init, signal: own.signal }).then(
      res => ({ ok: res.ok, status: res.status, json: () => res.json().finally(end) }),
      err => { end(); throw err },
    )
  }

  return {
    fetcher,
    skip: () => [...open].forEach(stop => stop()),
    subscribe: fn => { watchers.add(fn); fn(open.size); return () => { watchers.delete(fn) } },
  }
}
