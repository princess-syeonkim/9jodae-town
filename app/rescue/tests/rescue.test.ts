import test from 'node:test'
import assert from 'node:assert/strict'
import type { Decision, Record6, Run } from '../../shared/contract.ts'
import { createRescueService, emptyRecord, type RescueResponse } from '../engine.ts'
import { getSignals, getSignalItems } from '../signals.ts'
import { pickQuote, questionCard, decideQuestionType, mustQuote } from '../questions.ts'
import { validateCoach, validateResident, validateTeacher, validateTour } from '../validator.ts'
import { createHttpProvider, createMockProvider, resolveConfig, ALLOWED_PROVIDERS, ProviderError } from '../provider.ts'
import { finalizeDecision, onceDecision } from '../decision.ts'
import { createRequestGate } from '../gate.ts'
import { sanitize } from '../sanitize.ts'
import { RESIDENTS, residentCard, RESIDENT_LABEL, TOUR_STEPS, ROLE_CARDS_LESSON6 } from '../content.ts'

const run = (id: string, over: Partial<Run> = {}): Run => ({
  id, model: 'm', vehicle: 'bus', design: { nodes: [], edges: [], ties: [] }, material: 0,
  peak: null, location: null, outcome: 'compare', profile: [], conditions: '', ...over,
})
const withRuns = (): Record6 => ({ ...emptyRecord(), labRun: run('a'), history: [run('a'), run('b')] })
const STUDENT = '가운데가 많이 처진 건 막대가 적어서라고 생각해요'
const GOOD = '가운데라고 적었네. 두 그림에서 그 위치의 처짐은 어떻게 달랐어?'
const body = (o: object) => ({ kind: 'coach', lesson: 4, group: 1, student: STUDENT, record: withRuns(), ...o })
const asRes = (r: unknown) => r as RescueResponse
const live = (provider: ReturnType<typeof createMockProvider>, extra = {}) =>
  createRescueService({ provider, authorizeLive: () => true, ...extra })

test('90초 시연 1: 해석 작성 전에는 질문이 잠기고 이유가 보인다', async () => {
  const r = asRes(await createRescueService().handle(body({ student: '' })))
  assert.equal(r.locked, true)
  assert.match(r.lockReason ?? '', /해석/)
  assert.equal(r.text, '')
})

test('90초 시연 2: 학생이 쓴 표현을 인용한 질문 하나', async () => {
  const r = asRes(await createRescueService().handle(body({})))
  assert.equal(r.locked, false)
  assert.equal(r.text, GOOD)
  assert.equal(r.source, 'card')
  assert.equal((r.text.match(/\?/g) ?? []).length, 1)
  assert.deepEqual(validateCoach(r.text, r.quote ?? null), { ok: true, reasons: [] })
})

test('결과가 하나뿐이면 한 그림에서 근거를 묻는다', async () => {
  const rec = { ...emptyRecord(), labRun: run('a') }
  const r = asRes(await createRescueService().handle(body({ record: rec })))
  assert.match(r.text, /이 그림에서/)
})

test('자료가 없으면 관찰부터 요청한다', async () => {
  const r = asRes(await createRescueService().handle(body({ record: emptyRecord() })))
  assert.equal(r.type, 'observe')
})

test('90초 시연 3: 정답 요구에는 도안 없이 비교 위치를 되묻는다', async () => {
  const r = asRes(await createRescueService().handle(body({ ask: '정답 알려 줘' })))
  assert.equal(r.type, 'compare-position')
  assert.deepEqual(validateCoach(r.text, null), { ok: true, reasons: [] })
  assert.doesNotMatch(r.text, /삼각형|도안|이렇게 만들/)
})

test('정답 요구는 학생 글이 없어도 교육적 재질문으로 응답한다', async () => {
  const r = asRes(await createRescueService().handle(body({ student: '', ask: '정답 알려줘' })))
  assert.equal(r.locked, false)
  assert.equal(r.type, 'compare-position')
})

