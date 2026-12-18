# InquiryHub 인수인계 (동녘)

작성 범위: `app/inquiry-hub/**` 전체. 다른 폴더(`app/rescue`, `app/api/rescue`, `app/shared`, `app/town`, `app/lessons`)는 수정하지 않았고, 필요한 변경은 아래 "최소 변경안"에만 적었습니다. **커밋·push 없이 town 작업 트리에 미커밋 상태**입니다.

## 1. 실제 AI 연결 여부
- **실제 외부 AI 호출 없음.** 대회 허용 모델이 확정되지 않았고 `ALLOWED_PROVIDERS`는 비어 있습니다. 기본 동작은 질문 카드(card)입니다. mock은 테스트 전용입니다.
- 환경변수는 변경하지 않았고 API 키는 사용·저장하지 않았습니다. 서버 연결 방식은 구조대 그대로(`AI_PROVIDER/AI_BASE_URL/AI_API_KEY/AI_MODEL/AI_ENABLED`, `setRescueAuth`)이며 모델 확정 후 `ALLOWED_PROVIDERS`에 주소를 등록하면 live가 열립니다. 어떤 제공자도 **미검증**입니다.

## 2. 파일
| 파일 | 역할 |
|---|---|
| `evidence.ts` | 실험 모으기(4차시 labRun, 5차시 first·history·last), 공통 엔진 재계산 일치 확인, 두 실험 비교 가능 여부(`comparable`), 관찰 단서(위치를 알려 주지 않음) |
| `coach.ts` | `planCoach`(잠금·학생 표현 인용·질문 유형·정답 요구 재질문), `safeQuote`, 지원 3모드(같이/힌트/내가), `fadingOffer`(도움 축소·재제안, 점수화 없음) |
| `judgment.ts` | 수용/보류/거부 + 근거 + 이유 → `Decision`. 근거에 `(실험 <runId>)` 덧붙임, 중복 방지 |
| `api.ts` | `/api/rescue` 클라이언트: 최소 기록 전송, 타임아웃, 늦은 응답 폐기, 실패 시 카드 대체 |
| `teacher.ts` | 교사 관찰(사실 → 확인 이유 → 발문 후보). 기록이 없으면 만들지 않음 |
| `feedback.ts` | 교사 발문 어댑터 계약 `FeedbackAdapter`, 로컬 검증용 구현, 발문 검사, `buildTimeline` |
| `assessment.ts` | 자기평가(2차시 기준×충족/일부/부족+근거), 동료평가(타 모둠 공개 제안서, 질문 1+개선 1), 교사평가(4요소×3수준), 포트폴리오(교사용/공개용) |
| `InquiryAid.tsx` | **진입 컴포넌트**. `coach`는 새 UI, `resident/teacher/tour`는 `app/rescue/RescuePanel` 재사용 |
| `TeacherReview.tsx`, `Portfolio.tsx` | 교사 관찰·발문 확정, 포트폴리오 보기(인쇄, 항목이 여러 줄이면 하위 목록) |
| `AssessmentPanel.tsx` | 과정중심평가 입력 화면: 자기평가·동료평가(발표 15분 진행)·교사평가·제안서 확정·A·B·C 성찰. 평가 로직은 `assessment.ts` |
| `RetestPanel.tsx`, `retest.ts` | 재탐구: 조건 하나만 바꿔 공통 엔진(`../shared/engine`)으로 재실험, 새 run ID를 기록에 붙임 |
| `concept.ts` | 교사용 AI 개념 설명(인장·압축) 카드: 짧은 교수 활동 + 이해 확인 질문 하나 |
| `tour.ts` | tour 컨트롤러: 일시정지·재개, 접기·다시 열기, 드래그 중 새 안내 금지, 화면 전환 시 늦은 응답 취소 |
| `scenario.ts` | 공통 엔진으로 계산한 시연 기록(4차시 버스 → 5차시 구급차 최초 → 구조 변경 재실험) |
| `check/page.tsx`, `check/CheckClient.tsx` | 독립 검사 화면 `/inquiry-hub/check` (프로덕션에서는 404) |
| `tests/browser-check.mjs` | 브라우저 점검 스크립트(vitest·tsc·build에 잡히지 않음, 실행법은 6절) |
| `tests/cases.test.ts`, `tests/more.ts`, `tests/meta.ts`, `CASES.md` | 사례 83건(C55 + 보강 28) 기대/실제 비교. `meta.ts`가 역할·금지 행동·사람이 검토할 근거를 담고, `CASES.md`는 `IH_WRITE_REPORT=1 npx vitest run app/inquiry-hub`로 테스트 데이터에서 생성(9열) |
| `index.ts` | export 모음 |

