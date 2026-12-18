import type { Design } from './contract'
import { initialDesign } from './defaults'

/** 검증·시연용 안정 설계(Warren 트러스). 학생 데이터가 아니다. */
export function warren(): Design {
  const d = initialDesign()
  const tops = [1, 3, 5, 7, 9, 11]
  for (const x of tops) d.nodes.push({ id: `n${x}_3`, x, y: 3 })
  tops.forEach(x => { d.edges.push({ a: `d${x - 1}`, b: `n${x}_3` }, { a: `n${x}_3`, b: `d${x + 1}` }) })
  for (let i = 0; i < tops.length - 1; i++) d.edges.push({ a: `n${tops[i]}_3`, b: `n${tops[i + 1]}_3` })
  return d
}