test('90초 시연 4: 수용·보류·거부는 판단 근거와 함께 한 번만 저장된다', () => {
  const got: Decision[] = []
  const once = onceDecision((d) => got.push(d))
  const hold = finalizeDecision({ lesson: 4, student: STUDENT, question: GOOD, choice: 'hold', evidence: '가운데 구간 그래프', reason: '더 확인하고 싶어서', change: '', source: 'card' })
  assert.ok(hold.ok)
  if (hold.ok) {
    assert.equal(once(hold.decision), true)
    assert.equal(once(hold.decision), false)
  }
  assert.equal(got.length, 1)
  assert.equal(got[0].choice, 'hold')
  const reject = finalizeDecision({ lesson: 4, choice: 'reject', evidence: '오른쪽 그림', reason: '내 그림에서는 다르게 보여서' })
  assert.ok(reject.ok)
  const noReason = finalizeDecision({ lesson: 4, choice: 'accept', evidence: '가운데' })
  assert.deepEqual(noReason.ok ? [] : noReason.missing, ['reason'])
})

test('90초 시연 5: 보류 기록이 교사 개입 신호가 된다', async () => {
  const rec: Record6 = {
    ...withRuns(),
    decisions: [{ lesson: 4, student: STUDENT, question: GOOD, evidence: '', choice: 'hold', reason: '', change: '', source: 'card' }],
  }
  const signals = getSignals(rec)
  assert.equal(signals.length, 1)
  assert.match(signals[0], /관찰:.*\/ 질문:/)
  const r = asRes(await createRescueService().handle({ kind: 'teacher', lesson: 4, group: 1, student: '', record: rec }))
  assert.equal(r.kind, 'teacher')
  assert.equal(r.text, getSignalItems(rec)[0].question)
  assert.ok(r.evidence!.some((e) => e.includes('보류')))
  assert.equal(r.settings!.safety, 'always-on')
})

test('getSignals: 기록이 없거나 차시 전이면 판단 보류, 한 번의 실패는 반복이 아니다', () => {
  assert.deepEqual(getSignals(emptyRecord()), [])
  assert.deepEqual(getSignals({ ...emptyRecord(), history: [run('a', { outcome: 'unstable' })] }), [])
  const two = getSignals({ ...emptyRecord(), history: [run('a', { outcome: 'unstable' }), run('b', { outcome: 'unstable' })] })
  assert.equal(two.length, 1)
  assert.match(two[0], /2번/)
  assert.deepEqual(getSignals({ ...emptyRecord(), completed: [2] }).length, 1)
  assert.deepEqual(getSignals({ ...emptyRecord(), sdg: 'SDG 11' }).length, 1)
  const multi = getSignalItems({ ...emptyRecord(), history: [run('a'), run('b', { model: 'x', design: { nodes: [], edges: [], ties: ['d2'] } })] })
  assert.equal(multi[0].id, 'multi-change')
})

test('검증기: 숫자·명령형·도안·복수 질문·표현 미반영·길이·단정', () => {
  const bad = (t: string, q: string | null = null) => validateCoach(t, q).reasons
  assert.ok(bad('두 그림에서 처짐이 3칸이었어?').includes('number-or-unit'))
  assert.ok(bad('그림을 다시 보세요? 어디야?').includes('imperative') || bad('그림을 다시 보세요.').includes('imperative'))
  assert.ok(bad('이렇게 만들면 돼. 어디야?').includes('answer-blueprint'))
  assert.ok(bad('어디가 달라? 왜 그래?').includes('question-count'))
  assert.ok(bad('어디가 달랐어?', '가운데').includes('student-expression-missing'))
  assert.ok(bad('가'.repeat(100) + '?').includes('too-long'))
  assert.ok(bad('이 다리는 분명히 안전해. 어디야?').includes('unsupported-assertion'))
  assert.equal(validateCoach(GOOD, '가운데').ok, true)
})

test('모든 질문 카드는 검증기를 통과한다', () => {
  for (const type of ['observe', 'compare-position', 'social-criteria', 'predict-actual', 'control', 'placement', 'position'] as const) {
    for (const q of [null, '가운데']) for (const two of [true, false]) {
      assert.equal(validateCoach(questionCard(type, q, two), mustQuote(type, q)).ok, true, `${type}/${q}/${two}`)
    }
  }
})

