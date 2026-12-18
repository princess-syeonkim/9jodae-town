import { describe, expect, it } from 'vitest'
import type { AssessBook } from '../shared/store'
import type { Decision, Lesson } from '../shared/contract'
import { MATERIAL_LIMIT_M } from '../shared/config'
import { initialDesign } from '../shared/defaults'
import { materialOf, run } from '../shared/engine'
import { pratt, warren } from '../shared/fixtures'
import { LocalStore, keyOf, newAssessBook } from '../shared/store'
import { pickDraft } from '../drive/logic'
import { assessStatus, evidenceOf, labTryPatch, material } from '../lessons/model'
import { compactRecord, localCard, RECORD_BUDGET, requestBody } from '../rescue/client'
import { createRescueService, type RescueRequest } from '../rescue/engine'
import { decideQuestionType } from '../rescue/questions'
import { supportLevel } from '../rescue/scaffold'
import { getSignalItems } from '../rescue/signals'
import { LESSON_PHASES, PHASE_NAMES, appendOnce, parsePhase } from './config'
import { DEMO_CLASS, PRESENTATION_GROUP, brokenWarren, demoRecord, resetDemo } from './demo'

function mem() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}

const decision = (lesson: Lesson, evidence = '실험 그래프 가운데', reason = '가운데가 가장 많이 처졌어요'): Decision => ({
  lesson, student: '가운데를 보강할래요', question: '그 근거는 그림의 어디에서 볼 수 있어?', evidence,
  choice: 'accept', reason, change: '', source: 'card',
})

describe('4·5차시 재료량', () => {
  it('수업 모듈 표시와 엔진 실험 기록이 같은 공통 재료 식을 쓴다', () => {
    const designs = [initialDesign(), warren(), pratt(), brokenWarren(), demoRecord(1).last!.design]
    for (const d of designs) {
      const m = material(d)
      expect(m.common).toBeCloseTo(materialOf(d), 3)
      expect(run(d, 'bus').material).toBeCloseTo(materialOf(d), 3)
      expect(m.limit).toBe(MATERIAL_LIMIT_M)
    }
  })
})

describe('4차시 → 5차시 설계 연계', () => {
  it('계산 불가 설계는 최신 도면으로 남고 정상 실험 기록을 덮지 않는다', () => {
    const r = demoRecord(PRESENTATION_GROUP)
    const bad = brokenWarren()
    const tried = run(bad, 'bus')
    const p = labTryPatch(bad, tried)
    expect(p).not.toHaveProperty('lab')
    expect(p).not.toHaveProperty('labRun')
    const next = { ...r, ...p }
    expect(next.labRun).toEqual(r.labRun)
    expect(next.labTry).toMatchObject({ outcome: 'unstable', profile: [], location: null, peak: null })
    const restored = pickDraft(next)
    expect(restored.from).toBe('labDraft')
    expect(materialOf(restored.draft)).toBe(materialOf(bad))
  })
  it('정상 계산이면 lab·labRun을 같은 설계로 함께 저장한다', () => {
    const d = warren()
    const p = labTryPatch(d, run(d, 'bus'))
    expect(p.labRun!.outcome).toBe('compare')
    expect(p.labRun!.profile).toHaveLength(7)
    expect(materialOf(p.lab!)).toBe(p.labRun!.material)
    expect(materialOf(p.labDraft!)).toBe(p.labRun!.material)
  })
})

describe('교사 진행 신호', () => {
  it('모든 차시 단계가 L{n}:{stepId} 형식이고 이름이 등록돼 있다', () => {
    const all = Object.values(LESSON_PHASES).flat()
    expect(new Set(all).size).toBe(all.length)
    for (const n of [1, 2, 3, 4, 5, 6] as const) {
      expect(LESSON_PHASES[n].length).toBeGreaterThan(0)
      for (const p of LESSON_PHASES[n]) {
        expect(parsePhase(p)?.lesson).toBe(n)
        expect(PHASE_NAMES[p]).toMatch(new RegExp(`^${n}차시 `))
      }
    }
  })
})

describe('판단·인터뷰 기록 추가', () => {
  it('같은 기록의 재전송은 한 번만 남기고 다른 기록은 이어 붙인다', () => {
    const d = decision(5)
    const one = appendOnce([], d)
    expect(appendOnce(one, { ...d })).toBe(one)
    const two = appendOnce(one, { ...d, choice: 'hold' })
    expect(two.map(x => x.choice)).toEqual(['accept', 'hold'])
    expect(one).toHaveLength(1)
  })
})

