'use client'

import { useState } from 'react'
import type { Design, Lesson, Record6, Run, ToolProps, Vehicle } from '../../shared/contract'
import LessonPanel from '../LessonPanel'
import { addEdge, baseDesign, cloneDesign, composeFields, emptyRecord, extraMembers, labPatch } from '../model'

/*
 * 가상 모둠 8개로 화면만 확인한다. 실제 학생 기록·공용 계산·AI가 아니다.
 * 기본 계산은 "미연결"이라 화면에 계산 대기가 보인다.
 * 가짜 계산을 켜면 화면 흐름만 확인할 수 있고, 결과에 "검증용 가짜 계산 — 실제 값 아님"을 표시한다.
 */

const FAKE_LABEL = '검증용 가짜 계산 — 실제 값 아님'

function fakeRun(d: Design, v: Vehicle): Run {
  const n = extraMembers(d)
  const depth = 1 / (1 + n)
  const profile = Array.from({ length: 13 }, (_, i) => -depth * Math.sin((Math.PI * i) / 12))
  return {
    id: `fake-${Date.now()}`,
    model: FAKE_LABEL,
    vehicle: v,
    design: cloneDesign(d),
    material: n,
    peak: depth,
    location: 6,
    outcome: n === 0 ? 'invalid' : 'compare',
    profile,
    conditions: FAKE_LABEL,
  }
}

function truss(k: number): Design {
  let d = baseDesign()
  for (let x = 0; x < 12; x += 2) {
    d = addEdge(d, `d${x}`, `n${x + 1}_${2 + (k % 2)}`)
    d = addEdge(d, `n${x + 1}_${2 + (k % 2)}`, `d${x + 2}`)
    if (x > 0) d = addEdge(d, `n${x - 1}_${2 + (k % 2)}`, `n${x + 1}_${2 + (k % 2)}`)
  }
  return d
}

function sample(g: number): Record6 {
  const r = emptyRecord()
  if (g === 8) return r
  r.marks = [
    { place: '끊긴 다리', x: 0.48, y: 0.55, note: '아이들이 강을 건너지 못함' },
    { place: '보건소', x: 0.78, y: 0.3, note: '어르신 병원 길이 멀어짐' },
  ].slice(0, g % 3 === 0 ? 1 : 2)
  r.problem = g === 7 ? '' : '다리가 끊겨 학생과 어르신이 먼 길을 돌아간다.'
  r.completed = [1]
  if (g <= 6) {
    r.interviews = [{ resident: 'elder', ask: '어디가 가장 불편하세요?', answer: '병원 가는 버스가 끊겼어요.', source: 'card' }]
    r.needs = composeFields([['어르신 요구', '버스로 병원 가기'], ['어르신 충돌', '공사 기간 소음']])
    r.priority = '어르신 병원 이동'
    r.vehicle = 'bus'
    r.criteria = ['마을버스가 지나가도 크게 처지지 않는다', '재료를 예산 안에서 쓴다']
    r.completed.push(2)
  }
  if (g <= 5) {
    r.ideas = [truss(g), truss(g + 1)]
    r.strategy = '삼각형을 가운데에 많이 넣는다.'
    r.prediction = '가운데가 가장 많이 처질 것 같다.'
    r.completed.push(3)
  }
  if (g <= 4) {
    const d = r.ideas[0]
    Object.assign(r, labPatch(d, fakeRun(d, 'bus')))
    r.interpretation = '가운데 처짐이 가장 컸다.'
    r.plan = composeFields([['바꿀 위치', '가운데 x=6'], ['예상 효과', '처짐이 줄어든다']])
    r.completed.push(4)
  }
  return r
}

const LESSONS: Exclude<Lesson, 5>[] = [1, 2, 3, 4, 6]

export default function CheckClient() {
  const [groups, setGroups] = useState<Partial<Record<number, Record6>>>(() => Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((g) => [g, sample(g)])))
  const [lesson, setLesson] = useState<Lesson>(2)
  const [role, setRole] = useState<ToolProps['role']>('student')
  const [group, setGroup] = useState(1)
  const [fake, setFake] = useState(false)
  const [phase, setPhase] = useState('')
  const [log, setLog] = useState<string[]>([])
  const note = (t: string) => setLog((l) => [`${new Date().toLocaleTimeString()} ${t}`, ...l].slice(0, 6))

  const props: ToolProps = {
    lesson,
    role,
    mode: 'class',
    group,
    record: groups[group] ?? emptyRecord(),
    groups,
    patch: (p) => {
      setGroups((all) => ({ ...all, [group]: { ...(all[group] ?? emptyRecord()), ...p } }))
      note(`저장: ${Object.keys(p).join(', ')}`)
    },
    finish: () => note('finish 호출'),
    home: () => note('home 호출'),
    aid: () => null,
    run: fake
      ? fakeRun
      : () => {
          throw new Error('공용 계산 미연결')
        },
    links: () => [],
    phase,
    setPhase: (v) => {
      setPhase(v)
      note(`진행 신호: ${v}`)
    },
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: '6px 10px', background: '#203C50', color: '#fff', fontSize: 14, alignItems: 'center' }}>
        <b>/lessons/check · 개발 확인용</b>
        <label>차시 <select value={lesson} onChange={(e) => setLesson(Number(e.target.value) as Lesson)}>{LESSONS.map((l) => <option key={l} value={l}>{l}</option>)}<option value={5}>5</option></select></label>
        <label>역할 <select value={role} onChange={(e) => setRole(e.target.value as ToolProps['role'])}><option value="student">학생</option><option value="teacher">교사</option></select></label>
        <label>모둠 <select value={group} onChange={(e) => setGroup(Number(e.target.value))}>{[1, 2, 3, 4, 5, 6, 7, 8].map((g) => <option key={g} value={g}>{g}</option>)}</select></label>
        <label><input type="checkbox" checked={fake} onChange={(e) => setFake(e.target.checked)} /> {FAKE_LABEL}</label>
        <span style={{ opacity: 0.8 }}>{log[0] ?? ''}</span>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <LessonPanel {...props} />
      </div>
    </div>
  )
}
