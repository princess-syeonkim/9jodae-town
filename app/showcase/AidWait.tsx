'use client'

import { useEffect, useState } from 'react'
import type { AidGuard } from './aidFetch'
import s from './showcase.module.css'

const SHOW_AFTER_MS = 1200

/** 질문 도우미가 느릴 때만 나타난다. 기다리지 않고 지금 보이는 질문 카드로 계속할 수 있게 한다. */
export default function AidWait({ guard }: { guard: AidGuard }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const off = guard.subscribe(pending => {
      clearTimeout(timer)
      if (pending === 0) setSlow(false)
      else timer = setTimeout(() => setSlow(true), SHOW_AFTER_MS)
    })
    return () => { clearTimeout(timer); off() }
  }, [guard])
  if (!slow) return null
  return (
    <div className={s.aidWait} role="status">
      <span>질문을 준비하고 있어요. 오래 걸리면 준비된 질문 카드로 이어 가요.</span>
      <button type="button" className={s.primary} onClick={() => guard.skip()}>질문 카드로 계속</button>
    </div>
  )
}