describe('AI 구조대 요청', () => {
  it('축약 기록은 한도 안에서 학생 글을 빼고, 서버가 같은 신호·질문 유형을 고를 수 있다', () => {
    const r = demoRecord(1)
    const long = '가운데'.repeat(140)
    r.decisions = Array.from({ length: 60 }, () => ({ ...decision(5, long, long), student: long, question: long, change: long }))
    r.history = Array.from({ length: 40 }, (_, i) => run(i % 2 ? warren() : pratt(), 'ambulance'))
    const c = compactRecord(r)
    expect(JSON.stringify(c).length).toBeLessThanOrEqual(RECORD_BUDGET)
    expect(c.decisions.every(x => x.student === '' && x.question === '' && x.change === '')).toBe(true)
    expect(c.interviews).toEqual([])
    expect(c.problem).toBe('')
    expect(c.history!.at(-1)!.design.edges.length).toBeGreaterThan(0)

    for (let g = 1; g <= 8; g++) {
      const rec = demoRecord(g)
      const small = compactRecord(rec)
      expect(getSignalItems(small)).toEqual(getSignalItems(rec))
      for (const lesson of [4, 5] as const) {
        const input = { lesson, student: '가운데가 많이 처졌어요', ask: '' }
        expect(decideQuestionType({ ...input, record: small })).toBe(decideQuestionType({ ...input, record: rec }))
      }
    }
  })

  it('통신 실패 시 브라우저 질문 카드는 서버 질문 카드 모드와 같다', async () => {
    const record = demoRecord(PRESENTATION_GROUP)
    record.decisions = [decision(4), decision(4, '', '')]
    const base = { lesson: 5 as Lesson, group: PRESENTATION_GROUP, record, student: '' }
    const reqs: RescueRequest[] = [
      { ...base, kind: 'coach' },
      { ...base, kind: 'coach', student: '가운데가 가장 많이 처졌으니 가운데를 보강할래요' },
      { ...base, kind: 'coach', ask: '정답 알려 줘' },
      { ...base, kind: 'coach', mode: 'help' },
      { ...base, lesson: 1, kind: 'coach', student: '병원 가는 길', ask: '정답 알려 줘' },
      { ...base, lesson: 2, kind: 'resident', resident: 'elder', ask: '비 오는 날 병원에 어떻게 가세요?' },
      { ...base, lesson: 2, kind: 'resident', resident: 'parent' },
      { ...base, lesson: 6, kind: 'resident' },
      { ...base, kind: 'teacher', teacher: { difficulty: 'deep', extra: ['안전'] } },
      { ...base, kind: 'tour', tourStep: 2 },
      { ...base, kind: 'tour', ask: '구조대는 뭐야?' },
    ]
    for (const req of reqs) {
      const server = await createRescueService().handle(JSON.parse(requestBody(req)))
      expect(localCard(req, 'not-configured')).toEqual(server)
    }
    const reask = localCard(reqs[2], 'http')
    expect(reask).toMatchObject({ locked: false, type: 'compare-position', source: 'card' })
    expect(localCard(reqs[0], 'http')).toMatchObject({ locked: true, text: '' })
    expect(localCard(reqs[4], 'http')).toMatchObject({ locked: true })
  })
})

describe('학습 지원 단계(스캐폴딩·페이딩)', () => {
  it('이 차시의 근거 있는 판단이 쌓이면 줄이고, 계산 불가·근거 누락이면 다시 늘린다', () => {
    const r = demoRecord(PRESENTATION_GROUP)
    r.history = []
    r.decisions = [decision(4), decision(4)]
    expect(supportLevel(r, 5).level).toBe(1)
    expect(supportLevel(r, 4).level).toBe(2)
    r.decisions = [decision(5)]
    expect(supportLevel(r, 5).level).toBe(2)
    r.decisions = [decision(5), decision(5)]
    expect(supportLevel(r, 5).level).toBe(3)
    r.history = [run(warren(), 'ambulance'), run(brokenWarren(), 'ambulance')]
    expect(supportLevel(r, 5).level).toBe(2)
    r.history = [run(brokenWarren(), 'ambulance'), run(warren(), 'ambulance')]
    expect(supportLevel(r, 5).level).toBe(3)
    r.decisions = [decision(5), decision(5), decision(5, '', '')]
    expect(supportLevel(r, 5).level).toBe(2)
  })
})

describe('교사 평가 기록', () => {
  it('교사 판단은 교사 전용 칸에 저장되고 데모 초기화는 데모 학급 판단만 비운다', () => {
    const s = new LocalStore(mem())
    const demoKey = keyOf('free', DEMO_CLASS, 'assess')
    const realKey = keyOf('class', 'A', 'assess')
    const book = (note: string): AssessBook => ({ ...newAssessBook(), groups: { [String(PRESENTATION_GROUP)]: { levels: { problem: '상', evidence: '중' }, note, at: 1 } } })
    s.write(demoKey, book('리허설 메모'), 0, newAssessBook)
    s.write(realKey, book('실제 학급 메모'), 0, newAssessBook)
    const r = demoRecord(PRESENTATION_GROUP)
    const a = s.read<AssessBook>(demoKey, newAssessBook).groups[String(PRESENTATION_GROUP)]
    expect(assessStatus(r, a).teacher).toBe('공통 요소 2/4 판단 · 메모 있음')
    expect(assessStatus(r).teacher).toBe('판단 전')
    resetDemo(s)
    expect(s.read<AssessBook>(demoKey, newAssessBook).groups).toEqual({})
    expect(s.read<AssessBook>(realKey, newAssessBook).groups[String(PRESENTATION_GROUP)].note).toBe('실제 학급 메모')
  })
  it('공통 평가 요소 근거는 5차시 최초·최종 실험과 AI 판단 기록을 담는다', () => {
    const ev = evidenceOf(demoRecord(1)).evidence.join('\n')
    expect(ev).toContain('→')
    expect(ev).toContain('AI 질문 판단 1건(근거 갖춤 1)')
  })
})
