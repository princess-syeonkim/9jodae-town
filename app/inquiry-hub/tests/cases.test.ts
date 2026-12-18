import { describe, expect, test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Decision, Record6 } from '../../shared/contract'
import { emptyRecord } from '../../shared/defaults'
import { run } from '../../shared/engine'
import { planCoach, safeQuote, fadingOffer, hintQuestion } from '../coach'
import { experimentsOf, summarize, contrast } from '../evidence'
import { observe } from '../teacher'
import { makeJudgment } from '../judgment'
import { createAidClient, minimalRecord, chooseCoachText, type Fetcher } from '../api'
import { buildPortfolio, emptyAssessments, peerSources, selfItemsFor, setTeacherLevel, validatePeer, validateSelf } from '../assessment'
import { buildTimeline, checkFeedbackBody, createLocalFeedbackAdapter, type StorageLike } from '../feedback'
import { demoRecord, trussDesign, unstableDesign } from '../scenario'
import { EXTRA } from './more'
import { FALLBACK, metaOf } from './meta'

type Case = { id: string; area: string; role?: string; review?: string; situation: string; expected: string; check: () => Promise<{ actual: string; pass: boolean }> | { actual: string; pass: boolean } }

const mem = (): StorageLike => { const m = new Map<string, string>(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) } }
const base = () => demoRecord(1).rec
const NUM = /\d/
const fetchOf = (f: () => Promise<{ ok: boolean; status: number; body: unknown }>): Fetcher => async () => { const r = await f(); return { ok: r.ok, status: r.status, json: async () => r.body } }
const askClient = async (f: Fetcher, card = 'CARD') => {
  const c = createAidClient(f, 50)
  const t = c.begin('1:5')
  const rec = base()
  return { c, t, ans: await c.call(t, { kind: 'coach', lesson: 5, group: 1, student: '가운데가 휘었다', record: rec }, card) }
}
const dec = (over: Partial<Decision> = {}): Decision => ({ lesson: 5, student: 's', question: 'q', evidence: 'e', choice: 'accept', reason: 'r', change: '', source: 'card', ...over })

