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

/** 검증·시연용 두 번째 안정 설계(Pratt 트러스: 수직재 + 가운데로 모이는 대각재). 학생 데이터가 아니다. */
export function pratt(): Design {
  const d = initialDesign()
  const tops = [2, 4, 6, 8, 10]
  for (const x of tops) d.nodes.push({ id: `n${x}_3`, x, y: 3 })
  for (const x of tops) d.edges.push({ a: `d${x}`, b: `n${x}_3` })
  for (let i = 0; i < tops.length - 1; i++) d.edges.push({ a: `n${tops[i]}_3`, b: `n${tops[i + 1]}_3` })
  d.edges.push({ a: 'd0', b: 'n2_3' }, { a: 'n10_3', b: 'd12' })
  d.edges.push({ a: 'n2_3', b: 'd4' }, { a: 'n4_3', b: 'd6' }, { a: 'd6', b: 'n8_3' }, { a: 'd8', b: 'n10_3' })
  return d
}