## 3. 연결 방법 (통합 담당자)
1. `app/town/slots.tsx`의 `RescueSlot` 임시 자리를 `InquiryAid`로 교체:
   ```tsx
   import InquiryAid from '../inquiry-hub/InquiryAid'
   // StudentApp의 aid: p => <InquiryAid {...{kind:p.kind, resident:p.resident, student:p.student, lesson:(view??1), group, record, onDecision:addDecision, onInterview:addInterview}} feedback={feedbackAdapter} cls={cls} />
   ```
2. `onDecision`(→ `patch({decisions:[...record.decisions, d]})`)은 판단 저장 시 **1회** 호출됩니다. 실험 ID는 `Decision.evidence` 문자열 끝 `(실험 run-xxxx)`에 있습니다(계약에 필드가 없어서). 별도 필드가 필요하면 계약 변경이 필요합니다.
3. 교사 발문은 저장소에 필드가 없어 `FeedbackAdapter`(send/list/confirm/reply/subscribe)를 호스트가 구현해 `feedback`으로 주입합니다. 기본 제공 `createLocalFeedbackAdapter`는 **같은 브라우저 localStorage 전용 검증용**이며 다른 기기 동기화가 아닙니다. 교사 화면에는 `<TeacherReview record cls group feedback />`, 포트폴리오는 `<Portfolio record assessments feedbacks audience />`.
4. 서버: 구조대 `POST /api/rescue`를 그대로 사용(요청 `{kind,lesson,group,student,record,ask?,resident?,...}`, 응답 `{ok,text,source:'live'|'card',fallbackReason?,type?}`). 클라이언트는 서버가 card로 답해도 비교 가능 여부를 반영한 `planCoach().card`를 보여 줍니다.
5. 서버 인증: 호스트 서버 초기화에서 `setRescueAuth({live, teacher})` 호출(구조대 문서 참고). 교사용 AI(`kind:'teacher'`)는 교사 검증이 필요합니다.

### 3-2. AssessmentPanel · RetestPanel 연결
```tsx
<AssessmentPanel record={rec} groups={peerSources} me={group} value={assessments} onChange={setAssessments}
  onProposal={(patch) => patchRecord(patch)} onReflection={(list) => patchRecord({ reflection: list })} />
<RetestPanel record={rec} enabled={teacherQuestionAnswered} onRecord={(next) => patchRecord(next)} />
```
- **Assessments 저장 위치**: `Record6`에 자기·동료·교사 평가, 생각 변화, 교사 직접 피드백 필드가 없습니다. 최소 계약 변경안: `Record6`에 선택 필드 `assess?: Assessments`(모둠 단위) 하나 추가, 또는 호스트가 `assessments[group]` 별도 키로 저장. 어느 쪽이든 옛 기록에서는 `emptyAssessments()` 기본값을 쓰면 됩니다. 이번 작업은 계약을 바꾸지 않았고 `value`/`onChange`로 호스트가 저장을 맡습니다.
- **교사 전용 항목 쓰기 권한**: `teacher`(4요소 평가)와 `direct`(교사 직접 피드백)는 교사 인증을 통과한 세션에서만 `onChange`로 반영하고 저장해야 합니다(서버 쪽 `setRescueAuth`의 teacher 검증과 같은 게이트 사용). 학생 세션에서는 해당 카드를 숨기거나 읽기 전용으로 두는 것을 권장합니다. 현재 컴포넌트는 권한 판단을 하지 않으므로 호스트가 보장해야 합니다.
- **동료평가 `groups` 출처**: 다른 모둠의 `Record6` 중 `proposal`이 비어 있지 않은(제안서 확정된) 기록만 `peerSources`로 모아 `Partial<Record<number, Record6>>` 형태로 전달합니다. 자기 모둠은 제외합니다. 검사 화면은 가상 2·3모둠을 씁니다.
- **`onProposal` → patch**: `{proposal, sdg, limits, action}` 부분 객체를 `Record6`에 병합합니다(`patch({...})`). **`onReflection`** → `Record6.reflection`(A·B·C 문자열 3개)을 통째로 교체합니다.
- **RetestPanel과 공통 엔진**: 지금은 `retest.ts`가 `../shared/engine`의 `run`을 직접 호출하고 결과를 `onRecord`로 돌려줍니다(독립 검사용). 호스트 store가 `ToolProps.run`으로 실험을 기록하므로, 호스트 안에서는 같은 함수를 쓰도록 **선택적 `run?: ToolProps['run']` prop을 추가하는 것을 권장**합니다(없으면 공통 엔진 직접 호출로 대체). 그래야 store의 실험 기록·ID 규칙과 어긋나지 않습니다. 아직 구현하지 않았고, 공통 엔진은 같은 입력에 같은 ID를 내므로(C55) 당장은 결과 값이 어긋나지 않지만 store 기록 경로는 호스트가 확인해야 합니다.

