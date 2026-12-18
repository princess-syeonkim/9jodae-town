import type { Design, Record6 } from '../shared/contract'
import { run as engineRun } from '../shared/engine'
import { experimentsOf } from './evidence'

/** 재탐구에서 학생이 고르는 조건. 한 번에 하나만 바뀐다. */
export type RetestChange = 'taller' | 'no-diagonals'

export const RETEST_OPTIONS: { id: RetestChange; label: string; hint: string }[] = [
  { id: 'taller', label: '위쪽 높이를 한 칸 올리기', hint: '도로 위 절점이 모두 한 칸 올라가요. 차량과 연결은 그대로예요.' },
  { id: 'no-diagonals', label: '비스듬한 막대 빼기', hint: '도로와 위쪽 절점을 비스듬히 잇는 막대만 빠져요.' },
]

const isRoad = (d: Design, id: string) => (d.nodes.find((n) => n.id === id)?.y ?? 0) === 0
const xOf = (d: Design, id: string) => d.nodes.find((n) => n.id === id)?.x

/** 조건 하나만 바꾼 설계. 바뀐 것이 없으면 null. */
export function changeOne(d: Design, change: RetestChange): Design | null {
  if (change === 'taller') {
    if (!d.nodes.some((n) => n.y > 0)) return null
    return { ...d, nodes: d.nodes.map((n) => (n.y > 0 ? { ...n, y: n.y + 1 } : n)) }
  }
  const keep = d.edges.filter((e) => {
    const slanted = isRoad(d, e.a) !== isRoad(d, e.b) && xOf(d, e.a) !== xOf(d, e.b)
    return !slanted
  })
  return keep.length === d.edges.length ? null : { ...d, edges: keep }
}

export type RetestResult = { ok: true; record: Record6; runId: string } | { ok: false; reason: 'no-base' | 'no-change' | 'duplicate' }

/**
 * 마지막 실험과 같은 차량으로, 공통 엔진(run)을 다시 돌려 history·last에 붙인다.
 * 같은 설계가 이미 기록돼 있으면 새로 붙이지 않는다.
 */
export function retest(rec: Record6, change: RetestChange): RetestResult {
  const ex = experimentsOf(rec)
  const base = ex.length ? ex[ex.length - 1].run : null
  if (!base) return { ok: false, reason: 'no-base' }
  const design = changeOne(base.design, change)
  if (!design) return { ok: false, reason: 'no-change' }
  const next = engineRun(design, base.vehicle)
  if (ex.some((e) => e.id === next.id)) return { ok: false, reason: 'duplicate' }
  const history = [...(rec.history ?? (rec.first ? [rec.first] : [])), next]
  return { ok: true, runId: next.id, record: { ...rec, history, last: next } }
}