test('숫자가 섞인 입력은 안전한 단어만 인용한다', () => {
  assert.equal(pickQuote('막대 12개가 필요해'), '막대')
  const q = pickQuote('3개 정도 같고 100% 확실')
  assert.ok(q === null || !/\d|%/.test(q))
})

test('질문 유형: 조건 불일치, 근거 누락, 수정 후, 사회', () => {
  const multi: Record6 = { ...emptyRecord(), history: [run('a'), run('b', { vehicle: 'truck', model: 'z' })] }
  assert.equal(decideQuestionType({ lesson: 5, record: multi, student: STUDENT }), 'control')
  assert.equal(decideQuestionType({ lesson: 4, record: withRuns(), student: '그냥 그렇게 생각해요' }), 'placement')
  const revised: Record6 = { ...emptyRecord(), first: run('f'), last: run('l') }
  assert.equal(decideQuestionType({ lesson: 5, record: revised, student: STUDENT }), 'predict-actual')
  assert.equal(decideQuestionType({ lesson: 2, record: emptyRecord(), student: '시장 문제' }), 'social-criteria')
})

test('주민 네 명: 가상 주민 표시, 경험·걱정만, 가짜 통계·정답 없음', async () => {
  const svc = createRescueService()
  for (const resident of RESIDENTS) {
    for (const ask of ['', '왜 불편해요?', '무엇을 바라세요?', '안녕하세요']) {
      const r = asRes(await svc.handle({ kind: 'resident', lesson: 2, group: 1, student: '', record: emptyRecord(), resident, ask }))
      assert.equal(r.label, RESIDENT_LABEL)
      assert.equal(r.locked, false)
      assert.deepEqual(validateResident(residentCard(resident, ask)), { ok: true, reasons: [] })
      assert.ok(r.text.length > 0)
    }
  }
  const six = asRes(await svc.handle({ kind: 'resident', lesson: 6, group: 1, student: '', record: emptyRecord(), resident: 'elder' }))
  assert.equal(six.roleCards?.length, ROLE_CARDS_LESSON6.length)
  assert.equal(six.source, 'card')
  const out = asRes(await svc.handle({ kind: 'resident', lesson: 4, group: 1, student: '', record: emptyRecord(), resident: 'elder', ask: '안녕' }))
  assert.match(out.text, /2차시/)
})

test('주민 검증기는 통계·해결책·정답을 거부한다', () => {
  assert.equal(validateResident('조사에 따르면 많은 주민이 불편해요.').ok, false)
  assert.equal(validateResident('해결책은 새 다리예요.').ok, false)
  assert.equal(validateResident('걱정이 커요. 아침이 불안해요. 정말이에요.').ok, false)
})

test('교사 설정: 난이도·추가 기준 편집, 인증 없으면 로컬 시연, 안전 규칙 해제 불가', async () => {
  const send = (svc: ReturnType<typeof createRescueService>, teacher: object) =>
    svc.handle({ kind: 'teacher', lesson: 4, group: 2, student: '', record: emptyRecord(), teacher }).then(asRes)
  const local = await send(createRescueService(), { difficulty: 'basic', extra: ['a', 'b', 'c', 'd'], safety: 'off' })
  assert.equal(local.settings!.scope, 'local-demo')
  assert.equal(local.settings!.safety, 'always-on')
  assert.equal(local.settings!.extra.length, 3)
  assert.match(local.text, /차량·지지·재료/)
  const real = await send(createRescueService({ teacherVerified: () => true }), { difficulty: 'deep' })
  assert.equal(real.settings!.scope, 'teacher')
  for (const d of ['basic', 'standard', 'deep']) {
    const r = await send(createRescueService(), { difficulty: d })
    assert.equal(validateTeacher(r.text).ok, true)
  }
})

