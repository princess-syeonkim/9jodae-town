'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Design, Record6, Run } from '../shared/contract'
import { DesignSvg } from './DesignSvg'
import { peakXs, splitHistory, staleAgainst, VEHICLE_NAME } from './flow'
import { isDesignShape, isRunShape, materialInfo, normalizeDesign, stateOf } from './model'
import s from './studio.module.css'
import { fmtM, fmtPeak, ProfileChart } from './ui'

/** 한 학급 8모둠(태블릿 1대당 3명). */
export const BOARD_GROUPS = [1, 2, 3, 4, 5, 6, 7, 8]

export type CellKind = 'empty' | 'designing' | 'input' | 'unstable' | 'limit' | 'normal'
export const CELL_INFO: Record<CellKind, { label: string; mark: string; tone: 'muted' | 'warn' | 'bad' | 'good' }> = {
  empty: { label: '빈 칸', mark: '○', tone: 'muted' },
  designing: { label: '설계 중', mark: '✎', tone: 'muted' },
  input: { label: '계산 불가 · 입력 오류', mark: '!', tone: 'warn' },
  unstable: { label: '계산 불가 · 모형 한계', mark: '△', tone: 'bad' },
  limit: { label: '재료 초과', mark: '▲', tone: 'warn' },
  normal: { label: '계산 완료', mark: '✓', tone: 'good' },
}

export type BoardCell = { group: number; kind: CellKind; design: Design | null; run: Run | null; record: Record6 | null }
const KIND_ORDER: CellKind[] = ['normal', 'designing', 'unstable', 'input', 'limit', 'empty']

const designOf = (v: unknown): Design | null => (isDesignShape(v) ? normalizeDesign(v).design : null)
const runOf = (v: unknown): Run | null => (isRunShape(v) ? v : null)
const textOf = (v: unknown) => (typeof v === 'string' ? v : '')

/**
 * 모둠 칸 상태. 다른 모둠 기록은 옛 형식일 수 있어 모양을 검사해 읽는다.
 * 4차시: lab(없으면 labRun 설계)과 labRun. 5차시: draft(없으면 마지막 정상 설계)와 목표 차량의 최근 시도.
 */
export function boardCell(group: number, r: Record6 | undefined, lesson: 4 | 5): BoardCell {
  if (!r) return { group, kind: 'empty', design: null, run: null, record: null }
  let design: Design | null
  let run: Run | null
  if (lesson === 4) {
    run = runOf(r.labRun)
    design = designOf(r.lab) ?? (run ? designOf(run.design) : null)
  } else {
    const history = Array.isArray(r.history) ? r.history.filter(isRunShape) : []
    const first = runOf(r.first) ?? undefined
    const last = runOf(r.last) ?? undefined
    const target = splitHistory({ history, first, vehicle: r.vehicle ?? null }).target
    run = target.length ? target[target.length - 1] : (last ?? first ?? null)
    design = designOf(r.draft) ?? designOf(last?.design) ?? designOf(first?.design)
  }
  if (!design) return { group, kind: 'empty', design: null, run: null, record: r }
  if (!run || staleAgainst(design, run)) return { group, kind: 'designing', design, run, record: r }
  const st = stateOf(run)
  return { group, kind: st === 'waiting' ? 'designing' : st, design, run, record: r }
}

export type BoardProps = {
  lesson: 4 | 5
  groups: Partial<Record<number, Record6>>
  /** 학생 화면이면 자기 모둠 번호. 자기 칸을 굵게 표시하고 해석 글은 자기 모둠과 교사만 본다. */
  mine?: number
  role: 'teacher' | 'student'
  revealNumbers: boolean
  /** 교사에게만 넘긴다. 있으면 수치 공개 단추가 보인다. */
  onRevealNumbers?: (v: boolean) => void
  /** 화면 위 막대 앞쪽에 붙일 단추(예: 입체 보기로 돌아가기). */
  barExtra?: ReactNode
}

/**
 * 8모둠을 4×2로 같은 배율에서 비교한다. 빈 칸과 계산 불가를 모양·글자로 구별하고, 칸을 누르면 크게 본다.
 * Editor·Viewer3D처럼 .stage 안에 넣는 조각(위 막대 + 본문)이다.
 */
