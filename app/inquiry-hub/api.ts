import type { AidProps, Lesson, Record6 } from '../shared/contract'
import { createRequestGate, type GateToken } from '../rescue/gate'
import type { CoachPlan } from './coach'

export type FallbackReason = 'not-configured' | 'not-authorized' | 'rate-limit' | 'timeout' | 'bad-response' | 'http' | 'validation' | 'usage-limit' | 'network'

export type AidAnswer = {
  source: 'live' | 'card'
  text: string
  fallbackReason?: FallbackReason
  type?: string
  extra?: { evidence?: string[]; label?: string; roleCards?: { resident: string; title: string; text: string }[]; step?: number; stepCount?: number; suggestion?: { chapter: number; text: string } }
}

export type Fetcher = (url: string, init: { method: 'POST'; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

/** 서버로 보내는 기록은 질문 판단에 필요한 최소 항목만 담는다(인터뷰 원문·교사 메모·성찰 제외). */
export function minimalRecord(r: Record6): Partial<Record6> {
  return {
    problem: r.problem, criteria: r.criteria, vehicle: r.vehicle, strategy: r.strategy, prediction: r.prediction,
    interpretation: r.interpretation, plan: r.plan, labRun: r.labRun, first: r.first, last: r.last, history: r.history,
    decisions: (r.decisions ?? []).map((d) => ({ ...d, student: '' })), completed: r.completed,
  }
}

const REASONS: FallbackReason[] = ['not-configured', 'not-authorized', 'rate-limit', 'timeout', 'bad-response', 'http', 'validation', 'usage-limit']

export type CallArgs = {
  kind: AidProps['kind']
  lesson: Lesson
  group: number
  student: string
  record: Record6
  resident?: AidProps['resident']
  ask?: string
  mode?: 'help'
  tourStep?: number
  teacher?: { difficulty?: 'basic' | 'standard' | 'deep'; extra?: string[] }
}

export function createAidClient(fetcher: Fetcher, timeoutMs = 10000) {
  const gate = createRequestGate()
  return {
    begin: (scope: string): GateToken => gate.begin(scope),
    isCurrent: (t: GateToken) => gate.isCurrent(t),
    cancel: () => gate.cancel(),
    /**
     * /api/rescue 호출. 실패·시간 초과·비정상 응답이면 null을 돌려주지 않고 같은 학습 목표의 카드로 대체한다.
     * 학생 입력은 호출자가 그대로 갖고 있다. 늦게 온 응답은 gate로 버린다.
     */
    async call(token: GateToken, a: CallArgs, localCard: string): Promise<AidAnswer | null> {
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), timeoutMs)
      token.signal.addEventListener('abort', () => ctl.abort())
      try {
        const res = await fetcher('/api/rescue', {
          method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal,
          body: JSON.stringify({ ...a, record: minimalRecord(a.record) }),
        })
        const j = (await res.json()) as Record<string, unknown>
        if (!gate.isCurrent(token)) return null
        if (!res.ok || j.ok !== true || typeof j.text !== 'string') return { source: 'card', text: localCard, fallbackReason: 'bad-response' }
        const r = REASONS.find((x) => x === j.fallbackReason)
        return {
          source: j.source === 'live' ? 'live' : 'card', text: j.text, fallbackReason: r, type: typeof j.type === 'string' ? j.type : undefined,
          extra: { evidence: j.evidence as string[] | undefined, label: j.label as string | undefined, roleCards: j.roleCards as never, step: j.step as number | undefined, stepCount: j.stepCount as number | undefined, suggestion: j.suggestion as never },
        }
      } catch {
        if (!gate.isCurrent(token)) return null
        return { source: 'card', text: localCard, fallbackReason: ctl.signal.aborted && !token.signal.aborted ? 'timeout' : 'network' }
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

/** 화면에 보일 질문. live는 서버 검증을 통과한 글만, card는 클라이언트 계획의 카드 질문을 쓴다. */
export function chooseCoachText(ans: AidAnswer, plan: CoachPlan): { text: string; source: 'live' | 'card' } {
  if (ans.source === 'live' && ans.text.trim() && (!ans.type || ans.type === plan.type)) return { text: ans.text, source: 'live' }
  return { text: plan.card, source: 'card' }
}
