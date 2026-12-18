import type { Design, Record6, Run, ToolProps, Vehicle } from '../shared/contract'
import { DECK_XS } from '../shared/config'
import {
  appendAttempt, changeSummary, cloneDesign, cloneRun, diffDesign, drivePatch, isBackupFrom, isNormal, isRunShape, isVehicle,
  labPatch, NOTE, noteField, startDrive, targetOf, type Backup, type Start, type StartInput,
} from './model'

// ───────── 단계 ─────────
export type L4Step = 'intro' | 'design' | 'present' | 'test' | 'interpret' | 'plan'
export type L5Step = 'prep' | 'draw' | 'connect' | 'create' | 'drive' | 'interpret' | 'improve' | 'compare'
export type StepDef<S extends string> = { id: S; label: string; min: number; phase: string; task: string }

/** 45분: 도입 5 · 설계 12 · 발표 5 · 공동 실험 15 · 해석과 구조대 5 · 개선 계획 3. 교사 신호는 공통 단계 ID를 따른다. */
export const L4_STEPS: StepDef<L4Step>[] = [
  { id: 'intro', label: '도입', min: 5, phase: 'L4:design', task: '고른 설계안과 오늘의 규칙을 확인해요' },
  { id: 'design', label: '설계', min: 12, phase: 'L4:design', task: '격자 두 점을 눌러 부재를 이어요' },
  { id: 'present', label: '발표', min: 5, phase: 'L4:present', task: '우리 다리의 전략을 소개해요' },
  { id: 'test', label: '공동 실험', min: 15, phase: 'L4:test', task: '모두 같은 통학버스·하중·배율로 실험해요' },
  { id: 'interpret', label: '해석·구조대', min: 5, phase: 'L4:compare', task: '많이 처진 곳과 그 까닭을 적어요' },
  { id: 'plan', label: '개선 계획', min: 3, phase: 'L4:compare', task: '5차시에 바꿀 점을 정해요' },
]

/** 45분: 복원과 목표 3 · 입체 제작 10(DRAW 4·CONNECT 3·CREATE 3) · 예측과 주행 5 · 해석과 AI 질문 7 · 개선·재실험 13 · 비교·제출 7. */
export const L5_STEPS: StepDef<L5Step>[] = [
  { id: 'prep', label: '복원·목표', min: 3, phase: 'L5:prep', task: '지난 설계를 불러오고 목표 차량을 확인해요' },
  { id: 'draw', label: 'DRAW', min: 4, phase: 'L5:draw', task: '옆면 모양을 빠르게 고쳐요' },
  { id: 'connect', label: 'CONNECT', min: 3, phase: 'L5:connect', task: '양쪽 옆면을 가로보로 이어요' },
  { id: 'create', label: 'CREATE', min: 3, phase: 'L5:create', task: '이름과 색을 정해요. 건너뛰어도 돼요' },
  { id: 'drive', label: 'DRIVE', min: 5, phase: 'L5:drive', task: '예상을 먼저 적고 차량을 보내요' },
  { id: 'interpret', label: '해석·질문', min: 7, phase: 'L5:drive', task: '결과를 해석하고 질문을 받아요' },
  { id: 'improve', label: '개선·재실험', min: 13, phase: 'L5:improve', task: '바꿀 곳을 정하고 다시 시험해요' },
  { id: 'compare', label: '비교·제출', min: 7, phase: 'L5:improve', task: '전후를 비교하고 이유를 적어 제출해요' },
]

/** 교사 신호(단계 ID)가 바뀌면 그 단계의 첫 활동으로 간다. 모르는 신호는 무시한다. */
export function stepForPhase<S extends string>(steps: StepDef<S>[], phase: string): S | null {
  return steps.find((s) => s.phase === phase)?.id ?? null
}

/** 교사 화면용: 같은 신호(phase)를 쓰는 활동을 하나로 묶는다. id는 신호 ID, 분은 합한다. */
export function phaseSteps<S extends string>(steps: StepDef<S>[]): StepDef<string>[] {
  const out: StepDef<string>[] = []
  for (const d of steps) {
    const last = out[out.length - 1]
    if (last && last.phase === d.phase) out[out.length - 1] = { ...last, label: `${last.label}·${d.label}`, min: last.min + d.min, task: `${last.task} → ${d.task}` }
    else out.push({ id: d.phase, label: d.label, min: d.min, phase: d.phase, task: d.task })
  }
  return out
}