export function Board({ lesson, groups, mine, role, revealNumbers, onRevealNumbers, barExtra }: BoardProps) {
  const [open, setOpen] = useState<number | null>(null)
  const cells = BOARD_GROUPS.map((g) => boardCell(g, groups[g], lesson))
  const detail = open === null ? null : cells.find((c) => c.group === open) ?? null
  const counts = cells.reduce<Record<CellKind, number>>((acc, c) => ({ ...acc, [c.kind]: acc[c.kind] + 1 }), { empty: 0, designing: 0, input: 0, unstable: 0, limit: 0, normal: 0 })
  const lastFocus = useRef<HTMLElement | null>(null)
  const openCell = (g: number) => {
    lastFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setOpen(g)
  }
  const close = () => {
    setOpen(null)
    lastFocus.current?.focus()
  }
  return (
    <>
      <div className={s.stageBar}>
        {barExtra}
        <strong>{lesson === 4 ? '모둠 비교판 · 모두 통학버스 · 같은 배율' : '모둠 진행판 · 목표 차량 기준'}</strong>
        <span className={s.hint}>
          {KIND_ORDER.filter((k) => counts[k] > 0).map((k) => `${CELL_INFO[k].mark} ${CELL_INFO[k].label} ${counts[k]}`).join(' · ')}
        </span>
        <span className={s.grow} />
        {onRevealNumbers ? (
          <button type="button" className={s.tool} aria-pressed={revealNumbers} onClick={() => onRevealNumbers(!revealNumbers)}>
            {revealNumbers ? '수치 숨기기' : '수치 공개'}
          </button>
        ) : <span className={s.hint}>{revealNumbers ? '선생님이 수치를 공개했어요' : '수치는 선생님이 공개하면 보여요'}</span>}
      </div>
      <div className={s.stageBody}>
        <div className={s.board} data-reveal={revealNumbers ? '1' : '0'} data-lesson={lesson}>
          <div className={s.boardGrid} role="group" aria-label="8개 모둠">
            {cells.map((c) => {
              const info = CELL_INFO[c.kind]
              const normal = c.kind === 'normal' && c.run
              return (
                <button key={c.group} type="button" className={s.cell} data-kind={c.kind} data-group={c.group} data-mine={c.group === mine ? '1' : '0'}
                  onClick={() => openCell(c.group)} aria-label={`${c.group}모둠${c.group === mine ? '(우리 모둠)' : ''} ${info.label}. 크게 보기`}>
                  <span className={s.cellHead}>
                    <span>{c.group}모둠{c.group === mine ? ' · 우리' : ''}</span>
                    <span className={s.badge} data-tone={info.tone}><span aria-hidden="true">{info.mark}</span>{info.label}</span>
                  </span>
                  <span className={s.cellBody}>
                    {c.design ? (
                      <DesignSvg design={c.design} compact title={`${c.group}모둠 설계`} picks={normal && c.run ? peakXs(c.run) : undefined} />
                    ) : <span>아직 설계가 없어요</span>}
                  </span>
                  <span className={s.cellFoot}>
                    {normal && c.run ? (revealNumbers ? `최대 처짐 ${fmtPeak(c.run.peak)} · 재료 ${fmtM(c.run.material)}` : '노란 칸: 가장 많이 처진 곳') : c.kind === 'designing' ? '실험 전이거나 실험 뒤 고쳤어요' : ''}
                  </span>
                </button>
              )
            })}
          </div>
          {detail ? <BoardDetail cell={detail} lesson={lesson} reveal={revealNumbers} canRead={role === 'teacher' || detail.group === mine} onClose={close} /> : null}
        </div>
      </div>
    </>
  )
}

function BoardDetail({ cell, lesson, reveal, canRead, onClose }: { cell: BoardCell; lesson: 4 | 5; reveal: boolean; canRead: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => { onCloseRef.current = onClose }, [onClose])
  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const info = CELL_INFO[cell.kind]
  const run = cell.run
  const r = cell.record
  const normal = cell.kind === 'normal' && run !== null
  const peaks = normal && run ? peakXs(run) : []
  const notes = r && canRead
    ? (lesson === 4
      ? [['해석', textOf(r.interpretation)], ['개선 계획', textOf(r.plan)]]
      : [['주행 해석', textOf(r.driveInterpretation)], ['최종 이유', textOf(r.justification)]])
    : []
  return (
    <div className={s.detail} role="dialog" aria-modal="true" aria-label={`${cell.group}모둠 크게 보기`} data-detail={cell.group}>
      <div className={s.row}>
        <strong style={{ fontSize: 17 }}>{cell.group}모둠</strong>
        <span className={s.badge} data-tone={info.tone}><span aria-hidden="true">{info.mark}</span>{info.label}</span>
        <span className={s.grow} />
        <button ref={closeRef} type="button" onClick={onClose}>닫기</button>
      </div>
      <div className={s.detailBody}>
        <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
          {cell.design ? (
            <DesignSvg design={cell.design} picks={peaks} className={s.thumb}
              title={`${cell.group}모둠 설계 크게 보기${peaks.length ? `, 가장 많이 처진 곳 x=${peaks.join(',')}m` : ''}`} />
          ) : <p className={s.hint}>아직 설계가 없어요.</p>}
          {normal && run ? <ProfileChart series={[{ key: 'run', label: `${VEHICLE_NAME[run.vehicle]} 처짐`, profile: run.profile, tone: 'after' }]} showNumbers={reveal} peaks={peaks} /> : null}
        </div>
        <div style={{ display: 'grid', gap: 8, alignContent: 'start', minWidth: 0 }}>
          <dl className={s.kv}>
            <dt>상태</dt><dd>{info.label}</dd>
            {run ? <><dt>차량</dt><dd>{VEHICLE_NAME[run.vehicle]}</dd></> : null}
            {cell.design && reveal ? <><dt>재료</dt><dd>{fmtM(materialInfo(cell.design).total)}</dd></> : null}
            {normal && run && reveal ? <><dt>최대 처짐</dt><dd>{fmtPeak(run.peak)}</dd></> : null}
            {run ? <><dt>실험</dt><dd style={{ fontWeight: 400 }}>{run.id}</dd></> : null}
          </dl>
          {r && textOf(r.strategy) ? <p style={{ margin: 0 }}><b>전략</b> {textOf(r.strategy)}</p> : null}
          {notes.map(([k, v]) => <p key={k} style={{ margin: 0 }}><b>{k}</b> {v || <span className={s.hint}>아직 없어요</span>}</p>)}
          {cell.kind === 'unstable' ? <p className={s.hint}>모형 한계를 넘었어요. 어디가 끊어지는지는 계산하지 않아요.</p> : null}
          {!reveal ? <p className={s.hint}>수치는 선생님이 공개하면 보여요. 모양과 처진 곳을 먼저 비교해요.</p> : null}
        </div>
      </div>
    </div>
  )
}
