'use client'

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import s from './showcase.module.css'

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** 발표 화면 안에서 쓰는 작은 대화상자. 포커스를 가두고 Esc로 닫으며, 닫으면 원래 눌렀던 곳으로 돌아간다. */
export default function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const el = box.current
    const first = el?.querySelector<HTMLElement>('[data-autofocus]') ?? el?.querySelector<HTMLElement>(FOCUSABLE) ?? el
    first?.focus()
    return () => { before?.focus?.() }
  }, [])

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return }
    if (e.key !== 'Tab') return
    const items = Array.from(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(n => n.offsetParent !== null)
    if (!items.length) { e.preventDefault(); return }
    const a = items[0], z = items[items.length - 1]
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus() }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus() }
  }

  return (
    <div className={s.scrim} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} className={s.modal} data-wide={wide ? '1' : '0'} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKey}>
        <header className={s.modalHead}>
          <h2>{title}</h2>
          <button type="button" onClick={onClose} aria-label={`${title} 닫기`}>✕ 닫기</button>
        </header>
        <div className={s.modalBody}>{children}</div>
      </div>
    </div>
  )
}