## 4. 실제 계약과 contract.temp.ts 차이
구조는 동일하고 포맷만 다릅니다. 실제 `app/shared/contract.ts`에는 `ToolProps`(aid 슬롯, patch, run, links, phase 등)가 추가돼 있습니다. inquiry-hub는 실제 `../shared/*`를 import하므로 현재 로컬 town 단독으로는 타입이 풀리지 않고, **common-foundation이 합쳐진 뒤** 컴파일됩니다.

## 5. 최소 변경안 (제가 수정하지 않은 것)
1. **`app/rescue/**`의 `.ts`/`.tsx` 확장자 import**: foundation의 tsconfig에는 `allowImportingTsExtensions`가 없어 `TS5097`로 typecheck 실패(RescuePanel, server, tests, check 등). 확장자 제거가 가장 작은 변경(`from './x.ts'` → `from './x'`).
2. **node:test 테스트 2개**(`app/rescue/tests/rescue.test.ts`, 인애 `app/lessons/__tests__/model.test.ts`): foundation의 vitest가 `app/**/*.test.ts`를 포함해 "No test suite found"로 실패. vitest 이식 또는 vitest 설정에서 제외 + `node --test` 스크립트 분리.
3. **`requestsAnswer` 정규식**(rescue/questions.ts): “답만 말해줘”를 못 잡음. inquiry-hub는 `askedForAnswer`로 보완함.
4. **`validateTeacher`**(rescue/validator.ts): “틀렸어” 같은 판정 표현을 못 잡음. inquiry-hub는 `checkFeedbackBody`로 보완함.
5. 서버 `runsOf>=2`가 차량이 다른 두 실험도 비교 문구로 고름. inquiry-hub는 `comparable` 기준 클라이언트 카드로 우회.
6. 한 화면에 RescuePanel이 하나만 열리는 설계(owners)는 유지 권장. tour의 일시정지·드래그 중 새 안내 금지는 RescuePanel에 없어 `tour.ts` 컨트롤러를 호스트가 사용(또는 RescuePanel에 `paused` prop 추가).
7. 교사용 인장/압축 개념 설명은 rescue에 없어 `concept.ts`로 보완.

## 6. 검증 결과 (통합 사본 `%TEMP%` 에서, 저장소 밖)

