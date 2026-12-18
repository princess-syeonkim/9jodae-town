import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Design, Run } from '../../shared/contract.ts'
import {
  addEdge, addMark, baseDesign, commit, composeFields, composeGoals, draftProposal, emptyRecord, extraMembers, goalsFrom,
  goalsWithoutEvidence, initHistory, labPatch, labRunStale, lessonMissing, missingEvidence, notePatch, parseDesign, parseFields,
  pickIdea, redo, removeEdge, runSafely, sameDesign, serializeDesign, startDesign, toggleTie, undo, updateMark,
} from '../model.ts'

const run = (d: Design): Run => ({
  id: 'r1', model: 'test', vehicle: 'bus', design: d, material: 1, peak: 0.2, location: 6, outcome: 'compare',
  profile: [0, -0.1, -0.2, -0.1, 0], conditions: 'test',
})
const tri = () => addEdge(addEdge(baseDesign(), 'd0', 'n1_2'), 'n1_2', 'd2')

test('지도 표시 위치는 0~1로 저장되고 저장 후 그대로 복원된다', () => {
  let marks = addMark([], '학교', 0.12345, 1.7, '멀다')
  marks = updateMark(marks, 0, { x: -0.3 })
  assert.deepEqual(marks[0], { place: '학교', x: 0, y: 1, note: '멀다' })
  marks = addMark(marks, '병원', 0.4567, 0.2)
  const restored = JSON.parse(JSON.stringify({ marks })).marks
  assert.deepEqual(restored[1], { place: '병원', x: 0.457, y: 0.2, note: '' })
})

test('격자 편집: 도로 부재는 지울 수 없고 되돌리기·다시하기가 된다', () => {
  const d = tri()
  assert.equal(extraMembers(d), 2)
  assert.equal(removeEdge(d, 'd0|d2'), d)
  assert.equal(extraMembers(removeEdge(d, 'd0|n1_2')), 1)
  assert.equal(toggleTie(d, 'd0'), d)
  assert.deepEqual(toggleTie(d, 'n1_2').ties, ['n1_2'])

  let h = initHistory(baseDesign())
  h = commit(h, d)
  h = undo(h)
  assert.equal(extraMembers(h.present), 0)
  h = redo(h)
  assert.ok(sameDesign(h.present, d))
})

test('같은 도면은 순서가 달라도 같은 직렬화 결과를 낸다', () => {
  const a = addEdge(addEdge(baseDesign(), 'n1_2', 'd2'), 'd0', 'n1_2')
  assert.equal(serializeDesign(a), serializeDesign(tri()))
  assert.ok(sameDesign(parseDesign(JSON.parse(serializeDesign(a)))!, a))
  assert.equal(parseDesign('not a design'), null)
})

test('3차시 선택안은 ideas[0]에 유지되고 4차시는 저장된 lab을 우선한다', () => {
  const ideas = [baseDesign(), tri()]
  const picked = pickIdea(ideas, 1)
  assert.ok(sameDesign(picked[0], tri()))
  assert.equal(picked.length, 2)
  assert.ok(sameDesign(startDesign({ ideas: picked }), tri()))
  const lab = addEdge(tri(), 'n1_2', 'n3_2')
  assert.ok(sameDesign(startDesign({ ideas: picked, lab }), lab))
  assert.equal(extraMembers(startDesign({ ideas: [] })), 0)
})

test('lab과 labRun은 함께 저장되고 직렬화 왕복 뒤 5차시에서 다시 쓸 수 있다', () => {
  const d = tri()
  const patch = labPatch(d, run(d))
  const back = JSON.parse(JSON.stringify(patch))
  assert.ok(sameDesign(back.lab, d))
  assert.ok(sameDesign(back.labRun.design, d))
  assert.equal(labRunStale(back), false)
  assert.equal(labRunStale({ ...back, lab: addEdge(d, 'n1_2', 'n3_2') }), true)
  d.edges.push({ a: 'd4', b: 'n5_2' })
  assert.equal(extraMembers(patch.lab!), 2, '저장본은 원본 수정의 영향을 받지 않는다')
})

test('공용 계산 미연결·오류·형식 이상이면 계산 대기로 처리한다', () => {
  assert.equal(runSafely(undefined, tri(), 'bus').status, 'waiting')
  assert.equal(runSafely(() => { throw new Error('x') }, tri(), 'bus').status, 'waiting')
  assert.equal(runSafely(() => ({}) as Run, tri(), 'bus').status, 'waiting')
  assert.equal(runSafely(run, tri(), 'bus').status, 'ok')
})

test('notes는 다른 차시 내용을 지우지 않고 이름표 칸으로 왕복한다', () => {
  const r = { ...emptyRecord(), notes: { 1: 'a', 4: 'b' } }
  const text = composeFields([['처짐 예상', '가운데\n많이'], ['처짐 관찰', '']])
  const next = notePatch(r, 3, text)
  assert.deepEqual(Object.keys(next.notes).sort(), ['1', '3', '4'])
  assert.equal(parseFields(next.notes[3])['처짐 예상'], '가운데\n많이')
})

test('6차시: 빈 근거와 판정 누락, 성찰 3칸이 완료 조건에 드러난다', () => {
  const r = emptyRecord()
  assert.ok(missingEvidence(r).includes('4차시 실험(미실험)'))
  r.criteria = ['버스가 안전하게 지나간다', '예산 안']
  r.justification = composeGoals([{ criterion: r.criteria[0], level: '충족', evidence: '4차시 통과' }, { criterion: r.criteria[1], level: '일부', evidence: '' }])
  assert.deepEqual(goalsWithoutEvidence(goalsFrom(r)), [1])
  r.reflection = ['a', ' ', 'c']
  const miss = lessonMissing(6, r)
  assert.ok(miss.includes('목표별 판정과 근거'))
  assert.ok(miss.includes('성찰 3칸'))
  assert.match(draftProposal(r), /\(미작성\)/)
  assert.match(draftProposal(r), /4차시 미실험/)
})