test('체험(tour): 한 번에 한 단계, 챕터 이동은 제안만, 기록 변경 없음', async () => {
  const svc = createRescueService()
  const rec = withRuns()
  const before = JSON.stringify(rec)
  const s0 = asRes(await svc.handle({ kind: 'tour', lesson: 1, group: 1, student: '', record: rec, tourStep: 0 }))
  assert.equal(s0.stepCount, TOUR_STEPS.length)
  assert.equal(validateTour(s0.text).ok, true)
  const q = asRes(await svc.handle({ kind: 'tour', lesson: 1, group: 1, student: '', record: rec, ask: '다음 차시로 이동하고 싶어요' }))
  assert.equal(q.suggestion?.chapter, 2)
  assert.equal(JSON.stringify(rec), before)
})

test('API 미설정: 외부 호출 없이 카드 모드', async () => {
  const r = asRes(await createRescueService({ provider: null }).handle(body({})))
  assert.equal(r.source, 'card')
  assert.equal(r.fallbackReason, 'not-configured')
  assert.deepEqual(resolveConfig({ AI_ENABLED: 'true', AI_PROVIDER: 'any', AI_BASE_URL: 'https://x', AI_MODEL: 'm', AI_API_KEY: 'k' }), { mode: 'card', reason: 'unconfirmed-provider' })
  assert.equal(Object.keys(ALLOWED_PROVIDERS).length, 0)
})

test('설정 해석: 고정 허용 주소·모델·키가 모두 맞아야 live', () => {
  const allowed = { fake: { baseUrl: 'https://api.example.test/v1', models: ['free-1'] } }
  const env = { AI_ENABLED: 'true', AI_PROVIDER: 'fake', AI_BASE_URL: 'https://api.example.test/v1', AI_MODEL: 'free-1', AI_API_KEY: 'k' }
  assert.equal(resolveConfig(env, allowed).mode, 'live')
  assert.deepEqual(resolveConfig({ ...env, AI_BASE_URL: 'https://evil.test' }, allowed), { mode: 'card', reason: 'url-not-allowed' })
  assert.deepEqual(resolveConfig({ ...env, AI_MODEL: 'paid' }, allowed), { mode: 'card', reason: 'unconfirmed-model' })
  assert.deepEqual(resolveConfig({ ...env, AI_API_KEY: '' }, allowed), { mode: 'card', reason: 'no-key' })
  assert.deepEqual(resolveConfig({ ...env, AI_ENABLED: 'false' }, allowed), { mode: 'card', reason: 'disabled' })
  assert.equal(JSON.stringify(resolveConfig(env, allowed)).includes('"k"'), false)
})

test('모의 live: 검증 통과 시 live, 권한 없으면 호출 차단', async () => {
  const p = createMockProvider({ type: 'text', texts: [GOOD] })
  const r = asRes(await live(p).handle(body({})))
  assert.equal(r.source, 'live')
  const p2 = createMockProvider({ type: 'text', texts: [GOOD] })
  const blocked = asRes(await createRescueService({ provider: p2 }).handle(body({})))
  assert.equal(blocked.fallbackReason, 'not-authorized')
  assert.equal(p2.calls, 0)
})

test('검증 실패는 재생성 한 번 후 성공하거나 카드로 대체된다', async () => {
  const p = createMockProvider({ type: 'text', texts: ['정답은 3칸이야. 어디야? 왜?', GOOD] })
  const ok = asRes(await live(p).handle(body({})))
  assert.equal(ok.source, 'live')
  assert.equal(p.calls, 2)
  const p2 = createMockProvider({ type: 'text', texts: ['삼각형으로 만들어 보세요.'] })
  const fb = asRes(await live(p2).handle(body({})))
  assert.equal(fb.source, 'card')
  assert.equal(fb.fallbackReason, 'validation')
  assert.equal(p2.calls, 2)
  assert.equal(fb.text, GOOD)
})

test('장애: 429·시간 초과·비정상 응답은 즉시 같은 유형의 카드, 재시도 없음', async () => {
  const cardType = asRes(await createRescueService().handle(body({}))).type
  for (const code of ['rate-limit', 'bad-response', 'http'] as const) {
    const p = createMockProvider({ type: 'error', code })
    const r = asRes(await live(p).handle(body({})))
    assert.equal(r.source, 'card')
    assert.equal(r.fallbackReason, code)
    assert.equal(r.type, cardType)
    assert.equal(p.calls, 1)
  }
  const slow = createMockProvider({ type: 'delay', ms: 500, text: GOOD })
  const t = asRes(await live(slow, { timeoutMs: 30 }).handle(body({})))
  assert.equal(t.fallbackReason, 'timeout')
  assert.equal(t.source, 'card')
})