### 현재 결과 (최종 보완 3차 기준)
- `tsc --noEmit` 통과, vitest `app/inquiry-hub` **86건 통과**(사례 83건 + 사례 수·메타 검사 등 보조 3건), `next build` 통과.
- 사례 **83건** 기대=실제 일치. `CASES.md`는 9열(ID·역할·영역·상황·기대·금지 행동·실제·사람이 검토할 근거·결과), 역할은 학생 AI/주민 AI/교사용 AI/tour/교사/시스템.
- 브라우저 점검(`tests/browser-check.mjs`, Playwright-core + 시스템 Edge 헤드리스, 1024×768·1366×768·1920×1080) **85개 검사 전부 통과**(칸마다 다른 현실적 입력값 사용): 잠금 1회 안내 → 학생 표현 인용 질문 → 정답 요구 재질문 → 근거 없는 판단 거부 → 보류+근거 저장 → 교사 발문·개념 카드 → 학생 읽음·답 → 재실험 run ID → 평가 입력 5종 → 교사용·공개 포트폴리오. 버튼 44px 이상, 가로 넘침·콘솔 오류 없음, 1024 1열 순서(해석 → 도우미 → 재탐구 → 흐름), 교사 화면 가운데 정렬. (이전 단계의 91개 항목 스크립트는 사본과 함께 지워져 이 스크립트로 다시 작성했습니다.)
- **브라우저 점검 실행법**(①②③ 모두 **같은 통합 사본, 또는 연결을 마친 저장소의 루트**에서 실행합니다. Node ESM은 패키지를 스크립트 위치의 상위 `node_modules`에서만 찾으므로 다른 폴더에 설치하면 `ERR_MODULE_NOT_FOUND`가 납니다):
  ① `npx next dev -p 3210`(검사 화면 `/inquiry-hub/check`는 개발 서버에서만 열립니다. production 빌드에서는 404).
  ② `npm i --no-save playwright-core`(`--no-save`라 package.json·package-lock.json이 바뀌지 않습니다).
  ③ `BASE_URL=http://localhost:3210 SHOT_DIR=shots [EDGE_PATH=<msedge 경로>] node app/inquiry-hub/tests/browser-check.mjs`
  PowerShell: `$env:BASE_URL='http://localhost:3210'; $env:SHOT_DIR='shots'; node app/inquiry-hub/tests/browser-check.mjs`
  종료 코드 0이면 통과이며 `inquiry-<너비>-<단계>.png`를 SHOT_DIR에 저장합니다.
- **호스트 슬롯**: 사본의 `RescueSlot`에 `InquiryAid`를 꽂아 `/demo-studio` 5차시 DRIVE 안에서 학생 표현 인용 질문과 판단 저장("저장됨 ✓")을 3해상도에서 확인(보조 칸 240/240/307px).
- 스크린샷: 세션 files 폴더 `inquiry-<해상도>-<단계>.png`(`6-assess`는 평가 화면 맨 위, `6b-assess-bottom`은 맨 아래), `host-inquiry-<해상도>.png`.

### 이력 (이전 단계의 수치, 현재 결과가 아님)
#### 6-1. 1차(구조대 후속) 검증
방법: common-foundation + origin/town `app/lessons` + 현재 `app/rescue`·`app/inquiry-hub`를 임시 폴더에 합쳐 `npm ci` 후 실제 Next 15 / vitest 툴체인 사용. (사본에서만 rescue의 확장자 import 제거.)
- `tsc --noEmit`: 통과 (사본의 rescue 확장자 제거 후).
- vitest: inquiry-hub 57건 통과(사례 55건 + 보조 2). 전체는 79건 통과, **실패 2 스위트는 위 5-2의 node:test 파일**(기존 문제).
- `next build`: 통과, `/inquiry-hub/check` 포함.
- 브라우저: 앱 내장 브라우저 캔버스로 검사 화면을 열었고(사용자 확인용), 자동 조작은 **Playwright-core + 시스템 Edge 헤드리스**로 1024×768 / 1366×768 / 1920×1080 각각 19개 항목 총 57개 통과: 질문 잠금 → 학생 표현 인용 질문 → 정답 요구 재질문 → 빈 판단 거부 → 보류+근거 저장(1회, 실험 ID 포함) → 교사 관찰·발문 전송 → 학생 읽음·답 → 포트폴리오 빈칸. 버튼 높이 44px 이상, 가로 넘침 없음. 이 과정에서 학생 답이 같은 탭에서 화면에 반영되지 않던 버그를 발견해 수정했습니다.
- 스크린샷: 세션 files 폴더 `inquiry-<해상도>-<단계>.png` (해상도별 6장).
- **'1 Issue' 오버레이 원인(확인됨)**: 앱 문제가 아니라 Playwright `screenshot`의 기본 `caret:'hide'`가 주입하는 `caret-color:transparent` 스타일 속성이 hydration 불일치로 보고된 것입니다. 스크린샷 없이 페이지만 열면 이슈가 없고, `caret:'initial'`로 찍으면 3해상도 모두 "Next 오버레이 이슈 없음 / 콘솔 오류 없음"입니다. 앱 코드는 렌더 중 localStorage를 읽지 않습니다.