// ───────── 표시 배율 ─────────
/** 모든 모둠이 같은 배율로 본다: 처짐 그래프 0~60 상대 변위 단위, 입체 변형은 1단위당 0.03m 과장. */
export const DISPLAY = { id: 'fixed-60', chartMax: 60, deform: 0.03 }

/** 그래프 범위를 넘는 처짐은 모양 전체를 같은 비율로 줄여 보여 주고 '범위 밖'으로 알린다. */
export function deformFactor(peak: number | null): { factor: number; clipped: boolean } {
  if (peak === null || !(peak > DISPLAY.chartMax)) return { factor: DISPLAY.deform, clipped: false }
  return { factor: (DISPLAY.deform * DISPLAY.chartMax) / peak, clipped: true }
}

/** 최대 처짐과 사실상 같은 위치(x m)를 모두 돌려준다. 좌우 대칭 구조에서 한쪽만 고르는 착시를 막는다. */
export function peakXs(run: Run): number[] {
  const peak = run.peak
  if (peak === null || run.profile.length !== DECK_XS.length) return []
  const tol = Math.abs(peak) * 1e-6 + 1e-9
  return DECK_XS.filter((_, i) => Math.abs(run.profile[i] - peak) <= tol)
}

// ───────── 차량 ─────────
export const VEHICLE_NAME: Record<Vehicle, string> = { bus: '통학버스', ambulance: '구급차', truck: '화물차' }
export const VEHICLE_ROLE: Record<Vehicle, string> = { bus: '통학·주민 이동', ambulance: '응급 이송', truck: '화물·복구 자재' }

/** 목표 차량이 비어 있을 때만 5차시에서 정한다. 2차시 선택과 최초 정상 계산의 차량은 바꾸지 않는다. */
export function chooseTarget(r: Pick<Record6, 'vehicle' | 'first'>, v: Vehicle): Partial<Record6> | null {
  return targetOf(r) === null ? { vehicle: v } : null
}

// ───────── 저장 경로 ─────────
/** host: 호스트 저장소가 단일 원본. sandbox: 교사 임시 시연·교사 체험은 화면 안에서만. readonly: 수업 중 교사 화면. */
export type WriteMode = 'host' | 'sandbox' | 'readonly'
export function writeModeOf(role: ToolProps['role'], mode: ToolProps['mode']): WriteMode {
  if (mode === 'preview') return 'sandbox'
  if (role === 'teacher') return mode === 'class' ? 'readonly' : 'sandbox'
  return 'host'
}

export type Outbox = {
  /** 보내기에 실패하면 내용을 모아 두었다가 다음 저장이나 다시 시도 때 함께 보낸다. */
  send(p: Partial<Record6>): boolean
  retry(): boolean
  pending(): Partial<Record6> | null
  error(): string | null
}
export function createOutbox(write: (p: Partial<Record6>) => void): Outbox {
  let pending: Partial<Record6> | null = null
  let error: string | null = null
  const send = (p: Partial<Record6>) => {
    const all = pending ? { ...pending, ...p } : p
    try {
      write(all)
      pending = null
      error = null
      return true
    } catch (e) {
      pending = all
      error = e instanceof Error ? e.message : String(e)
      return false
    }
  }
  return {
    send,
    retry: () => (pending ? send({}) : true),
    pending: () => pending,
    error: () => error,
  }
}

/**
 * 화면과 저장소 사이의 관문. get()은 내가 보낸 패치까지 반영한 최신 기록이라
 * 연달아 일어나는 기록(시도 목록 추가 등)이 서로를 덮지 않는다.
 * host: 호스트 기록 + 아직 못 보낸 패치. sandbox: 처음 받은 기록의 화면 안 사본. readonly: 호스트 기록만.
 */
export type Gateway = {
  readonly mode: WriteMode
  get(): Record6
  sync(r: Record6): void
  patch(p: Partial<Record6>): boolean
  retry(): boolean
  pending(): Partial<Record6> | null
  error(): string | null
  subscribe(fn: () => void): () => void
}
export function createGateway(mode: WriteMode, initial: Record6, write: (p: Partial<Record6>) => void): Gateway {
  let mirror = initial
  const outbox = createOutbox(write)
  const subs = new Set<() => void>()
  const emit = () => { for (const f of subs) f() }
  return {
    mode,
    get: () => mirror,
    sync(r) {
      if (mode === 'sandbox') return
      const p = outbox.pending()
      const next = p ? { ...r, ...p } : r
      if (next === mirror) return
      mirror = next
      emit()
    },
    patch(p) {
      if (mode === 'readonly') return false
      mirror = { ...mirror, ...p }
      const ok = mode === 'host' ? outbox.send(p) : true
      emit()
      return ok
    },
    retry() {
      const ok = outbox.retry()
      emit()
      return ok
    },
    pending: () => outbox.pending(),
    error: () => outbox.error(),
    subscribe(fn) {
      subs.add(fn)
      return () => { subs.delete(fn) }
    },
  }
}

