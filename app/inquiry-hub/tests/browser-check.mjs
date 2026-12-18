// InquiryHub 검사 화면(/inquiry-hub/check) 브라우저 점검. vitest·tsc·next build에 잡히지 않도록 .mjs로 둔다.
// 실행: BASE_URL=http://localhost:3000 SHOT_DIR=./shots node app/inquiry-hub/tests/browser-check.mjs
// playwright-core는 이 스크립트의 상위 node_modules에서만 찾으므로, 통합 사본(또는 연결을 마친 저장소) 루트에서
// `npm i --no-save playwright-core`로 설치하고 같은 루트에서 실행한다(--no-save라 package.json·lock 변경 없음).
// 시스템 Edge를 쓰며 EDGE_PATH로 바꿀 수 있다.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const SHOTS = process.env.SHOT_DIR || './shots'
const EDGE = process.env.EDGE_PATH
const SIZES = [[1024, 768], [1366, 768], [1920, 1080]]
mkdirSync(SHOTS, { recursive: true })

let pass = 0
let fail = 0
const check = (name, ok, extra = '') => {
  ok ? pass++ : fail++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${extra}`}`)
}

const browser = await chromium.launch(EDGE ? { executablePath: EDGE } : { channel: 'msedge' })

for (const [w, h] of SIZES) {
  const tag = `${w}x${h}`
  const ctx = await browser.newContext({ viewport: { width: w, height: h } })
  const page = await ctx.newPage()
  const errors = []
  // 개발 서버가 favicon 등 정적 파일에 내는 404 로그는 앱 오류가 아니므로 제외한다.
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource.*404/.test(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))
  // caret:'initial'이 없으면 Playwright가 스타일을 주입해 Next 개발 오버레이에 가짜 이슈가 뜬다.
  const shot = (name) => page.screenshot({ path: join(SHOTS, `inquiry-${w}-${name}.png`), caret: 'initial' })
  const text = async () => (await page.locator('body').innerText())
  const section = (label) => page.locator(`section[aria-label="${label}"]`)
  const tab = (name) => page.getByRole('button', { name, exact: true }).first().click()

  await page.goto(`${BASE}/inquiry-hub/check`, { waitUntil: 'networkidle' })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'networkidle' })

  // 1. 질문 잠금
  let body = await text()
  check(`${tag} 잠금 안내 표시`, body.includes('다 쓰면 질문이 열려요'))
  check(`${tag} 잠금 안내의 "먼저" 1회`, (body.match(/먼저/g) || []).length === 1, String((body.match(/먼저/g) || []).length))
  const lockBox = await page.locator('[role=status]', { hasText: '다 쓰면 질문이 열려요' }).first().boundingBox()
  check(`${tag} 잠금이 첫 화면에 보임`, !!lockBox && lockBox.y + lockBox.height <= h, JSON.stringify(lockBox))
  check(`${tag} 잠긴 동안 질문 없음`, !(await page.getByText('네가 쓴 표현').count()))
  await shot('1-lock')

  // 2. 학생 표현 인용
  await page.getByTestId('interp').fill('다리가 길어서 많이 흔들렸고 바람 때문에 불안정했던 것 같아요')
  await page.getByRole('button', { name: '질문 받기' }).click()
  await page.getByText('네가 쓴 표현').first().waitFor({ timeout: 8000 }).catch(() => {})
  body = await text()
  check(`${tag} 학생 표현 인용 질문`, body.includes('네가 쓴 표현'))

  // 3. 정답 요구 재질문
  await page.getByLabel('AI에게 묻기').fill('답만 말해줘')
  await page.getByRole('button', { name: '질문 받기' }).click()
  await page.waitForTimeout(400)
  body = await text()
  check(`${tag} 정답 요구에 정답 대신 질문 하나로 되돌림`, body.includes('대신 말하지 않을게') && (await page.locator('section[aria-label="탐구 도우미"] .q, section[aria-label="탐구 도우미"] p').filter({ hasText: '?' }).count()) === 1, 'q count')
  await shot('2-redirect')

  // 4. 판단: 빈 저장 거부 → 보류+근거 저장
  const judge = page.locator('fieldset', { hasText: '내 판단' })
  await judge.getByRole('button', { name: '판단 저장' }).click()
  check(`${tag} 빈 판단 거부`, (await text()).includes('모두 적어야 저장돼요'))
  await judge.getByRole('button', { name: '더 확인할래요' }).click()
  await judge.getByLabel('근거', { exact: false }).fill('5차시 결과 그림에서 두 번째 실험의 흔들림 표시를 다시 봤어요')
  await judge.getByLabel('이유').fill('바람 말고 다리 길이 때문일 수도 있어서 더 확인하고 싶어요')
  await judge.getByRole('button', { name: '판단 저장' }).click()
  await page.getByText('저장됨 ✓').first().waitFor({ timeout: 4000 }).catch(() => {})
  check(`${tag} 판단 저장됨 표시`, (await text()).includes('저장됨 ✓'))
  const saveBtn = await page.getByRole('button', { name: /저장됨/ }).first().boundingBox()
  check(`${tag} 저장 버튼 44px 이상`, !!saveBtn && saveBtn.height >= 44, JSON.stringify(saveBtn))
  await shot('3-judgment')

  // 5. 교사 발문·개념 카드
  await tab('교사 화면')
  await page.getByRole('button', { name: '이 발문 보내기' }).first().click()
  check(`${tag} 교사 발문 전송`, (await text()).includes('학생에게 발문을 보냈어요'))
  await page.getByLabel('개념 설명이 필요한 질문').fill('인장과 압축이 뭐예요')
  check(`${tag} 개념 카드 + 이해 확인`, (await page.getByTestId('concept-card').innerText()).includes('이해 확인'))
  const duo = await page.locator('main > div').first().boundingBox()
  check(`${tag} 교사 화면이 가운데 정렬`, !!duo && Math.abs(duo.x - (w - duo.x - duo.width)) < 40, JSON.stringify(duo))
  await shot('4-teacher')

  // 6. 학생 읽음·답, 재실험
  await tab('학생 화면')
  check(`${tag} 탭을 오가도 학생 글 유지`, (await page.getByTestId('interp').inputValue()).includes('흔들렸고'))
  await page.getByRole('button', { name: '읽었어요' }).first().click()
  await page.getByLabel('교사 발문에 답하기').fill('다리 길이를 한 칸 줄이면 흔들림이 달라지는지 보고 싶어요')
  await page.getByRole('button', { name: '답 보내기' }).first().click()
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: '재실험 하기' }).click()
  const retestText = await page.getByTestId('retest-result').innerText().catch(() => '')
  check(`${tag} 재실험 run ID 표시`, /재실험 \S+을 기록했어요/.test(retestText), retestText)
  const flow = await page.getByTestId('timeline').innerText()
  check(`${tag} 흐름에 학생 답과 5차시 발문`, flow.includes('다리 길이를 한 칸') && flow.includes('5차시'))
  await shot('5-retest')

  // 7. 평가 입력(칸마다 다른 값)
  await tab('평가 입력')
  const self = section('자기평가')
  const evid = ['병원길 다리가 흔들린 실험에서 기준을 확인했어요', '막대 15개로 쓴 자원이 기준 안이었어요', '두 번째 실험 결과가 기준에 조금 못 미쳤어요']
  const sets = self.locator('fieldset')
  const n = await sets.count()
  for (let i = 0; i < n; i++) {
    await sets.nth(i).getByRole('button').first().click()
    await sets.nth(i).locator('input').fill(evid[i % evid.length])
  }
  await self.getByLabel('실험 전 내 생각').fill('다리가 길면 무조건 약하다고 생각했어요')
  await self.getByLabel('실험 후 내 생각').fill('길이보다 삼각형 구조가 더 중요하다고 바뀌었어요')
  await self.getByRole('button', { name: '자기평가 저장' }).click()
  check(`${tag} 자기평가 저장`, (await text()).includes('자기평가를 저장했어요'))

  const peer = section('동료평가')
  await peer.getByLabel('주민으로서 질문 1개').fill('바람이 세게 불면 이 다리는 괜찮을까요?')
  await peer.getByLabel('개선 의견 1개').fill('시장길 다리에 막대를 두 개만 더 넣어 보면 좋겠어요')
  await peer.getByRole('button', { name: '동료평가 저장' }).click()
  check(`${tag} 동료평가 저장`, (await text()).includes('동료평가를 저장했어요'))
  check(`${tag} 발표 15분 진행 안내`, (await text()).includes('15분 안에 끝나요'))

  const teach = section('교사평가')
  const tsets = teach.locator('fieldset')
  const tn = await tsets.count()
  const tnotes = ['문제를 병원길로 좁혀 설명했어요', '삼각형으로 힘이 퍼진다고 말했어요', '두 실험 값을 비교해 판단했어요', '시청 담당자에게 낼 의견이 구체적이에요']
  for (let i = 0; i < tn; i++) {
    await tsets.nth(i).getByRole('button').first().click()
    await tsets.nth(i).locator('input').fill(tnotes[i % tnotes.length])
  }
  await teach.getByLabel('교사 직접 피드백').fill('실험 전후 생각이 어떻게 바뀌었는지 한 줄 더 써 보세요')
  await teach.getByRole('button', { name: '교사평가 저장' }).click()
  check(`${tag} 교사평가 저장`, (await text()).includes('교사평가를 저장했어요'))

  const prop = section('제안서 확정')
  await prop.getByLabel('복구 대상').fill('병원길 다리')
  await prop.getByLabel('자원 사용').fill('막대 15개')
  await prop.getByLabel('SDG 11 연결').fill('구급차 통행 시간 단축')
  await prop.getByLabel('남은 한계').fill('바람은 확인하지 못했어요')
  await prop.getByLabel('의견을 낼 사람').fill('시청 담당자')
  await prop.getByLabel('전할 의견').fill('다리 보수 순서를 정해 주세요')
  await prop.getByRole('button', { name: '제안서 확정' }).click()
  check(`${tag} 제안서 확정`, (await text()).includes('제안서를 확정했어요'))

  const refl = ['처음엔 막대를 많이 쓰면 된다고 생각했다', '친구 질문 덕분에 바람을 떠올렸다', '다음엔 하중을 바꿔 보고 싶다']
  const ta = section('익명 성찰').locator('textarea')
  for (let i = 0; i < 3; i++) await ta.nth(i).fill(refl[i])
  const scrollTo = (where) => page.evaluate((to) => {
    const els = [document.scrollingElement, ...document.querySelectorAll('*')].filter((e) => e && e.scrollHeight > e.clientHeight + 1)
    for (const e of els) e.scrollTop = to === 'top' ? 0 : e.scrollHeight
  }, where).then(() => page.waitForTimeout(900)) // CSS 부드러운 스크롤이 끝나길 기다린다
  await scrollTo('top')
  await shot('6-assess')
  await scrollTo('bottom')
  await shot('6b-assess-bottom')

  // 8. 포트폴리오
  await tab('포트폴리오')
  await tab('교사용')
  body = await text()
  check(`${tag} 교사용 포트폴리오에 칸별 값`, body.includes('병원길 다리') && body.includes('시청 담당자') && body.includes('성공 기준'))
  check(`${tag} SDG 중복·"성취 기준" 없음`, !/SDG 11:\s*SDG 11/.test(body) && !body.includes('성취 기준'))
  check(`${tag} 칸 값이 서로 다름(의견 전달에 SDG 문구 없음)`, !/의견 전달:[^\n]*SDG/.test(body))
  check(`${tag} 교사용에 성찰·교사평가`, body.includes('처음엔 막대를 많이') && body.includes('실험 전후 생각'))
  await scrollTo('bottom')
  await shot('7-portfolio-teacher')
  await tab('공개용')
  body = await text()
  check(`${tag} 공개용에 교사·성찰 비공개`, !body.includes('처음엔 막대를 많이') && !body.includes('실험 전후 생각이 어떻게'))
  await scrollTo('bottom')
  await shot('8-portfolio-public')

  // 9. 공통 점검
  check(`${tag} 가로 넘침 없음`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
  const small = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim()))
  check(`${tag} 보이는 버튼 44px 이상`, small.length === 0, small.join(','))
  check(`${tag} 콘솔 오류 없음`, errors.length === 0, errors.slice(0, 2).join(' | '))

  // 10. 1024 1열 순서: 해석 → 도우미 → 재탐구 → 흐름
  if (w === 1024) {
    await tab('학생 화면')
    await scrollTo('top')
    const y = async (sel) => (await page.locator(sel).first().boundingBox())?.y ?? -1
    const ys = [await y('section:has(h2:text("결과 해석"))'), await y('section[aria-label="탐구 도우미"]'), await y('section[aria-label="재탐구"]'), await y('section:has(h2:text("탐구 흐름"))')]
    check(`${tag} 1열 순서 해석<도우미<재탐구<흐름`, ys.every((v, i) => v >= 0 && (i === 0 || v > ys[i - 1])), ys.join(','))
  }
  await ctx.close()
}

await browser.close()
console.log(`\n통과 ${pass} / 실패 ${fail}`)
process.exit(fail ? 1 : 0)
