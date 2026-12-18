import { describe, expect, it } from 'vitest'
import type { Design, Record6, Run } from '../shared/contract'
import { emptyRecord, initialDesign } from '../shared/defaults'
import { warren } from '../shared/fixtures'
import { recordDrive } from './flow'
import { addMember, cloneDesign, NOTE, setNoteFields } from './model'
import { driveMessage, resumeL4, resumeL5, runMessage } from './progress'
import { localRun } from './solver'

const rec = (p: Partial<Record6> = {}): Record6 => ({ ...emptyRecord(), ...p })
/** 대각선이 없는 사각 틀: 흔들려 계산 불가(unstable). */
function square(): Design {
  let d = initialDesign()
  for (const [a, b] of [[[0, 0], [0, 3]], [[0, 3], [12, 3]], [[12, 3], [12, 0]]]) {
    const r = addMember(d, { x: a[0], y: a[1] }, { x: b[0], y: b[1] })
    if (!r.changed) throw new Error(r.text)
    d = r.design
  }
  return d
}
function improved(): Design {
  const r = addMember(warren(), { x: 6, y: 0 }, { x: 6, y: 3 })
  if (!r.changed) throw new Error(r.text)
  return r.design
}
const normalBus = (): Run => localRun(warren(), 'bus')

describe('4차시 재진입 단계', () => {
  it('가장 많이 나아간 기록의 단계에서 이어 한다', () => {
    const run = normalBus()
    expect(resumeL4(rec())).toBe('intro')
    expect(resumeL4(rec({ lab: warren() }))).toBe('design')
    expect(resumeL4(rec({ lab: warren(), labRun: run }))).toBe('test')
    expect(resumeL4(rec({ lab: warren(), labRun: run, interpretation: '가운데가 처짐' }))).toBe('interpret')
    expect(resumeL4(rec({ plan: setNoteFields('', [[NOTE.effect, '처짐 감소']]) }))).toBe('plan')
  })
  it('이름표 없는 옛 계획 글도 계획으로 본다', () => {
    expect(resumeL4(rec({ plan: '가운데 아래를 바꿀래요' }))).toBe('plan')
  })
})

describe('5차시 재진입 단계', () => {
  const draft = warren()
  it('작업본·주행 기록이 없으면 복원·목표부터', () => {
    expect(resumeL5(rec())).toBe('prep')
    expect(resumeL5(rec({ drivePrediction: '가운데가 처질 것' }))).toBe('prep')
  })
  it('예상·주행 → 해석 → 개선 → 비교 순으로 이어 한다', () => {
    expect(resumeL5(rec({ draft }))).toBe('draw')
    expect(resumeL5(rec({ draft, drivePrediction: '가운데가 처질 것' }))).toBe('drive')
    expect(resumeL5(rec({ history: [normalBus()] }))).toBe('drive')
    expect(resumeL5(rec({ draft, driveInterpretation: 'x=6이 가장 처짐' }))).toBe('interpret')
    expect(resumeL5(rec({ draft, notes: { 5: setNoteFields('', [[NOTE.where, '가운데 아래']]) } }))).toBe('improve')
    expect(resumeL5(rec({ draft, last: normalBus() }))).toBe('improve')
    expect(resumeL5(rec({ draft, last: normalBus(), justification: '부재를 더해 처짐이 줄었어요' }))).toBe('compare')
  })
  it('옛 화면이 notes[5]에 해석을 그대로 넣었으면 계획으로 보지 않는다', () => {
    const text = 'x=6이 가장 처짐'
    expect(resumeL5(rec({ draft, driveInterpretation: text, notes: { 5: text } }))).toBe('interpret')
  })
  it('6차시 기준 판정(■ 묶음) justification은 5차시 최종 이유로 보지 않는다', () => {
    const j = setNoteFields('', [['기준 판정', '통과']])
    expect(resumeL5(rec({ draft, justification: j }))).toBe('draw')
    expect(resumeL5(rec({ draft, justification: j, notes: { 5: setNoteFields('', [[NOTE.reason, '처짐이 줄었어요']]) } }))).toBe('compare')
  })
})