// ───────── 기록 규칙 ─────────
/** 엔진 캐시가 돌려준 design에는 예전 색이 남을 수 있어 기록 직전 현재 색으로 맞춘다. 구조와 결과 값은 그대로. */
export function stampColor(run: Run, design: Design): Run {
  const r = cloneRun(run)
  if (design.color) r.design.color = design.color
  else delete r.design.color
  return r
}

/** 4차시 공동 실험 결과: lab·labRun만 쓴다(깊은 복사). 시도 목록은 선택형 어댑터에 남긴다. */
export function recordLab(design: Design, run: Run, attempts: Run[] | undefined): { patch: { lab: Design; labRun: Run }; attempts: Run[] } {
  const stamped = stampColor(run, design)
  return { patch: labPatch(design, stamped), attempts: appendAttempt(attempts, stamped) }
}

/** 5차시 주행 결과: history·first·last만 쓴다. 4차시 필드와 2차시 차량은 건드리지 않는다. */
export function recordDrive(r: Pick<Record6, 'history' | 'first' | 'vehicle'>, run: Run, design: Design): Partial<Record6> {
  return drivePatch(r, stampColor(run, design))
}

export type DriveEntry = { start: Start; patch: { draft: Design } | null; corrupt: boolean }
/**
 * 5차시 진입. 반드시 저장소에서 받은 그대로의 기록(손상 가능)을 넘긴다.
 * draft가 없을 때(최초 진입)만 고른 도면을 깊은 복사해 draft로 한 번 저장한다.
 * draft가 손상됐으면 저장하지 않고 corrupt로 알린다. 화면은 원본을 백업·안내한 뒤 첫 편집 때 대체한다.
 */
export function enterDrive(r: StartInput): DriveEntry {
  const start = startDrive(r)
  const missing = r.draft === undefined || r.draft === null
  const corrupt = !missing && (start.source !== 'draft' || start.fixes.length > 0)
  return { start, patch: missing ? { draft: cloneDesign(start.design) } : null, corrupt }
}

/** 목표 차량 결과와 탐색 결과를 나눈다. 탐색은 목표 비교 자료에 섞지 않는다. */
export function splitHistory(r: Pick<Record6, 'history' | 'first' | 'vehicle'>): { target: Run[]; explore: Run[] } {
  const t = targetOf(r)
  const list = r.history ?? []
  return { target: list.filter((h) => h.vehicle === t), explore: list.filter((h) => h.vehicle !== t) }
}

export type DriveTexts = { prediction: string; interpretation: string; where: string; effect: string; reason: string }
/** 6차시로 넘기기 전에 부족한 근거를 알려 준다. 제출은 막지 않는다. 글은 화면에서 지금 편집 중인 값을 넘긴다. */
export function evidenceGaps(r: Pick<Record6, 'first' | 'last'>, texts: DriveTexts): string[] {
  const out: string[] = []
  if (!r.first) out.push('목표 차량의 정상 계산 결과가 아직 없어요.')
  else if (!r.last) out.push('개선 후 재실험 결과가 아직 없어요.')
  else {
    const s = changeSummary(r.first, r.last)
    if (s.diff && s.diff.count === 0) out.push('구조를 바꾼 재실험이 아니에요. 색만 바꾼 것은 개선으로 세지 않아요.')
    if (s.verdict && !s.verdict.fair) out.push(s.verdict.text)
  }
  if (!texts.prediction.trim()) out.push('주행 전 예상이 비어 있어요.')
  if (!texts.interpretation.trim()) out.push('결과 해석이 비어 있어요.')
  if (!texts.where.trim() || !texts.effect.trim()) out.push('바꿀 위치나 예상 효과가 비어 있어요.')
  if (!texts.reason.trim()) out.push('최종 이유가 비어 있어요.')
  return out
}