#### 6-2. 2차 보완(과정중심평가·재탐구) 검증
- 사례 83건(기존 55 + 역할별 보강 28: 주민 이탈, 모의 공급자 검증 실패→재생성 1회→카드, 교사용 개념 설명, tour, 옛 레코드 복원, 수용·거부 저장, 재탐구, 포트폴리오) 기대=실제 일치. 근거 열 포함은 `CASES.md`. vitest 85건 통과, typecheck 통과.
- 화면 신규: `AssessmentPanel`(자기·동료·교사평가, 제안서 확정, A·B·C 성찰), `RetestPanel`(조건 하나 재실험 → 공통 엔진 run ID → 타임라인·포트폴리오), 포트폴리오 차시 매핑 수정(1차시=marks), 실험 결과 요약, 교사 발문을 5차시에 부착. 교사 탭 대비, 모듈 CSS는 foundation 변수+fallback, 평가 화면은 3열 단(column) 배치.
- 3해상도 Edge 헤드리스 e2e 전 항목 통과(전체 사슬: 선행 사고→발문→재확인→판단→교사 발문→학생 답→재실험→평가→포트폴리오).
- RescuePanel 재사용 경로(resident/teacher/tour)를 브라우저에서 각각 열어 토끼 열기·본문 표시·콘솔 오류 0 확인. (한 화면에 RescuePanel은 하나만 활성화되므로 종류별로 따로 렌더해야 함 — rescue의 의도된 동작.)
- **통합 사본 검증**: 사본의 `town/slots.tsx` `RescueSlot`에 `InquiryAid`를 임시로 꽂아 `/demo-studio` → 5차시 DRIVE → 예상·해석 작성 후 호스트 화면 안에서 학생 표현 인용 질문 표시, 판단 저장 시 호스트 store로 `onDecision` 전달 확인(1024/1366/1920, 콘솔 오류 0, 호스트 기존 404 제외). 스크린샷 `host-inquiry-*.png`.
- 좁은 호스트 보조 칸(약 240px): 패널이 container query로 360px 미만에서 1열로 쌓임. 저장 후에는 버튼이 "저장됨 ✓"로 바뀌고 범례에 "저장됨"이 표시됨(흐린 비활성 대비 개선).
- 호스트 5차시에서 보조 칸 오른쪽·본문이 비어 보이는 부분은 InquiryAid 크기 문제가 아니라 호스트(`town/slots.tsx`·DrivePanel)의 레이아웃입니다(InquiryAid는 칸 너비 100%, 가로 넘침 없음). 호스트 쪽 조정 사항.

## 7. 미검증·미구현
- 실제 LLM 응답 품질, 허용 모델·제공자, live 인증 경로: **미검증**(외부 호출 없음, card 기본·mock 테스트 전용).
- 호스트 실제 연결: 저장소의 `slots.tsx`는 바꾸지 않았고, 통합 사본에서만 확인. TeacherApp은 StudentApp을 렌더하므로 같은 슬롯을 쓰지만 TeacherApp 전용 화면은 별도 확인하지 않음.
- tour 컨트롤러(`tour.ts`)는 단위 테스트만 있고 호스트 UI에는 연결되지 않음.
- 교사 피드백 다기기 동기화: 미구현(검증용 로컬 어댑터만).
- 터치 기기, 스크린 리더, 실제 학생·교사 사용성 검증: 미검증.