describe('실험 결과 안내', () => {
  it('정상·모형 한계·재료 초과·입력 오류를 다른 말로 알린다', () => {
    const ok = normalBus()
    expect(runMessage(ok).level).toBe('ok')
    expect(runMessage(ok).text).toContain(ok.id)
    const unstable = localRun(square(), 'bus')
    expect(unstable.outcome).toBe('unstable')
    expect(runMessage(unstable).level).toBe('warn')
    expect(runMessage(unstable).text).toContain('모형 한계')
    const limit: Run = { ...ok, outcome: 'limit', material: 162 }
    expect(runMessage(limit).text).toContain('재료 한도 초과')
    expect(runMessage(limit).text).toContain('12')
    const invalid: Run = { ...ok, outcome: 'invalid' }
    expect(runMessage(invalid).text).toContain('입력 오류')
    const others = [unstable, limit, invalid].map(runMessage)
    for (const m of others) expect(m.level).toBe('warn')
    expect(new Set(others.map((m) => m.text)).size).toBe(3)
  })
})

describe('5차시 주행 안내', () => {
  it('목표 차량이 없으면 전후 비교에 넣지 않는다고 알린다', () => {
    const before = rec({ vehicle: null })
    const run = normalBus()
    const m = driveMessage(run, before, recordDrive(before, run, warren()))
    expect(m.level).toBe('info')
    expect(m.text).toContain('목표 차량이 정해지지 않아')
  })
  it('목표가 아닌 차량은 탐색으로 알린다', () => {
    const before = rec({ vehicle: 'bus' })
    const run = localRun(warren(), 'truck')
    const saved = recordDrive(before, run, warren())
    expect(saved.first).toBeUndefined()
    const m = driveMessage(run, before, saved)
    expect(m.level).toBe('info')
    expect(m.text).toContain('화물차 탐색')
    expect(m.text).toContain('목표 차량(통학버스)')
    expect(m.text).toContain(run.id)
  })
  it('최초 정상 계산과 재실험을 실험 ID와 함께 알린다', () => {
    const before = rec({ vehicle: 'bus' })
    const first = normalBus()
    const saved1 = recordDrive(before, first, warren())
    const m1 = driveMessage(first, before, saved1)
    expect(m1.level).toBe('ok')
    expect(m1.text).toContain(`최초 정상 계산으로 저장했어요(실험 ${first.id})`)

    const after = rec({ vehicle: 'bus', ...saved1 })
    const again = localRun(improved(), 'bus')
    const saved2 = recordDrive(after, again, improved())
    expect(saved2.last?.id).toBe(again.id)
    const m = driveMessage(again, after, saved2)
    expect(m.level).toBe('ok')
    expect(m.text).toContain(again.id)
    expect(m.text).toContain(first.id)
  })
  it('구조가 같은 재실험(색만 바꿈)은 개선으로 세지 않는다고 경고한다', () => {
    const before = rec({ vehicle: 'bus' })
    const first = normalBus()
    const after = rec({ vehicle: 'bus', ...recordDrive(before, first, warren()) })
    const painted = cloneDesign(warren())
    painted.color = '#c45a4a'
    const again = localRun(painted, 'bus')
    const saved = recordDrive(after, again, painted)
    expect(saved.last?.design.color).toBe('#c45a4a')
    const m = driveMessage(again, after, saved)
    expect(m.level).toBe('warn')
    expect(m.text).toContain('색만 바꾼 것은 개선으로 세지 않아요')
  })
  it('목표 차량이라도 계산할 수 없으면 실험 결과 안내로 돌아간다', () => {
    const before = rec({ vehicle: 'bus' })
    const run = localRun(square(), 'bus')
    const saved = recordDrive(before, run, square())
    expect(saved.first).toBeUndefined()
    expect(saved.last).toBeUndefined()
    expect(driveMessage(run, before, saved)).toEqual(runMessage(run))
  })
})
