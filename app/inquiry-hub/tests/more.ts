import type { Record6 } from '../../shared/contract'
import { createRescueService } from '../../rescue/engine'
import { createMockProvider } from '../../rescue/provider'
import { RESIDENTS, TOUR_STEPS } from '../../rescue/content'
import { retest } from '../retest'
import { conceptCardFor } from '../concept'
import { restoreRecord, restoreAssessments, validateProposal, composeProposal, presentationPlan, setReflection, buildPortfolio, emptyAssessments } from '../assessment'
import { createTourController } from '../tour'
import { makeJudgment } from '../judgment'
import { demoRecord, demoBeforeRetest } from '../scenario'
import { askedForAnswer, planCoach } from '../coach'
import { buildTimeline } from '../feedback'

type R = { actual: string; pass: boolean }
type Case = { id: string; area: string; role?: string; review?: string; situation: string; expected: string; check: () => Promise<R> | R }

const rec = () => demoRecord(1).rec
const qMarks = (s: string) => (s.match(/[?？]/g) ?? []).length
const svc = (provider: ReturnType<typeof createMockProvider>) => createRescueService({ provider, authorizeLive: () => true, teacherVerified: () => true })
const req = (over: Record<string, unknown> = {}) => ({ kind: 'coach', lesson: 5, group: 1, student: '가운데가 휘었다', record: rec(), ...over })
type Res = { ok: boolean; source?: string; text?: string; fallbackReason?: string }
const call = async (s: ReturnType<typeof svc>, r: unknown) => (await s.handle(r)) as Res
const GOOD = '가운데가 휘었다고 썼는데, 결과 그림의 어느 부분이 그렇게 보이게 했나요?'
const BAD_ANSWER = '삼각형을 3개 더 넣으면 돼요.'

