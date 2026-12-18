'use client'

import type { ReactNode } from 'react'
import type { Record6, ToolProps } from '../shared/contract'
import s from './lessons.module.css'
import { useDraft } from './hooks'

export type LessonCtx = {
  p: ToolProps
  stepId: string
  /** 같은 차시 안의 다른 단계로 이동 */
  goStep: (id: string) => void
}

type TextProps = {
  label: string
  value: string
  toPatch: (v: string) => Partial<Record6>
  rows?: number
  placeholder?: string
  hint?: ReactNode
  disabled?: boolean
}

/** 기록 한 칸에 바로 이어지는 글 입력. 잠시 멈추면 저장된다. */
export function DraftText({ label, value, toPatch, rows = 2, placeholder, hint, disabled }: TextProps) {
  // 칸을 벗어나면 바로 저장: 곧이어 누르는 도움 질문이 지금 쓴 문장을 그대로 받는다.
  const [text, setText, flush] = useDraft(value, toPatch)
  return (
    <label className={s.label}>
      {label}
      {rows > 1 ? (
        <textarea className={s.textarea} rows={rows} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={flush} disabled={disabled} />
      ) : (
        <input className={s.input} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={flush} disabled={disabled} />
      )}
      {hint}
    </label>
  )
}

export function Example({ children }: { children: ReactNode }) {
  return <p className={s.example}>{children}</p>
}

export function Card({ title, children, wide }: { title?: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={s.card} style={wide ? { gridColumn: '1 / -1' } : undefined}>
      {title && <h3 className={s.cardTitle}>{title}</h3>}
      {children}
    </section>
  )
}
