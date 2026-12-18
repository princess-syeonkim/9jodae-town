'use client'

import { useEffect, useState, type RefObject } from 'react'
import type { Record6 } from '../shared/contract'
import { VEHICLE_LABEL } from '../shared/config'
import { NOTE, notes5Patch, readPlan5, readReason, reasonPatch } from '../bridge-studio/model'
import { EXAMPLE_PREDICTION, interpretationExample, planExample, reasonExample } from './model'
import s from './showcase.module.css'

const blank = (v: string | null | undefined) => !v || !v.trim()

const TITLE: Record<string, string> = {
  prep: '복원·목표', draw: '그리기', connect: '가로 연결', create: '꾸미기',
  drive: '주행', interpret: '해석·질문', improve: '개선·재실험', compare: '비교·제출',
}

/** 공방(BridgeStudio)의 현재 단계를 읽는다. 단계는 그 안에서만 관리되므로 화면에 붙은 data-step 표식을 따라간다. */
export function useDriveStep(host: RefObject<HTMLElement | null>, on: boolean): string {
  const [step, setStep] = useState('')
  useEffect(() => {
    const el = host.current
    if (!el || !on) return
    const read = () => setStep(el.querySelector<HTMLElement>('[data-lesson="5"][data-step]')?.dataset.step ?? '')
    read()
    const watch = new MutationObserver(read)
    watch.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-step'] })
    return () => watch.disconnect()
  }, [host, on])
  return on ? step : ''
}

/** remount: 공방이 처음 한 번만 읽는 칸(계획·이유)을 바꿨으니 화면을 다시 불러와야 한다. */
export type Fill = (patch: Partial<Record6>, remount: boolean) => void

type Item = { label: string; note: string; disabled: boolean; patch: Partial<Record6>; remount: boolean }

function guide(step: string, vehicle: string): string[] {
  switch (step) {
    case 'prep': return [`목표 차량(${vehicle})을 확인하고 '그리기'로 가요.`]
    case 'draw': return ['그리기 도구로 x 5m·높이 3m 점(n5_3)에서 도로 위 x 6m 점(d6, 높이 0)까지 막대를 하나 이어요.', '끊어진 곳이 이어져야 계산할 수 있어요.']
    case 'connect': return ['가로 연결은 이번 발표에서는 건너뛰어도 돼요.']
    case 'create': return ['꾸미기도 건너뛰어도 돼요.']
    case 'drive': return [`먼저 예상을 한 줄 적고, 같은 ${vehicle}로 주행해요.`]
    case 'interpret': return ['가장 눈에 띈 변화를 한 줄 적어요. 적으면 도우미 질문이 열려요.']
    case 'improve': return ['x 3m·높이 3m 점(n3_3)에서 x 6m 점(d6)까지 막대를 더하고, 바꿀 위치와 예상 효과를 적은 뒤 다시 시험해요.']
    case 'compare': return ["이유를 적고, 위쪽의 '두 설계 비교하기'를 눌러요."]
    default: return ['공방을 불러오고 있어요.']
  }
}

function itemOf(step: string, rec: Record6): Item | null {
  const taken = '이미 적은 문장이 있어요'
  if (step === 'drive') {
    return { label: '예상 문장 넣기', note: blank(rec.drivePrediction) ? '고칠 수 있어요' : taken, disabled: !blank(rec.drivePrediction), patch: { drivePrediction: EXAMPLE_PREDICTION }, remount: false }
  }
  if (step === 'interpret') {
    return { label: '해석 문장 넣기', note: blank(rec.driveInterpretation) && rec.first ? '고칠 수 있어요' : rec.first ? taken : '실험 후에 열려요', disabled: !blank(rec.driveInterpretation) || !rec.first, patch: { driveInterpretation: interpretationExample(rec) }, remount: false }
  }
  if (step === 'improve') {
    const plan = readPlan5(rec)
    const used = !blank(plan.where) || !blank(plan.effect)
    const ex = planExample(rec)
    return { label: '바꿀 위치·예상 효과 넣기', note: used ? taken : '고칠 수 있어요', disabled: used || !rec.first, patch: notes5Patch(rec, [[NOTE.where, ex.where], [NOTE.effect, ex.effect]]), remount: true }
  }
  if (step === 'compare') {
    const used = !blank(readReason(rec))
    return { label: '최종 이유 넣기', note: used ? taken : '고칠 수 있어요', disabled: used, patch: reasonPatch(rec, reasonExample(rec)), remount: true }
  }
  return null
}

/** 공방 단계마다 지금 할 일 한두 줄과, 빈 칸에 한해 고칠 수 있는 예시 문장 하나만 보여 준다. 자동으로 제출하거나 판단하지 않는다. */
export default function Helper({ record, step, onFill, onDone }: { record: Record6; step: string; onFill: Fill; onDone: () => void }) {
  const vehicle = VEHICLE_LABEL[record.vehicle ?? 'ambulance']
  const item = itemOf(step, record)
  const criterion = record.criteria.find(c => !blank(c))
  return (
    <div className={s.helper} role="dialog" aria-label="발표 도우미">
      <h3 className={s.helperHead}>발표 도우미 · {TITLE[step] ?? '공방'}</h3>
      <ul className={s.helperLines}>
        {guide(step, vehicle).map(line => <li key={line}>{line}</li>)}
      </ul>
      {item ? (
        <button type="button" className={s.helperFill} disabled={item.disabled} onClick={() => { onFill(item.patch, item.remount); onDone() }}>
          <span>{item.label}</span><small>{item.note}</small>
        </button>
      ) : null}
      <p className={s.menuNote}>
        시험 차량 <b>{vehicle}</b>{blank(record.problem) ? '' : <> · 문제 {record.problem}</>}{criterion ? <> · 기준 {criterion}</> : null}
      </p>
      <p className={s.menuNote}>문장은 넣은 뒤에도 고칠 수 있어요. 자동으로 제출하거나 판단하지 않아요.</p>
    </div>
  )
}
