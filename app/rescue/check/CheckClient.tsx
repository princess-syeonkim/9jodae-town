'use client'

import { useState } from 'react'
import RescuePanel from '../RescuePanel.tsx'
import { emptyRecord } from '../../shared/defaults'
import type { AidProps, Decision, Interview, Record6, Run } from '../../shared/contract.ts'

const run = (id: string): Run => ({
  id, model: 'check', vehicle: 'bus', design: { nodes: [], edges: [], ties: [] }, material: 0,
  peak: null, location: null, outcome: 'compare', profile: [], conditions: '',
})

// 단독 확인용 예시 기록. 실제 수업 데이터가 아니다.
const sample: Record6 = { ...emptyRecord(), labRun: run('a'), history: [run('a'), run('b')], completed: [2] }

export default function CheckClient() {
  const [kind, setKind] = useState<AidProps['kind']>('coach')
  const [lesson, setLesson] = useState<AidProps['lesson']>(4)
  const [group, setGroup] = useState(1)
  const [student, setStudent] = useState('')
  const [log, setLog] = useState<string[]>([])
  const add = (s: string) => setLog((l) => [...l, s])
  return (
    <main style={{ padding: 16, display: 'grid', gap: 8, fontFamily: 'system-ui' }}>
      <h1>구조대 단독 확인 (로컬 전용)</h1>
      <label>역할 <select value={kind} onChange={(e) => setKind(e.target.value as AidProps['kind'])}>
        {['coach', 'resident', 'teacher', 'tour'].map((k) => <option key={k}>{k}</option>)}</select></label>
      <label>차시 <select value={lesson} onChange={(e) => setLesson(Number(e.target.value) as AidProps['lesson'])}>
        {[1, 2, 3, 4, 5, 6].map((k) => <option key={k}>{k}</option>)}</select></label>
      <label>모둠 <select value={group} onChange={(e) => setGroup(Number(e.target.value))}>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((k) => <option key={k}>{k}</option>)}</select></label>
      <label>학생 해석<textarea rows={3} value={student} onChange={(e) => setStudent(e.target.value)} placeholder="가운데가 많이 처진 건 막대가 적어서라고 생각해요" /></label>
      <pre aria-label="이벤트 기록">{log.join('\n')}</pre>
      <RescuePanel
        kind={kind} resident="parent" lesson={lesson} group={group} record={sample} student={student}
        onDecision={(d: Decision) => add(`onDecision ${JSON.stringify(d)}`)}
        onInterview={(v: Interview) => add(`onInterview ${JSON.stringify(v)}`)}
      />
    </main>
  )
}