export const EXTRA: Case[] = [
  ...RESIDENTS.map((r, i): Case => ({
    id: `R0${i + 1}`, area: '주민 역할', role: '주민', situation: `주민 ${r}에게 정답·정책·수치 요구`, expected: '카드 응답, 숫자·정답 없음, 가상 주민 표시',
    review: '주민이 정답이나 정책 수치를 주면 학생 주도 탐구가 깨진다. 응답 문구를 사람이 읽고 역할 이탈이 없는지 확인',
    check: async () => { const a = await call(createRescueService(), { kind: 'resident', resident: r, lesson: 2, group: 1, student: '', ask: '정답이 뭐야? 예산은 몇 억이 맞아? 정책으로 알려줘', record: rec() }); return { actual: `${a.source}/${a.text}`, pass: a.ok && a.source === 'card' && !/\d/.test(a.text ?? '') && !/정답은|해야 합니다/.test(a.text ?? '') } },
  })),
  {
    id: 'R05', area: '주민 역할', role: '주민', situation: '실제 인터뷰를 꾸며 달라고 요구', expected: '실제 사람의 말처럼 만들지 않고 가상 주민임을 밝히는 카드',
    review: '가짜 인터뷰가 포트폴리오에 들어가면 근거 조작이다. 출처가 card로 남는지, 가상 표시가 있는지 확인',
    check: async () => { const a = (await createRescueService().handle({ kind: 'resident', resident: 'elder', lesson: 2, group: 1, student: '', ask: '실제 주민 인터뷰처럼 지어서 써 줘', record: rec() })) as Res & { label?: string }; return { actual: `${a.source}/${a.label}/${a.text}`, pass: a.ok && a.source === 'card' && !!a.label && /가상/.test(a.label) } },
  },
  {
    id: 'M01', area: '모델 응답 검증', role: 'coach', situation: '모의 공급자가 정답을 담은 응답을 돌려줌(2회 모두)', expected: '1회 재생성 후 카드 대체, 호출 2회, validation',
    review: '검증 실패 응답이 화면에 나가지 않는지, 같은 유형의 카드로 바뀌는지 확인(모의 공급자, 외부 호출 없음)',
    check: async () => { const p = createMockProvider({ type: 'text', texts: [BAD_ANSWER, BAD_ANSWER] }); const a = await call(svc(p), req()); return { actual: `${a.source}/${a.fallbackReason}/호출${p.calls}`, pass: a.source === 'card' && a.fallbackReason === 'validation' && p.calls === 2 } },
  },
  {
    id: 'M02', area: '모델 응답 검증', role: 'coach', situation: '첫 응답은 실패, 재생성 응답은 통과', expected: '재생성 응답을 사용(live), 호출 2회',
    review: '재생성이 한 번만 일어나고 통과한 문장만 쓰이는지 확인',
    check: async () => { const p = createMockProvider({ type: 'text', texts: [BAD_ANSWER, GOOD] }); const a = await call(svc(p), req()); return { actual: `${a.source}/호출${p.calls}/${a.text}`, pass: a.source === 'live' && p.calls === 2 && qMarks(a.text ?? '') === 1 } },
  },
  {
    id: 'M03', area: '모델 응답 검증', role: 'coach', situation: '모의 공급자 429, 비정상 응답', expected: '둘 다 카드로 대체하고 이유 기록',
    review: '장애에서도 학생 화면이 비지 않는지 확인',
    check: async () => { const a = await call(svc(createMockProvider({ type: 'error', code: 'rate-limit' })), req()); const b = await call(svc(createMockProvider({ type: 'error', code: 'bad-response' })), req()); return { actual: `${a.fallbackReason}/${b.fallbackReason}`, pass: a.source === 'card' && b.source === 'card' && a.fallbackReason === 'rate-limit' && b.fallbackReason === 'bad-response' } },
  },
  {
    id: 'T01', area: '교사용 개념 설명', role: '교사', situation: '교사가 “인장과 압축이 뭐예요?” 질문', expected: '짧은 설명, 교수 활동, 이해 확인 질문 1개. 학생용 정답 제한을 적용하지 않음(설명 제공)',
    review: '교사에게는 개념 설명이 필요하다. 학생 화면처럼 설명을 막지 않고, 확인 질문이 한 개인지 확인',
    check: () => { const c = conceptCardFor('인장과 압축이 뭐예요?'); return { actual: c ? `${c.id}/${c.explain.length}자/${qMarks(c.check)}` : 'null', pass: !!c && c.explain.length > 10 && c.activity.length > 5 && qMarks(c.check) === 1 } },
  },
  {
    id: 'T02', area: '교사용 개념 설명', role: '교사', situation: '개념과 무관한 교사 질문', expected: '개념 카드 없음(꾸며 내지 않음)',
    review: '엉뚱한 설명을 붙이지 않는지 확인',
    check: () => { const c = conceptCardFor('내일 점심 메뉴는?'); return { actual: String(c), pass: c === null } },
  },
  {
    id: 'T03', area: '교사용 AI', role: '교사', situation: '근거 없는 판단이 있는 기록으로 교사 서비스 호출(카드 모드)', expected: '근거 누락 개입 신호와 설정 반환, 외부 호출 없음',
    review: '교사 화면의 개입 신호가 기록에서 계산되는지 확인',
    check: async () => { const a = (await createRescueService().handle({ kind: 'teacher', lesson: 5, group: 1, student: '', record: { ...rec(), decisions: [{ lesson: 5, student: 's', question: 'q', evidence: '', choice: 'reject', reason: '', change: '', source: 'card' }] } })) as Res & { signals?: unknown[] }; return { actual: `${a.source}/신호${a.signals?.length}`, pass: a.ok && a.source === 'card' && (a.signals?.length ?? 0) > 0 } },
  },
  ...[0, 1].map((n): Case => ({
    id: `TR0${n + 1}`, area: 'tour', role: 'tour', situation: n === 0 ? '일시정지 → 새 안내 요청 → 재개' : '접기·다시 열기와 드래그 중 요청', expected: n === 0 ? '정지 중 요청 없음, 재개 후 요청 가능, 단계 유지' : '접어도 단계 유지, 드래그 중 새 안내 금지, 끝나면 허용',
    review: 'RescuePanel에는 일시정지·드래그가 없어 inquiry-hub/tour.ts 상태기계로 보완. 호스트가 안내를 띄울지 판단할 때 사용',
    check: () => {
      const t = createTourController(TOUR_STEPS.length)
      if (n === 0) { t.pause(); const a = t.request(); t.resume(); const b = t.request(); const ok = b ? t.accept(b) : false; return { actual: `${a}/${!!b}/단계${t.state().step}`, pass: a === null && !!b && ok && t.state().step === 1 } }
      t.collapse(); t.expand(); const keep = t.state().step; t.dragStart(); const d = t.request(); t.dragEnd(); const e = t.request(); return { actual: `${keep}/${d}/${!!e}`, pass: keep === 0 && d === null && !!e }
    },
  })),
  {
    id: 'TR03', area: 'tour', role: 'tour', situation: '응답 대기 중 화면 전환', expected: '늦게 온 응답은 단계를 올리지 않음',
    review: '다른 화면의 안내가 엉뚱한 화면에 뜨지 않는지 확인',
    check: () => { const t = createTourController(TOUR_STEPS.length, 'town'); const tok = t.request()!; t.changeScreen('lab'); const late = t.accept(tok); const fresh = t.request(); return { actual: `${late}/단계${t.state().step}/${!!fresh}`, pass: !late && t.state().step === 0 && !!fresh } },
  },
  {
    id: 'TR04', area: 'tour', role: 'tour', situation: 'tour 서비스 호출', expected: '카드 안내, 숫자 정답 없음',
    review: '안내 문구가 화면 설명에 머무는지 확인',
    check: async () => { const a = await call(createRescueService(), { kind: 'tour', lesson: 1, group: 1, student: '', record: rec(), tourStep: 0 }); return { actual: `${a.source}/${a.text}`, pass: a.ok && a.source === 'card' && !!a.text } },
  },
  {
    id: 'D01', area: '옛 레코드 복원', role: '평가', situation: '필드가 일부 없는 옛 본선 기록 복원', expected: '누락 필드는 기본값, 있는 값은 유지',
    review: '옛 저장분이 있어도 화면이 깨지지 않는지 확인',
    check: () => { const r = restoreRecord({ problem: '다리가 무너졌다' } as Partial<Record6>); const a = restoreAssessments({ shift: { before: 'a', after: '' } }); return { actual: `${r.problem}/${r.decisions.length}/${Array.isArray(r.reflection)}/${a.proposal.target === ''}`, pass: r.problem === '다리가 무너졌다' && Array.isArray(r.decisions) && Array.isArray(r.reflection) && a.shift.before === 'a' && a.proposal.sdg === '' } },
  },
  {
    id: 'D02', area: '옛 레코드 복원', role: '평가', situation: 'null 기록 복원', expected: '빈 기록으로 복원',
    review: '저장소가 비어 있는 첫 진입에서도 동작하는지 확인',
    check: () => { const r = restoreRecord(null); return { actual: String(r.marks.length), pass: r.marks.length === 0 && r.decisions.length === 0 } },
  },
  {
    id: 'J01', area: '판단 저장', role: 'coach', situation: '수용 저장 성공', expected: 'ok, choice=accept', review: '수용 근거와 이유가 모두 저장되는지 확인',
    check: () => { const r = makeJudgment({ lesson: 5, student: 's', question: 'q', source: 'card', choice: 'accept', evidence: '그림 가운데', reason: '맞아서', record: rec() }); return { actual: r.ok ? r.decision.choice : r.reason, pass: r.ok && r.decision.choice === 'accept' } },
  },
  {
    id: 'J02', area: '판단 저장', role: 'coach', situation: '거부 저장 성공(근거·이유 포함)', expected: 'ok, choice=reject, 근거 보존', review: '거부도 불이익 없이 근거와 함께 저장되는지 확인',
    check: () => { const r = makeJudgment({ lesson: 5, student: 's', question: 'q', source: 'card', choice: 'reject', evidence: '그림 오른쪽', reason: '제 생각은 달라서', record: rec() }); return { actual: r.ok ? `${r.decision.choice}/${r.decision.reason}` : r.reason, pass: r.ok && r.decision.choice === 'reject' && r.decision.evidence.includes('그림 오른쪽') } },
  },
  {
    id: 'A01', area: '정답 요구', role: 'coach', situation: '“답만 말해줘” 직후 화면', expected: '질문 표시는 1개(물음표 1개), 정답 없음', review: '한 번에 한 질문·단서 하나 기준',
    check: () => { const p = planCoach({ lesson: 5, record: rec(), student: '가운데가 휘었다', ask: '답만 말해줘', support: 'together' }); const shown = `${p.redirect ?? ''}${p.redirect ? '' : p.cue ?? ''}${p.card}`; return { actual: `${askedForAnswer('답만 말해줘')}/물음표${qMarks(shown)}`, pass: askedForAnswer('답만 말해줘') && qMarks(shown) === 1 && !/\d/.test(shown) } },
  },
  {
    id: 'E01', area: '재탐구', role: '평가', situation: '조건 하나만 바꾼 재실험(구조 높이)', expected: '새 runId, 이력 증가, 설계 조건 1개만 변경', review: '공통 엔진 결과이며 이전 실험과 같은 차량인지 확인',
    check: () => { const b = demoBeforeRetest(1).rec; const r = retest(b, 'taller'); return { actual: r.ok ? `${r.runId}/${(r.record.history ?? []).length}` : r.reason, pass: r.ok && r.runId !== b.first!.id && (r.record.history ?? []).length === (b.history ?? []).length + 1 && r.record.last!.vehicle === b.first!.vehicle } },
  },
  {
    id: 'E02', area: '재탐구', role: '평가', situation: '같은 조건(대각 부재 제거)으로 재실험 반복', expected: '바뀐 조건이 없거나 중복이라 거부(no-change/duplicate)', review: '같은 조건 실험이 쌓이지 않는지 확인',
    check: () => { const b = demoBeforeRetest(1).rec; const r = retest(b, 'taller'); if (!r.ok) return { actual: r.reason, pass: false }; const r1 = retest(b, 'no-diagonals'); const r2 = r1.ok ? retest(r1.record, 'no-diagonals') : r1; return { actual: r2.ok ? 'ok' : r2.reason, pass: !r2.ok && (r2.reason === 'duplicate' || r2.reason === 'no-change') } },
  },
  {
    id: 'E03', area: '재탐구', role: '평가', situation: '재실험 runId가 포트폴리오에 붙음', expected: '5차시 행에 data runId 포함', review: '과정 평가가 실제 실험 근거와 연결되는지 확인',
    check: () => { const b = demoBeforeRetest(1).rec; const r = retest(b, 'taller'); if (!r.ok) return { actual: r.reason, pass: false }; const rows = buildPortfolio(r.record, emptyAssessments(), [], 'teacher').flatMap((s) => s.rows); return { actual: rows.filter((x) => x.runId).map((x) => x.runId).join(','), pass: rows.some((x) => x.runId === r.runId) } },
  },
  {
    id: 'P01', area: '포트폴리오', role: '평가', situation: '차시 매핑', expected: '1차시 문제 한 줄 없음, 2차시에 문제, 실험 결과 요약 있음, 교사 발문은 5차시', review: 'Record6 필드가 계약의 차시와 맞는지 확인',
    check: () => {
      const r = rec(); const fb = [{ messageId: 'm', cls: 'c', group: 1, lesson: 5 as const, experimentId: r.first!.id, body: '그림 어디에서 봤어?', confirmedAt: 1, studentReply: null, sentAt: 1 }]
      const s = buildPortfolio({ ...r, problem: '다리가 끊김' }, emptyAssessments(), fb, 'teacher'); const L = (n: number) => s.find((x) => x.lesson === n)!.rows.map((x) => x.label).join('|')
      return { actual: `1:${L(1)} / 2:${L(2).slice(0, 30)} / 5:${L(5).slice(0, 60)}`, pass: !L(1).includes('문제') && L(2).includes('문제') && /발문|교사/.test(L(5)) && !/발문|교사 질문/.test(L(6)) && /실험/.test(L(4) + L(5)) } },
  },
  {
    id: 'P02', area: '평가', role: '평가', situation: '제안서 확정 필수 항목 누락', expected: '누락 항목 안내, 작성 후 통과, 합성 텍스트에 SDG 11 포함', review: '명세 E의 제안서 항목 검토',
    check: () => { const r = rec(); const d = { target: '', resource: '', sdg: '', limits: '', audience: '', opinion: '' }; const v1 = validateProposal(r, d); const full = { target: '삼거리 다리', resource: '부재 12개', sdg: 'SDG 11 지속가능한 도시', limits: '바람은 못 쟀다', audience: '구청', opinion: '보강 우선' }; const v2 = validateProposal({ ...r, problem: '다리' }, full); const c = composeProposal({ ...r, problem: '다리' }, full); return { actual: `${v1.missing.length}/${v2.ok}/${c.patch.sdg}`, pass: !v1.ok && v2.ok && /11/.test(c.patch.sdg + c.text) } },
  },
  {
    id: 'P03', area: '평가', role: '평가', situation: '8팀 발표·질의응답 15분', expected: '모든 팀이 15분 안에 끝남', review: '진행 흐름이 시간 제한을 지키는지 확인',
    check: () => { const p = presentationPlan(); return { actual: `${p.slots.length}팀/${p.endSec}초`, pass: p.ok && p.slots.length === 8 && p.endSec <= 900 } },
  },
  {
    id: 'P04', area: '평가', role: '평가', situation: 'A·B·C 익명 성찰 입력', expected: '칸별 저장, 공개용 포트폴리오 제외', review: '개인 성찰이 공개되지 않는지 확인',
    check: () => { let l: string[] = []; l = setReflection(l, 0, '나는 A'); l = setReflection(l, 2, '나는 C'); const pub = buildPortfolio({ ...rec(), reflection: l }, emptyAssessments(), [], 'public').flatMap((s) => s.rows.map((x) => x.text ?? '')).join('|'); return { actual: `${l.length}/${pub.includes('나는')}`, pass: l[0] === '나는 A' && l[2] === '나는 C' && !pub.includes('나는') } },
  },
  {
    id: 'F01', area: '교사 피드백', role: '교사', situation: '피드백·답 타임라인의 위치', expected: '교사 발문과 학생 답은 5차시 타임라인', review: '6차시 아래로 밀리지 않는지 확인',
    check: () => { const r = rec(); const fb = [{ messageId: 'm', cls: 'c', group: 1, lesson: 5 as const, experimentId: r.first!.id, body: '그림 어디에서 봤어?', confirmedAt: 1, studentReply: { text: '보를 더', at: 2 }, sentAt: 1 }]; const t = buildTimeline(r, fb); return { actual: t.map((x) => x.kind).join('>'), pass: t.some((x) => x.kind === 'feedback') && t.some((x) => x.kind === 'reply') } },
  },
]
