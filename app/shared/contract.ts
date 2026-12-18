// BRIDGE TOWN 공통 계약: 공통 기반·수업 모듈·AI 구조대가 함께 쓰는 유일한 타입 원본.
// 필드는 선택 필드로만 추가해 이미 저장된 localStorage 기록과 호환을 유지한다.
export type Lesson = 1 | 2 | 3 | 4 | 5 | 6
export type Vehicle = 'bus' | 'ambulance' | 'truck'
export type Resident = 'parent' | 'merchant' | 'elder' | 'river'
/** 설계 격자 절점: 좌측 하단 기준 x 0~12, y 0~5 (정수, 1칸 = 1m) */
export type Point = { id: string; x: number; y: number }
export type Edge = { a: string; b: string }
export type Design = { nodes: Point[]; edges: Edge[]; ties: string[]; color?: string }
/**
 * 공통 구조해석 결과(교육용 2D 상대 비교).
 * - profile: 도로 x = 0, 2, 4, 6, 8, 10, 12 의 7개 표본, 아래 방향 처짐이 양수(상대 변위 단위)
 * - location: 가장 크게 처진 도로 절점의 격자 x 좌표
 * - outcome: compare·pass·limit = 정상 계산(limit은 재료 한도 초과), unstable·invalid = 계산 불가
 * - 계산 불가이면 peak·location은 null, profile은 []
 */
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
  /** 학습 지원 단계: 1 비교 단서 · 2 짧은 질문 · 3 스스로 판단 (이전 기록에는 없음) */
  level?: 1 | 2 | 3
}
export type Interview = { resident: Resident; ask: string; answer: string; source: 'live' | 'card' }
export type Record6 = {
  /** 1차시 지도 표시: 좌측 상단 기준 0~1 */
  marks: { place: string; x: number; y: number; note: string }[]
  problem: string
  interviews: Interview[]
  needs: string
  priority: string
  criteria: string[]
  vehicle: Vehicle | null
  /** 3차시 설계 대안. ideas[0]이 선택한 대안 */
  ideas: Design[]
  strategy: string
  prediction: string
  /** 4차시 정상 계산된 공통 실험 설계·결과(함께 저장) */
  lab?: Design
  labRun?: Run
  /** 4차시 최신 작업 설계(계산 성공 여부와 무관하게 보존) */
  labDraft?: Design
  /** 4차시 마지막 실험 시도(invalid·unstable 포함) */
  labTry?: Run
  /** 4차시 실험 해석·개선 계획 */
  interpretation: string
  plan: string
  /** 5차시 작업 설계 */
  draft?: Design
  bridgeName?: string
  drivePrediction?: string
  driveInterpretation?: string
  /** 5차시 개선 계획(4차시 plan과 별도 보존) */
  drivePlan?: string
  /** 5차시 개선 근거(같은 차량 재실험 비교). 6차시 목표 판정 justification과 별도 보존 */
  driveJustification?: string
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
  /** inline: 수업 화면의 지정 영역 안에 펼쳐 표시 · dock: 화면 구석 접이식(기본) */
  placement?: 'dock' | 'inline'
}
/** 교사 평가(공통 평가 요소별 상·중·하). 교사 화면에서만 기록한다. */
export type Level = '상' | '중' | '하'
export type Criterion = 'problem' | 'principle' | 'evidence' | 'social'
export type Assessment = { levels: Partial<Record<Criterion, Level>>; note: string; at: number }
export type ToolProps = {
  lesson: Lesson
  role: 'teacher' | 'student'
  mode: 'class' | 'free' | 'guided' | 'preview'
  group: number
  record: Record6
  groups: Partial<Record<number, Record6>>
  patch: (p: Partial<Record6>) => void
  finish: () => void
  home: () => void
  aid: (p: Pick<AidProps, 'kind' | 'resident' | 'student'>) => import('react').ReactNode
  run: (d: Design, v: Vehicle) => Run
  links: (r: Record6) => string[]
  /** 교사 진행 신호 "L{n}:{stepId}" */
  phase: string
  setPhase: (s: string) => void
  /** 교사 평가 저장소(교사 화면에서만 주입) */
  assess?: { get: (group: number) => Assessment | undefined; set: (group: number, a: Assessment) => void }
}
