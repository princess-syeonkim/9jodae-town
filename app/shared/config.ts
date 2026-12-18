/** 공용 해석·재료 설정. 한 곳에서만 수정한다. 실제 차량 제원이나 실제 교량 강도를 뜻하지 않는다. */
import type { Criterion, Decision, Level, Vehicle } from './contract'

export const ENGINE_VERSION = 'pin-truss-2d-v1'
export const EA = 1
/** 상대 하중(비교 전용). 실제 차량 제원 아님. */
export const VEHICLE_LOAD: Record<Vehicle, number> = { bus: 1, ambulance: 0.6, truck: 1.5 }
export const VEHICLE_LABEL: Record<Vehicle, string> = { bus: '버스', ambulance: '구급차', truck: '트럭' }
export const DISPLACEMENT_UNIT = '상대 변위 단위'
export const WIDTH_M = 2
export const CELL_M = 1
export const FIXED_CROSSBEAMS = 7
export const MATERIAL_LIMIT_M = 150
/** 캘리브레이션 전에는 null: 통과를 단정하지 않고 '비교 전용'으로만 표시한다. */
export const PASS_PEAK_THRESHOLD: number | null = null
export const SINGULAR_TOLERANCE = 1e-9
export const COMPARISON_NOTE = '교육용 2D 상대 비교 · 입체 연결과 홍수 영향은 해석하지 않아요'
export const LOAD_NODE_XS = [2, 4, 6, 8, 10]
export const DECK_XS = [0, 2, 4, 6, 8, 10, 12]
/** AI 질문에 대한 학생 판단과 응답 출처의 화면 표기 */
export const CHOICE_LABEL: Record<Decision['choice'], string> = { accept: '수용', hold: '보류', reject: '거부' }
export const SOURCE_LABEL: Record<Decision['source'], string> = { live: 'AI 연결', card: '질문 카드' }
/** 공통 평가 요소: 모둠별 성공 기준이 달라도 모든 모둠에 같은 준거로 본다. 판단은 교사가 한다. */
export const CRITERIA: { id: Criterion; label: string }[] = [
  { id: 'problem', label: '문제 정의' },
  { id: 'principle', label: '구조 원리 적용' },
  { id: 'evidence', label: '근거 기반 개선과 판단' },
  { id: 'social', label: '사회적 타당성·지속가능성' },
]
export const ASSESS_LEVELS: Level[] = ['상', '중', '하']
