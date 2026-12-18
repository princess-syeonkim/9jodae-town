'use client'

import type { ReactNode } from 'react'
import type { AidProps, ToolProps } from '../shared/contract'
import s from './lessons.module.css'

type Props = {
  p: ToolProps
  kind: AidProps['kind']
  resident?: AidProps['resident']
  student: string
  /** aid가 연결되지 않았을 때 보여 줄 질문 카드 */
  fallback: ReactNode
  title: string
}

/** 주입받은 aid만 쓴다. 미연결·오류면 질문 카드로 대신한다. */
export default function Aid({ p, kind, resident, student, fallback, title }: Props) {
  let node: ReactNode = null
  try {
    node = typeof p.aid === 'function' ? p.aid({ kind, resident, student }) : null
  } catch {
    node = null
  }
  return (
    <section className={s.aidBox} aria-label={title}>
      <h3 className={s.cardTitle}>{title}</h3>
      {node ?? (
        <div className={s.stack}>
          <span className={s.tag}>질문 카드 · 도우미 미연결</span>
          {fallback}
        </div>
      )}
    </section>
  )
}