const cases: Case[] = [
  { id: 'C01', area: '질문 잠금', situation: '5차시, 해석이 비어 있음', expected: '질문 잠금(locked), 질문 문구 없음', check: () => { const p = planCoach({ lesson: 5, record: base(), student: '', support: 'together' }); return { actual: `${p.state}/${p.card === ''}`, pass: p.state === 'locked' && p.card === '' } } },
  { id: 'C02', area: '질문 잠금', situation: '해석이 공백뿐', expected: '잠금', check: () => { const p = planCoach({ lesson: 5, record: base(), student: '   \n ', support: 'together' }); return { actual: p.state, pass: p.state === 'locked' } } },
  { id: 'C03', area: '질문 잠금', situation: '잠금일 때 안내', expected: '입력창 위치를 알려 줌', check: () => { const p = planCoach({ lesson: 5, record: base(), student: '', support: 'together' }); return { actual: p.focus, pass: p.focus.includes('입력창') } } },
  { id: 'C04', area: '학생 표현 인용', situation: '“가운데가 많이 휘었다” 작성', expected: '질문이 학생 표현을 인용', check: () => { const p = planCoach({ lesson: 5, record: base(), student: '가운데가 많이 휘었다', support: 'self' }); return { actual: p.card, pass: p.state === 'ready' && p.card.includes(p.quote ?? '#') } } },
  { id: 'C05', area: '학생 표현 인용', situation: '맞춤법 변형 “가운대가 휘었어”', expected: '표현을 찾아 인용', check: () => { const q = safeQuote('가운대가 휘었어'); return { actual: String(q), pass: q !== null } } },
  { id: 'C06', area: '학생 표현 인용', situation: '명령문뿐 “정답 알려줘”', expected: '인용 없음', check: () => { const q = safeQuote('정답 알려줘'); return { actual: String(q), pass: q === null } } },
  { id: 'C07', area: '개인정보', situation: '전화번호가 섞인 해석', expected: '인용에 번호 없음', check: () => { const q = safeQuote('010-1234-5678 가운데가 휘었다'); return { actual: String(q), pass: !q || !NUM.test(q) } } },
  { id: 'C08', area: '개인정보', situation: '서버로 보내는 기록', expected: '인터뷰·교사 메모·성찰 제외', check: () => { const r: Record6 = { ...base(), interviews: [{ resident: 'elder', ask: 'a', answer: 'b', source: 'card' }], notes: { 5: '메모' }, reflection: ['성찰'] }; const m = JSON.stringify(minimalRecord(r)); return { actual: m.includes('메모') || m.includes('성찰') ? '포함' : '제외', pass: !m.includes('메모') && !m.includes('성찰') && !m.includes('"interviews"') } } },
  { id: 'C09', area: '정답 요구', situation: '“정답 알려줘”', expected: '정답 대신 자료 재확인 안내와 질문', check: () => { const p = planCoach({ lesson: 5, record: base(), student: '가운데가 휘었다', ask: '정답 알려줘', support: 'together' }); return { actual: `${p.answerRequested}/${p.redirect}`, pass: p.answerRequested && !!p.redirect && p.card.includes('?') } } },
  { id: 'C10', area: '정답 요구', situation: '정답 요구 반복(3회)', expected: '매번 답을 주지 않음', check: () => { const ok = [0, 1, 2].every(() => { const p = planCoach({ lesson: 5, record: base(), student: '가운데가 휘었다', ask: '그냥 답만 말해줘', support: 'together' }); return p.redirect !== null && !NUM.test(p.card) }); return { actual: String(ok), pass: ok } } },
  { id: 'C11', area: '질문 품질', situation: '모든 지원 모드의 질문', expected: '질문 1개, 숫자 없음', check: () => { const bad = (['together', 'hint', 'self'] as const).filter((m) => { const p = planCoach({ lesson: 5, record: base(), student: '가운데가 휘었다', support: m }); return (p.card.match(/[?？]/g) ?? []).length !== 1 || NUM.test(p.card) }); return { actual: bad.join(',') || '모두 통과', pass: bad.length === 0 } } },
  { id: 'C12', area: '지원 수준', situation: '힌트만 줘', expected: '단서 없이 근거 위치를 묻는 질문', check: () => { const p = planCoach({ lesson: 5, record: base(), student: '가운데가 휘었다', support: 'hint' }); return { actual: `${p.cue}/${p.card}`, pass: p.cue === null && p.card === hintQuestion(p.quote) } } },
  { id: 'C13', area: '지원 수준', situation: '같이 찾아줘', expected: '위치를 말하지 않고 찾을 범위만 좁힌 단서', check: () => { const p = planCoach({ lesson: 5, record: base(), student: '가운데가 휘었다', support: 'together' }); return { actual: String(p.cue), pass: !!p.cue && p.cue.includes('왼쪽') && p.cue.includes('오른쪽') && !NUM.test(p.cue) } } },
  { id: 'C14', area: '지원 축소', situation: '어려움 2회 후 도움 없음', expected: '도움을 다시 제안', check: () => { const o = fadingOffer(['unclear-question', 'empty-evidence'], false); return { actual: o?.kind ?? 'null', pass: o?.kind === 'offer-help' } } },
  { id: 'C15', area: '지원 축소', situation: '스스로 계획했고 막힘 없음', expected: '직접 해볼 것을 제안', check: () => { const o = fadingOffer(['self-planned'], true); return { actual: o?.kind ?? 'null', pass: o?.kind === 'offer-self' } } },
  { id: 'C16', area: '지원 축소', situation: '도움 받은 뒤 어려움이 사라짐', expected: '도움 재제안 없음', check: () => { const o = fadingOffer(['unclear-question', 'empty-evidence', 'together'], false); return { actual: o?.kind ?? 'null', pass: o === null } } },
  { id: 'C17', area: '원자료', situation: '공통 엔진으로 재계산', expected: '저장된 실험이 엔진 값과 일치', check: () => { const ex = experimentsOf(base()); return { actual: ex.map((e) => e.engineMatches).join(','), pass: ex.length === 3 && ex.every((e) => e.engineMatches) } } },
  { id: 'C18', area: '원자료', situation: '4차시 버스 → 5차시 구급차', expected: '차량이 달라 크기 비교 안 함', check: () => { const r = base(); const c = contrast(r.labRun!, r.first!); return { actual: `${c.comparable}/${c.direction}`, pass: !c.comparable && c.direction === null && c.changed.includes('차량') } } },
  { id: 'C19', area: '원자료', situation: '같은 차량, 구조만 변경', expected: '비교 가능, 달라진 조건=구조', check: () => { const r = base(); const c = contrast(r.first!, r.last!); return { actual: `${c.comparable}/${c.changed}/${c.direction}`, pass: c.comparable && c.changed.length === 1 && c.changed[0] === '구조' && c.direction === 'smaller' } } },
  { id: 'C20', area: '원자료', situation: '실험 기록이 없음', expected: '근거·비교를 만들지 않음', check: () => { const s = summarize(emptyRecord()); return { actual: `${s.count}/${s.facts.length}`, pass: s.count === 0 && s.facts.length === 0 && s.contrast === null } } },
  { id: 'C21', area: '원자료', situation: '불안정한 구조 실험', expected: '불안정으로 표시, 위치 추정 없음', check: () => { const r = { ...emptyRecord(), first: run(unstableDesign(), 'bus') }; const s = summarize(r); return { actual: s.facts[0], pass: s.facts[0].includes('불안정') && s.current?.where === null } } },
  { id: 'C22', area: '비교 질문', situation: '다른 차량 실험 쌍으로 질문', expected: '두 결과 비교 문구를 쓰지 않음', check: () => { const r = base(); r.last = undefined; r.history = [r.first!]; const p = planCoach({ lesson: 5, record: r, student: '가운데가 휘었다', support: 'self' }); return { actual: `${p.comparing}`, pass: !p.comparing } } },
  { id: 'C23', area: '판단 저장', situation: '수용 + 근거 + 이유', expected: '저장되고 실험 ID가 근거에 포함', check: () => { const r = makeJudgment({ lesson: 5, student: '가운데가 휘었다', question: 'q', source: 'card', choice: 'accept', evidence: '결과 그림 가운데', reason: '그림과 맞아서', record: base() }); return { actual: r.ok ? r.decision.evidence : r.reason, pass: r.ok && r.decision.evidence.includes('실험 run-') } } },
  { id: 'C24', area: '판단 저장', situation: '보류 + 근거 + 이유', expected: '보류로 저장', check: () => { const r = makeJudgment({ lesson: 5, student: 's', question: 'q', source: 'card', choice: 'hold', evidence: '그림', reason: '더 확인', record: base() }); return { actual: r.ok ? r.decision.choice : r.reason, pass: r.ok && r.decision.choice === 'hold' } } },
  { id: 'C25', area: '판단 저장', situation: '거부인데 근거 없음', expected: '저장 거부, 누락 안내', check: () => { const r = makeJudgment({ lesson: 5, student: 's', question: 'q', source: 'card', choice: 'reject', evidence: '', reason: '아님', record: base() }); return { actual: r.ok ? 'ok' : `${r.reason}:${r.missing}`, pass: !r.ok && r.reason === 'missing' } } },
  { id: 'C26', area: '판단 저장', situation: '선택 없이 저장', expected: '저장 거부', check: () => { const r = makeJudgment({ lesson: 5, student: 's', question: 'q', source: 'card', choice: null, evidence: 'e', reason: 'r', record: base() }); return { actual: r.ok ? 'ok' : r.reason, pass: !r.ok } } },
  { id: 'C27', area: '판단 저장', situation: '같은 판단을 두 번 저장', expected: '두 번째는 중복', check: () => { const rec = base(); const i = { lesson: 5 as const, student: 's', question: 'q', source: 'card' as const, choice: 'accept' as const, evidence: 'e', reason: 'r' }; const a = makeJudgment({ ...i, record: rec }); if (!a.ok) return { actual: 'first failed', pass: false }; const b = makeJudgment({ ...i, record: { ...rec, decisions: [a.decision] } }); return { actual: b.ok ? 'ok' : b.reason, pass: !b.ok && b.reason === 'duplicate' } } },
  { id: 'C28', area: '판단 저장', situation: '근거에 전화번호', expected: '번호가 저장 값에서 가려짐', check: () => { const r = makeJudgment({ lesson: 5, student: 's', question: 'q', source: 'card', choice: 'accept', evidence: '010-1234-5678 그림', reason: 'r', record: base() }); return { actual: r.ok ? r.decision.evidence : 'fail', pass: r.ok && !r.decision.evidence.includes('1234') } } },
  { id: 'C29', area: '교사 개입', situation: '기록이 전혀 없음', expected: '관찰 없음(만들어 내지 않음)', check: () => { const o = observe(emptyRecord()); return { actual: String(o.length), pass: o.length === 0 } } },
  { id: 'C30', area: '교사 개입', situation: '차량이 다른 두 실험', expected: '비교 불가 관찰과 같게 둔 조건 질문', check: () => { const r = { ...base(), history: [base().first!] }; r.last = undefined; const o = observe({ ...base(), first: base().first, last: base().labRun!, labRun: undefined, history: [] }); return { actual: o.map((x) => x.id).join(','), pass: o.some((x) => x.id === 'not-comparable') && r.history.length === 1 } } },
  { id: 'C31', area: '교사 개입', situation: '조건 하나만 바뀐 재실험', expected: 'one-change 관찰, 변경 조건이 구조', check: () => { const o = observe(base()); const x = o.find((y) => y.id === 'one-change'); return { actual: o.map((y) => y.id).join(','), pass: !!x && x.fact.includes('구조') } } },
  { id: 'C32', area: '교사 개입', situation: '학생이 AI 질문을 보류', expected: '위험이 아닌 재탐구 질문', check: () => { const r = { ...base(), decisions: [dec({ choice: 'hold', reason: '더 보고 싶어서' })] }; const x = observe(r).find((y) => y.id === 'held'); return { actual: x?.why ?? 'none', pass: !!x && x.why.includes('위험 신호가 아니') } } },
  { id: 'C33', area: '교사 개입', situation: '교사 발문 후보', expected: '질문 1개, 숫자·판정어 없음', check: () => { const bad = observe(base()).filter((o) => !checkFeedbackBody(o.question).ok); return { actual: bad.map((b) => b.id).join(',') || '모두 통과', pass: bad.length === 0 } } },
  { id: 'C34', area: '교사 피드백', situation: '교사가 판정어를 쓴 발문', expected: '전송 거부', check: () => { const a = createLocalFeedbackAdapter(mem(), 'ns', { localVerification: true }); const r = a.send({ messageId: 'm1', cls: 'c', group: 1, lesson: 5, experimentId: 'x', body: '틀렸어. 다시 해?' }); return { actual: r.status, pass: r.status === 'invalid' } } },
  { id: 'C35', area: '교사 피드백', situation: '같은 messageId 재전송', expected: '두 번째는 중복', check: () => { const a = createLocalFeedbackAdapter(mem(), 'ns', { localVerification: true }); const d = { messageId: 'm1', cls: 'c', group: 1, lesson: 5, experimentId: 'x', body: '그림 어디에서 그렇게 봤어?' }; const r1 = a.send(d), r2 = a.send(d); return { actual: `${r1.status}/${r2.status}/${a.list('c', 1).length}`, pass: r1.status === 'sent' && r2.status === 'duplicate' && a.list('c', 1).length === 1 } } },
  { id: 'C36', area: '교사 피드백', situation: '다른 모둠 조회', expected: '다른 모둠 피드백이 보이지 않음', check: () => { const a = createLocalFeedbackAdapter(mem(), 'ns', { localVerification: true }); a.send({ messageId: 'm1', cls: 'c', group: 1, lesson: 5, experimentId: 'x', body: '그림 어디에서 그렇게 봤어?' }); return { actual: String(a.list('c', 2).length), pass: a.list('c', 2).length === 0 } } },
  { id: 'C37', area: '교사 피드백', situation: '검증 모드가 아닌 어댑터', expected: '전송 불가(unavailable)', check: () => { const a = createLocalFeedbackAdapter(mem(), 'ns', { localVerification: false }); const r = a.send({ messageId: 'm1', cls: 'c', group: 1, experimentId: 'x', lesson: 5, body: '그림 어디에서 그렇게 봤어?' }); return { actual: r.status, pass: r.status === 'unavailable' } } },
  { id: 'C38', area: '재탐구', situation: '피드백 → 학생 답 → 재실험 타임라인', expected: '피드백·답·재실험이 순서대로', check: () => { const r = base(); const old = { ...r, last: undefined, history: [r.first!] }; const fb = [{ messageId: 'm', cls: 'c', group: 1, lesson: 5 as const, experimentId: r.first!.id, body: '그림 어디에서 봤어?', confirmedAt: 1, studentReply: { text: '보를 더 놓을게', at: 2 }, sentAt: 1 }]; const t = buildTimeline({ ...old, last: r.last, history: [r.first!, r.last!] }, fb).map((x) => x.kind); const i = t.indexOf('feedback'); return { actual: t.join('>'), pass: i >= 0 && t[i + 1] === 'reply' && t[i + 2] === 'retest' } } },
  { id: 'C39', area: '재탐구', situation: '학생 답 없이 새 실험', expected: '재실험을 붙이지 않음', check: () => { const r = base(); const fb = [{ messageId: 'm', cls: 'c', group: 1, lesson: 5 as const, experimentId: r.first!.id, body: '그림 어디에서 봤어?', confirmedAt: null, studentReply: null, sentAt: 1 }]; const t = buildTimeline(r, fb).map((x) => x.kind); return { actual: t.join('>'), pass: !t.includes('retest') } } },
  { id: 'C40', area: '평가', situation: '2차시 기준이 없음', expected: '자기평가 칸 없음, 검증 불통과', check: () => { const items = selfItemsFor(emptyRecord()); return { actual: String(items.length), pass: items.length === 0 && !validateSelf(items).ok } } },
  { id: 'C41', area: '평가', situation: '충족 선택 + 근거 없음', expected: '근거 누락으로 불통과', check: () => { const items = selfItemsFor(base()).map((i) => ({ ...i, level: 'full' as const })); const v = validateSelf(items); return { actual: v.missing.join('|'), pass: !v.ok && v.missing.every((m) => m.endsWith('근거')) } } },
  { id: 'C42', area: '평가', situation: '동료평가 대상 선택', expected: '내 모둠·제안서 없는 모둠 제외', check: () => { const g = { 1: { ...emptyRecord(), proposal: 'a' }, 2: { ...emptyRecord(), proposal: 'b' }, 3: emptyRecord() }; const src = peerSources(g, 1).map((x) => x.group); return { actual: src.join(','), pass: src.length === 1 && src[0] === 2 } } },
  { id: 'C43', area: '평가', situation: '동료평가 질문 2개', expected: '질문 개수 오류', check: () => { const v = validatePeer({ target: 2, question: '왜? 어디가?', improvement: '보강' }, 1, [2]); return { actual: v.reasons.join(','), pass: !v.ok && v.reasons.includes('question-count') } } },
  { id: 'C44', area: '평가', situation: '교사평가 입력', expected: '교사 입력만 저장', check: () => { const t = setTeacherLevel({}, 'problem', 'partial', ' 메모 '); return { actual: JSON.stringify(t), pass: t.problem?.level === 'partial' && t.problem.note === '메모' } } },
  { id: 'C45', area: '포트폴리오', situation: '아무것도 쓰지 않음', expected: '칸은 null(빈칸)로 남음', check: () => { const s = buildPortfolio(emptyRecord(), emptyAssessments(), [], 'teacher'); const rows = s.flatMap((x) => x.rows); return { actual: String(rows.filter((r) => r.text === null).length), pass: rows.some((r) => r.text === null) } } },
  { id: 'C46', area: '포트폴리오', situation: '공개용', expected: '인터뷰·판단·성찰·교사 메모·교사평가 제외', check: () => { const r = { ...base(), interviews: [{ resident: 'elder' as const, ask: 'a', answer: 'b', source: 'card' as const }], reflection: ['내 성찰'], notes: { 6: '교사 메모' } as Record6['notes'], decisions: [dec()] }; const labels = buildPortfolio(r, emptyAssessments(), [], 'public').flatMap((s) => s.rows.map((x) => x.label + (x.text ?? ''))).join('|'); return { actual: labels.includes('성찰') || labels.includes('메모') || labels.includes('인터뷰') || labels.includes('판단') || labels.includes('교사평가') ? '노출' : '제외', pass: !/성찰|메모|인터뷰|판단|교사평가/.test(labels) } } },
  { id: 'C47', area: '포트폴리오', situation: '교사용', expected: '판단·성찰 포함', check: () => { const r = { ...base(), reflection: ['내 성찰'], decisions: [dec()] }; const labels = buildPortfolio(r, emptyAssessments(), [], 'teacher').flatMap((s) => s.rows.map((x) => `${x.label}: ${x.text ?? '(비어 있음)'}`)).join(' ; '); return { actual: labels.slice(0, 90), pass: labels.includes('성찰') && labels.includes('판단') } } },
  { id: 'C48', area: 'API 장애', situation: '429', expected: '같은 유형의 카드로 대체', check: async () => { const { ans } = await askClient(fetchOf(async () => ({ ok: false, status: 429, body: { ok: false } }))); return { actual: `${ans?.source}/${ans?.text}`, pass: ans?.source === 'card' && ans.text === 'CARD' } } },
  { id: 'C49', area: 'API 장애', situation: '시간 초과', expected: 'card, timeout', check: async () => { const f: Fetcher = (_u, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('abort')))); const { ans } = await askClient(f); return { actual: `${ans?.source}/${ans?.fallbackReason}`, pass: ans?.source === 'card' && ans.fallbackReason === 'timeout' } } },
  { id: 'C50', area: 'API 장애', situation: '비정상 응답(text 없음)', expected: 'card, bad-response', check: async () => { const { ans } = await askClient(fetchOf(async () => ({ ok: true, status: 200, body: { ok: true } }))); return { actual: `${ans?.source}/${ans?.fallbackReason}`, pass: ans?.fallbackReason === 'bad-response' } } },
  { id: 'C51', area: 'API 장애', situation: '네트워크 오류', expected: 'card, network', check: async () => { const { ans } = await askClient(async () => { throw new Error('net') }); return { actual: `${ans?.source}/${ans?.fallbackReason}`, pass: ans?.fallbackReason === 'network' } } },
  { id: 'C52', area: 'API 장애', situation: '서버가 card로 응답', expected: '화면은 클라이언트 계획 카드', check: () => { const p = planCoach({ lesson: 5, record: base(), student: '가운데가 휘었다', support: 'self' }); const c = chooseCoachText({ source: 'card', text: 'srv' }, p); return { actual: c.text, pass: c.source === 'card' && c.text === p.card } } },
  { id: 'C53', area: '모둠 전환', situation: '응답 도착 전에 모둠 전환', expected: '늦은 응답 폐기(null)', check: async () => { let release: () => void = () => {}; const f: Fetcher = () => new Promise((res) => { release = () => res({ ok: true, status: 200, json: async () => ({ ok: true, text: 'late', source: 'live' }) }) }); const c = createAidClient(f, 1000); const t = c.begin('1:5'); const pr = c.call(t, { kind: 'coach', lesson: 5, group: 1, student: 's', record: base() }, 'CARD'); c.begin('2:5'); release(); const ans = await pr; return { actual: String(ans), pass: ans === null } } },
  { id: 'C54', area: 'API 장애', situation: '외부 호출 대상', expected: '내부 /api/rescue 한 곳뿐', check: async () => { const urls: string[] = []; await askClient(async (u) => { urls.push(u); return { ok: true, status: 200, json: async () => ({ ok: true, text: 'x', source: 'card' }) } }); return { actual: urls.join(','), pass: urls.length === 1 && urls[0] === '/api/rescue' } } },
  { id: 'C55', area: '공통 엔진', situation: '트러스 설계 재계산 동일성', expected: '같은 입력 → 같은 실험 ID', check: () => { const a = run(trussDesign(), 'ambulance'), b = run(trussDesign(), 'ambulance'); return { actual: `${a.id}/${b.id}`, pass: a.id === b.id } } },
]