/** 설계가 마지막 실험 뒤에 바뀌었는지(색 제외). */
export function staleAgainst(design: Design, run: Run | undefined | null): boolean {
  if (!run) return false
  return diffDesign(run.design, design).count > 0
}

// ───────── 선택형 어댑터(공통 Record6에 없는 보조 저장) ─────────
/** 호스트가 extras/onExtras를 넘기면 거기에, 아니면 화면이 살아 있는 동안만 둔다(HANDOFF의 호스트 변경 제안 참고). */
export type StudioExtras = {
  v: 1
  /** 4차시 공동 실험의 모든 시도(공통 labRun은 최신 하나뿐). */
  lab4Runs?: Run[]
  /** 손상된 저장 도면 원본. 대체하기 전에 남긴다. */
  backups?: Backup[]
}

const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)
const isBackup = (v: unknown): v is Backup => {
  if (typeof v !== 'object' || v === null) return false
  return isBackupFrom(Reflect.get(v, 'from')) && typeof Reflect.get(v, 'raw') === 'string' && typeof Reflect.get(v, 'reason') === 'string'
}

/** 호스트가 보관해 준 보조 값을 검사해 읽는다. 손상된 항목은 버린다. */
export function readExtras(raw: unknown): StudioExtras {
  const out: StudioExtras = { v: 1 }
  if (typeof raw !== 'object' || raw === null) return out
  const runs: unknown = Reflect.get(raw, 'lab4Runs')
  if (Array.isArray(runs)) out.lab4Runs = runs.filter(isRunShape)
  const backups: unknown = Reflect.get(raw, 'backups')
  if (Array.isArray(backups)) out.backups = backups.filter(isBackup)
  return out
}

/** 백업은 같은 원본을 두 번 쌓지 않는다. */
export function addBackups(list: Backup[] | undefined, more: Backup[]): Backup[] {
  const out = (list ?? []).slice()
  for (const b of more) if (!out.some((o) => o.from === b.from && o.raw === b.raw)) out.push(b)
  return out
}

/** ToolProps 밖에서 호스트가 선택적으로 넘기는 값. 모두 없어도 화면은 동작한다. */
export type StudioHostProps = {
  /** 저장소에서 받은 그대로의 기록(손상 가능). 시작 도면과 백업 판단에만 쓴다. 없으면 record를 쓴다. */
  raw?: unknown
  /** 공통 Record6에 없는 보조 저장. 호스트가 보관해 주면 재진입 뒤에도 남는다. */
  extras?: unknown
  onExtras?: (e: StudioExtras) => void
  /** 교사가 고른 수치 공개 여부. 없으면 화면 안 상태(기본 숨김). */
  revealNumbers?: boolean
  onRevealNumbers?: (v: boolean) => void
  /** 검사용: 입체 보기 실패를 흉내 낸다. */
  viewerFail?: boolean
}
export type StudioProps = ToolProps & StudioHostProps

// ───────── 색 ─────────
export const DEFAULT_MEMBER = '#8a6a46'
export const DEFAULT_ROAD = '#56636e'
export const MEMBER_COLORS = ['#8a6a46', '#22675b', '#d9952b', '#c45a4a', '#3d6f99', '#6e8b3d']
export const ROAD_COLORS = ['#56636e', '#7b6a58', '#3f4d5a', '#8c7a62']
/** 색 견본의 읽기 이름(화면 읽기 프로그램·안내 글). */
export const COLOR_NAME: Record<string, string> = {
  '#8a6a46': '나무 갈색', '#22675b': '숲 초록', '#d9952b': '꿀 노랑', '#c45a4a': '벽돌 빨강', '#3d6f99': '겨울 파랑', '#6e8b3d': '올리브',
  '#56636e': '아스팔트 회색', '#7b6a58': '흙길 갈색', '#3f4d5a': '짙은 회색', '#8c7a62': '모래 갈색',
}
export const colorName = (c: string) => COLOR_NAME[c.toLowerCase()] ?? c
export const safeColor = (c: unknown, fallback: string) => (isHex(c) ? c : fallback)
/** 5차시 CREATE의 도로 색은 notes[5] '도로 색'에 둔다(공통 Design에는 부재 색 하나뿐). */
export const roadColorOf = (notes5: string | undefined) => safeColor(noteField(notes5, NOTE.road), DEFAULT_ROAD)

export { isNormal, isVehicle }
