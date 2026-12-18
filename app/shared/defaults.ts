import type { Design, Edge, Point, Record6 } from './contract'

export const GRID_W = 12
export const GRID_H = 5

export function emptyRecord(): Record6 {
  return {
    marks: [], problem: '', interviews: [], needs: '',
    priority: '', criteria: [], vehicle: null, ideas: [], strategy: '', prediction: '',
    interpretation: '', plan: '',
    decisions: [], justification: '', sdg: '', proposal: '', limits: '', action: '',
    reflection: [], notes: {}, completed: [],
  }
}

/** 하부 도로 절점 d0,d2,…,d12 와 인접 6쌍을 연결한 공통 초기 도로. */
export function initialDesign(): Design {
  const nodes: Point[] = []
  const edges: Edge[] = []
  for (let x = 0; x <= GRID_W; x += 2) nodes.push({ id: `d${x}`, x, y: 0 })
  for (let x = 0; x < GRID_W; x += 2) edges.push({ a: `d${x}`, b: `d${x + 2}` })
  return { nodes, edges, ties: [] }
}