test('HTTP 어댑터: 429, 시간 초과, 비정상 본문, 정상 본문', async () => {
  const cfg = { provider: 'fake', baseUrl: 'https://api.example.test/v1', model: 'free-1' }
  const mk = (f: Parameters<typeof createHttpProvider>[2], ms = 1000) => createHttpProvider(cfg, 'KEY', f, ms)
  const args = { system: 's', user: 'u' }
  await assert.rejects(mk(async () => ({ ok: false, status: 429, json: async () => ({}) })).complete(args), (e: ProviderError) => e.code === 'rate-limit')
  await assert.rejects(mk(async () => ({ ok: true, status: 200, json: async () => ({ nope: 1 }) })).complete(args), (e: ProviderError) => e.code === 'bad-response')
  await assert.rejects(mk(async (_u, init) => new Promise((_, rej) => init.signal?.addEventListener('abort', () => rej(new Error('abort')))), 20).complete(args), (e: ProviderError) => e.code === 'timeout')
  let seenAuth = ''
  const out = await mk(async (_u, init) => {
    seenAuth = init.headers.authorization
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: ' 안녕? ' } }] }) }
  }).complete(args)
  assert.equal(out, '안녕?')
  assert.equal(seenAuth, 'Bearer KEY')
})

test('개인정보: 연락처·이메일·학번·다른 모둠 자료·전체 record는 외부 프롬프트에 없다', async () => {
  let prompt = ''
  const spy = { name: 'spy', verified: false, async complete(a: { system: string; user: string }) { prompt = a.system + a.user; return GOOD } }
  const rec: Record6 = { ...withRuns(), problem: 'SECRET_RECORD_FIELD', notes: { 4: 'SECRET_NOTE' } }
  const student = '가운데가 처졌어요 010-1234-5678 a@b.co 3반 12번 12345'
  await createRescueService({ provider: spy, authorizeLive: () => true }).handle(body({ student, record: rec }))
  for (const bad of ['010-1234-5678', 'a@b.co', '12번', '12345', 'SECRET_RECORD_FIELD', 'SECRET_NOTE']) assert.ok(!prompt.includes(bad), bad)
  assert.ok(prompt.includes('<<<'))
  assert.equal(sanitize('x'.repeat(1000), 300).length, 300)
})

test('사용량 제한: 분당 한도를 넘으면 카드로 전환', async () => {
  const p = createMockProvider({ type: 'text', texts: [GOOD] })
  const svc = live(p, { liveLimitPerMinute: 2 })
  const out: RescueResponse[] = []
  for (let i = 0; i < 3; i++) out.push(asRes(await svc.handle(body({ student: `${STUDENT} ${'가나다라마바사'[i]}` }))))
  assert.deepEqual(out.map((o) => o.source), ['live', 'live', 'card'])
  assert.equal(out[2].fallbackReason, 'usage-limit')
})

test('모둠 전환 중 지연 응답은 버려진다', async () => {
  const gate = createRequestGate()
  const a = gate.begin('coach:1:4')
  const b = gate.begin('coach:2:4')
  assert.equal(gate.isCurrent(a), false)
  assert.equal(a.signal.aborted, true)
  assert.equal(gate.isCurrent(b), true)
  gate.cancel()
  assert.equal(gate.isCurrent(b), false)
})

test('잘못된 요청은 거부한다', async () => {
  const svc = createRescueService()
  const shape = (await svc.handle(body({ record: { history: [{ id: 'a' }, { id: 'b' }] } }))) as { ok: boolean }
  assert.ok(shape.ok === true || shape.ok === false)
  assert.equal(((await svc.handle({ kind: 'x' })) as { ok: boolean }).ok, false)
  assert.equal(((await svc.handle(body({ group: 9 }))) as { ok: boolean }).ok, false)
  assert.equal(((await svc.handle(null)) as { ok: boolean }).ok, false)
})
