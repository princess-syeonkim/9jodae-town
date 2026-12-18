'use client'

import { ReactNode, useState } from 'react'
import { SaveState, useReducedMotion } from './hooks'
import s from './Shell.module.css'

export type ShellProps = {
  title: string
  save: SaveState
  done?: number
  bridges?: number
  /** 지정하면 하단 바에 이전·진행도·다음 대신 이 상태 문구만 보여 준다(교사 화면용). */
  status?: ReactNode
  onHome?: () => void
  prev?: { label: string; onClick?: () => void; disabled?: boolean }
  next?: { label: string; onClick?: () => void; disabled?: boolean }
  help?: ReactNode
  extra?: ReactNode
  banner?: ReactNode
  children: ReactNode
}

/** 교사 진행 신호 등 화면 위쪽 한 줄 안내. */
export function SignalBar({ children }: { children: ReactNode }) {
  return <div className={s.signal} role="status">{children}</div>
}

const saveText = (v: SaveState) =>
  v.kind === 'saved' ? `저장됨 ${v.at ? new Date(v.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : ''}`
    : v.kind === 'conflict' ? '저장 충돌' : v.kind === 'failed' ? '저장 실패' : v.kind === 'noStorage' ? '저장 불가' : '로컬 예시 저장'

export default function Shell({ title, save, done = 0, bridges = 0, status, onHome, prev, next, help, extra, banner, children }: ShellProps) {
  const [panel, setPanel] = useState<null | 'help' | 'settings'>(null)
  const [reduce, setReduce] = useReducedMotion()
  const [volume, setVolume] = useState(0)
  const bad = save.kind === 'failed' || save.kind === 'conflict' || save.kind === 'noStorage'
  return (
    <div className={s.shell}>
      <header className={s.top}>
        <strong className={s.title}>{title}</strong>
        <span className={s.save} data-bad={bad ? '1' : '0'} role="status">{saveText(save)}</span>
        <span className={s.spacer} />
        {extra}
        <label className={s.vol}>음량
          <input type="range" min={0} max={100} value={volume} onChange={e => setVolume(Number(e.target.value))} disabled title="새 음원이 준비되면 사용할 수 있어요" />
        </label>
        {help && <button aria-expanded={panel === 'help'} onClick={() => setPanel(panel === 'help' ? null : 'help')}>도움</button>}
        <button aria-expanded={panel === 'settings'} onClick={() => setPanel(panel === 'settings' ? null : 'settings')}>설정</button>
        {onHome && <button onClick={onHome}>마을로</button>}
      </header>
      <div className={s.notices}>
        {banner}
        {save.message && bad && <div className={s.alert} role="alert">{save.message}</div>}
      </div>
      <main className={s.center}>
        {children}
        {panel === 'settings' && (
          <aside className={`${s.drawer} card`} aria-label="설정">
            <label className={s.check}><input type="checkbox" checked={reduce} onChange={e => setReduce(e.target.checked)} /> 동작 줄이기 (눈·효과 끄기)</label>
            <p className={s.note}>이 화면의 저장은 이 브라우저에만 남는 로컬 예시예요. 다른 기기의 실제 수업에는 쓰지 않아요.</p>
            <button onClick={() => setPanel(null)}>닫기</button>
          </aside>
        )}
        {panel === 'help' && help && (
          <aside className={`${s.drawer} card`} aria-label="도움">
            {help}
            <button onClick={() => setPanel(null)}>닫기</button>
          </aside>
        )}
      </main>
      <footer className={s.bottom}>
        {status !== undefined ? <div className={s.prog} role="status">{status}</div> : <>
          <button disabled={prev?.disabled || !prev?.onClick} onClick={prev?.onClick}>◀ {prev?.label ?? '이전'}</button>
          <div className={s.prog} role="status">차시 {done}/6 · 다리 {bridges}/2
            <span className={s.dots} aria-hidden>{[1, 2, 3, 4, 5, 6].map(n => <i key={n} data-on={n <= done ? '1' : '0'} />)}</span>
          </div>
          <button className="primary" disabled={next?.disabled || !next?.onClick} onClick={next?.onClick}>{next?.label ?? '다음'} ▶</button>
        </>}
      </footer>
    </div>
  )
}