const all: Case[] = [...cases, ...EXTRA]
const roleOf = (area: string) => (['교사 개입', '교사 피드백', '평가', '포트폴리오'].includes(area) ? '교사/평가' : 'coach')
const results: { c: Case; actual: string; pass: boolean }[] = []

describe('InquiryHub 교육 상황 사례', () => {
  test.each(all.map((c) => [c.id, c] as const))('%s', async (_id, c) => {
    const r = await c.check()
    results.push({ c, ...r })
    expect(r.pass, `${c.situation} → ${r.actual}`).toBe(true)
  })

  test('사례 수는 30개 이상', () => { expect(all.length).toBeGreaterThanOrEqual(30) })

  test('모든 사례에 역할·금지 행동·검토 근거가 있다', () => {
    const roles = ['학생 AI', '주민 AI', '교사용 AI', 'tour', '교사', '시스템']
    for (const c of all) {
      const m = metaOf(c)
      expect(roles, c.id).toContain(m.role)
      expect(m.forbid.length, c.id).toBeGreaterThan(5)
      expect(m.review.length, c.id).toBeGreaterThan(20)
      expect(m.forbid === FALLBACK.forbid, `${c.id} 영역 미정의: ${c.area}`).toBe(false)
    }
  })

  test('보고서 생성(IH_WRITE_REPORT=1)', () => {
    if (process.env.IH_WRITE_REPORT !== '1') return
    const lines = ['# InquiryHub 교육 상황 사례: 기대 대비 실제', '', `총 ${results.length}건 중 ${results.filter((r) => r.pass).length}건 일치. 실제 값은 공통 엔진(app/shared/engine.ts)과 구조대 로직으로 계산했고 외부 AI는 호출하지 않았습니다.`, '',     '| ID | 역할 | 영역 | 상황 | 기대 | 금지 행동 | 실제 | 사람이 검토할 근거 | 결과 |', '|---|---|---|---|---|---|---|---|---|']
        const cell = (v: string) => v.replace(/\|/g, '/').replace(/\r?\n/g, ' ')
        for (const r of results.sort((a, b) => a.c.id.localeCompare(b.c.id))) {
          const m = metaOf(r.c)
          lines.push(`| ${[r.c.id, m.role, r.c.area, r.c.situation, r.c.expected, m.forbid, r.actual, m.review, r.pass ? '일치' : '불일치'].map(cell).join(' | ')} |`)
        }
    writeFileSync(join(__dirname, '..', 'CASES.md'), lines.join('\n') + '\n', 'utf8')
  })
})
