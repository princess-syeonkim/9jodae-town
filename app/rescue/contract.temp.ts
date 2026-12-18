// 임시 계약 대체본: app/shared/contract.ts가 생기면 이 파일을 지우고
// 이 폴더의 `./contract.temp.ts` import를 `../shared/contract`로 바꾼다. (type 전용)
export type Lesson = 1 | 2 | 3 | 4 | 5 | 6
export type Vehicle = 'bus' | 'ambulance' | 'truck'
export type Resident = 'parent' | 'merchant' | 'elder' | 'river'
export type Point = { id: string; x: number; y: number }
export type Edge = { a: string; b: string }
export type Design = { nodes: Point[]; edges: Edge[]; ties: string[]; color?: string }
export type Run = {
  id: string
  model: string
  vehicle: Vehicle
  design: Design
  material: number
  peak: number | null
  location: number | null
  outcome: 'compare' | 'pass' | 'limit' | 'unstable' | 'invalid'
  profile: number[]
  conditions: string
}
export type Decision = {
  lesson: Lesson
  student: string
  question: string
  evidence: string
  choice: 'accept' | 'hold' | 'reject'
  reason: string
  change: string
  source: 'live' | 'card'
}
export type Interview = { resident: Resident; ask: string; answer: string; source: 'live' | 'card' }
export type Record6 = {
  marks: { place: string; x: number; y: number; note: string }[]
  problem: string
  interviews: Interview[]
  needs: string
  priority: string
  criteria: string[]
  vehicle: Vehicle | null
  ideas: Design[]
  strategy: string
  prediction: string
  lab?: Design
  labRun?: Run
  interpretation: string
  plan: string
  draft?: Design
  bridgeName?: string
  drivePrediction?: string
  driveInterpretation?: string
  history?: Run[]
  first?: Run
  last?: Run
  decisions: Decision[]
  justification: string
  sdg: string
  proposal: string
  limits: string
  action: string
  reflection: string[]
  notes: Partial<Record<Lesson, string>>
  completed: Lesson[]
}
export type AidProps = {
  kind: 'resident' | 'coach' | 'teacher' | 'tour'
  resident?: Resident
  lesson: Lesson
  group: number
  record: Record6
  student: string
  onDecision: (d: Decision) => void
  onInterview: (v: Interview) => void
}
