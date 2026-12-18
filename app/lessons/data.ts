import type { Criterion, Lesson, Resident, Vehicle } from '../shared/contract'

export type StepDef = {
  id: string
  title: string
  minutes: number
  /** 학생 화면의 현재 할 일 한 문장 */
  task: string
  /** 완료 조건 */
  done: string
  script: string
  questions: string[]
  errors: string[]
  intervene: string
}

export type LessonDef = { lesson: Exclude<Lesson, 5>; place: string; subject: string; bg: string; steps: StepDef[] }

export const LESSONS: Record<Exclude<Lesson, 5>, LessonDef> = {
  1: {
    lesson: 1,
    place: '마을 조사소',
    subject: '사회 1차시 · 문제 확인',
    bg: 'survey-room',
    steps: [
      {
        id: 'open', title: '지난여름 떠올리기', minutes: 5,
        task: '겨울 마을에서 지난여름 폭우가 남긴 일을 떠올려요.',
        done: '폭우 뒤 바뀐 점을 한 가지 말할 수 있으면 완료',
        script: '“지난여름 폭우로 다리가 끊겼어요. 겨울이 된 지금도 주민들이 먼 길을 돌아가요.” 화면의 사례는 가상 사례임을 먼저 알린다.',
        questions: ['폭우가 온 날 우리 마을에서 무엇이 멈췄을까요?'],
        errors: ['가상 사례를 실제 뉴스로 받아들임'],
        intervene: '“이 마을은 수업을 위해 만든 가상 마을이에요. 비슷한 일이 우리 지역에도 있었는지 나중에 찾아봐요.”',
      },
      {
        id: 'compare', title: '끊기기 전과 후', minutes: 10,
        task: '다리가 끊기기 전과 후의 지도를 번갈아 보며 달라진 길을 찾아요.',
        done: '전·후를 모두 보고 달라진 길을 말하면 완료',
        script: '전·후 지도를 번갈아 띄우고 학교·병원·시장·공장으로 가는 길을 손가락으로 따라가게 한다.',
        questions: ['누구의 하루가 달라졌나요?', '가장 멀리 돌아가야 하는 사람은 누구일까요?'],
        errors: ['길이 길어진 것만 보고 누가 불편한지 말하지 않음'],
        intervene: '“길이 아니라 사람을 주어로 말해 볼까요? ○○가 △△에 가려면…”',
      },
      {
        id: 'mark', title: '지도에 표시하기', minutes: 10,
        task: '지도를 눌러 중요한 장소와 막힌 길을 표시해요.',
        done: '표시 2개 이상',
        script: '모둠 태블릿에서 장소를 고르고 지도를 누르면 표시된다. 잘못 누르면 표시를 골라 옮기거나 지운다.',
        questions: ['막힌 길 때문에 가장 곤란한 장소는 어디인가요?'],
        errors: ['장소만 찍고 막힌 길을 표시하지 않음', '한 사람만 조작함'],
        intervene: '조작자를 바꾸게 하고 “막힌 길”을 최소 한 곳 표시하도록 안내.',
      },
      {
        id: 'explain', title: '설명하고 고치기', minutes: 13,
        task: '표시마다 이유를 적고, 폭우 때 할 행동과 통학로 불편을 적어요.',
        done: '모든 표시에 설명이 있고 두 질문에 답하면 완료',
        script: '표시마다 한 문장 설명. 집중호우 때 대처 행동, 실제 통학로에서 겪는 불편 한 가지를 적게 한다. SDG 11.5(재난 피해 줄이기)와 연결.',
        questions: ['집중호우 경보가 오면 우리는 무엇을 해야 하나요?', '내 통학로에서 비가 오면 불편한 곳은?'],
        errors: ['설명이 “불편하다”로만 끝남'],
        intervene: '“누가, 어디서, 얼마나 불편한지”를 넣어 다시 쓰게 한다.',
      },
      {
        id: 'problem', title: '문제 한 줄', minutes: 5,
        task: '우리 모둠이 풀 문제를 한 줄로 적어요.',
        done: '문제 한 줄 저장',
        script: '“누구의 이동을 어떻게 회복할까요?”의 형식으로 문제를 한 줄로 정리.',
        questions: ['이 문제가 풀리면 누구의 하루가 달라지나요?'],
        errors: ['해결책(“다리를 짓자”)을 문제로 씀'],
        intervene: '“다리는 방법이에요. 누가 무엇을 못 하고 있는지를 써 볼까요?”',
      },
      {
        id: 'wrap', title: '정리', minutes: 2,
        task: '오늘 기록을 확인하고 다음 차시 주민 만남을 예고해요.',
        done: '기록 확인 후 차시 마치기',
        script: '다음 시간에는 이 지도를 들고 주민을 만난다고 예고.',
        questions: [],
        errors: [],
        intervene: '저장 실패 모둠이 있는지 모둠 보기에서 확인.',
      },
    ],
  },
  2: {
    lesson: 2,
    place: '주민 소통관',
    subject: '사회 2차시 · 문제 정의',
    bg: 'survey-room',
    steps: [
      {
        id: 'restore', title: '지난 기록 불러오기', minutes: 5,
        task: '1차시 지도와 문제 한 줄을 다시 읽어요.',
        done: '지도와 문제를 확인하면 완료',
        script: '지난 시간 지도와 문제 한 줄이 그대로 있는지 확인시킨다. 비어 있으면 지금 한 줄을 다시 쓰게 한다.',
        questions: ['지난 시간 우리가 걱정한 사람은 누구였나요?'],
        errors: ['기록이 비어 있음'],
        intervene: '1차시 화면에서 문제 한 줄을 먼저 저장하게 한다.',
      },
      {
        id: 'interview', title: '주민 인터뷰', minutes: 15,
        task: '주민 한 명을 골라 직접 질문하고 답을 들어요.',
        done: '주민 1명 이상 인터뷰',
        script: '학부모·상인·어르신·환경 단체 중 한 명씩 차례로. 질문은 학생이 직접 만든다. 화면에는 한 명의 대화만 연다.',
        questions: ['주민이 말한 것 중 지도에 없던 정보는?'],
        errors: ['“어떻게 생각하세요?”처럼 넓은 질문만 함', '주민 답을 그대로 베껴 씀'],
        intervene: '“언제·어디서·얼마나”가 들어간 질문으로 바꾸게 한다.',
      },
      {
        id: 'needs', title: '요구와 충돌 표', minutes: 10,
        task: '주민별 요구와 서로 부딪히는 점을 내 말로 표에 적어요.',
        done: '요구·충돌 표에 2칸 이상 작성',
        script: '요구는 “무엇을 원하는가”, 충돌은 “누구의 요구와 부딪히는가”. 자기 말로 적게 한다.',
        questions: ['상인과 환경 단체의 요구는 어디서 부딪히나요?'],
        errors: ['충돌 칸을 비워 둠'],
        intervene: '두 주민을 골라 “둘 다 만족하기 어려운 점”을 말로 먼저 하게 한다.',
      },
      {
        id: 'define', title: '우선순위·차량·기준', minutes: 10,
        task: '우선순위, 시험 차량, 측정 가능한 성공 기준 2~3개를 정해요.',
        done: '우선순위·차량·기준 2개 이상',
        script: '자원 절약을 우선한 모둠도 시험 차량은 반드시 고른다. 성공 기준은 숫자나 비교로 확인 가능하게.',
        questions: ['그 기준이 이루어졌는지 어떻게 확인할 수 있나요?'],
        errors: ['“튼튼한 다리”처럼 측정할 수 없는 기준'],
        intervene: '“몇 분 안에, 몇 대가, 무엇보다 적게”로 바꿔 보게 한다.',
      },
      {
        id: 'check', title: '점검과 전달', minutes: 5,
        task: '도움 질문으로 문제 정의서를 점검하고 기술 시간으로 넘겨요.',
        done: '점검 후 차시 마치기',
        script: '도움 질문(coach)은 판단을 대신하지 않는다. 학생이 받아들일지 스스로 정한다. 완료 후 기술 교사 화면으로 전달된다. SDG 11.2·11.3.',
        questions: ['우리 기준은 어떤 주민의 요구에서 나왔나요?'],
        errors: ['도움 질문의 예시를 그대로 붙여 넣음'],
        intervene: '도움 질문을 받아들이거나 미룬 이유를 한 줄로 말하게 한다.',
      },
    ],
  },
  3: {
    lesson: 3,
    place: '교량 연구소',
    subject: '기술·가정 3차시 · 계획',
    bg: 'research-room',
    steps: [
      {
        id: 'goal', title: '우리 기준 다시 보기', minutes: 5,
        task: '2차시에 정한 성공 기준과 차량을 다시 확인해요.',
        done: '기준을 소리 내어 읽으면 완료',
        script: '사회 시간에 정한 기준을 확인. 오늘은 그 기준을 지킬 다리 구조의 원리를 실험한다.',
        questions: ['우리 기준을 지키려면 다리가 무엇을 견뎌야 하나요?'],
        errors: [],
        intervene: '기준이 비어 있는 모둠은 기술 교사가 사회 교사 기록을 확인.',
      },
      {
        id: 'force', title: '당기기와 누르기', minutes: 10,
        task: '부재를 당기거나 눌러 보고, 차량 위치에 따른 처짐을 예상하고 관찰해요.',
        done: '예상과 관찰을 모두 적으면 완료',
        script: '교구 막대를 직접 당기고 눌러 본다. 화면 그림은 개념 그림이지 계산 결과가 아님을 분명히 말한다. 인장·압축은 화살표와 글자로 함께 표시.',
        questions: ['차가 가운데 있을 때와 끝에 있을 때 어디가 더 처질까요?'],
        errors: ['개념 그림을 실제 계산 결과로 받아들임'],
        intervene: '“이 그림은 생각을 돕는 그림이에요. 실제 값은 4차시 실험에서 확인해요.”',
      },
      {
        id: 'shape', title: '사각형·삼각형·대각선', minutes: 10,
        task: '옆에서 밀었을 때 세 모양이 어떻게 되는지 비교해요.',
        done: '세 모양의 관찰을 적으면 완료',
        script: '접합은 돌 수 있고 부재 길이는 변하지 않는다는 조건을 먼저 말한다. 사각형은 기울고, 삼각형과 대각선 보강은 모양을 지킨다.',
        questions: ['왜 사각형만 기울어질까요?'],
        errors: ['접합이 고정돼 있다고 가정함'],
        intervene: '교구 관절을 돌려 보이며 “접합이 돌 수 있다면?”을 다시 묻는다.',
      },
      {
        id: 'ideas', title: '대안 그리기', minutes: 8,
        task: '작은 격자에 다리 대안을 2~3개 그려요.',
        done: '부재가 있는 대안 2개 이상',
        script: '격자점 두 번 탭으로 부재 연결. 아래 도로는 고정. 대안은 서로 달라야 한다.',
        questions: ['두 대안의 가장 큰 차이는 무엇인가요?'],
        errors: ['같은 모양을 두 번 그림'],
        intervene: '“삼각형이 몇 개인지”를 서로 다르게 해 보게 한다.',
      },
      {
        id: 'choose', title: '선택하고 예상하기', minutes: 9,
        task: '대안 하나를 골라 주민 요구, 선택 근거, 예상을 적어요.',
        done: '선택안·근거·예상 저장',
        script: '선택안은 4차시 설계의 출발점이 된다. 이미 4차시 도면이 있으면 덮어쓰지 않는다.',
        questions: ['이 대안이 어떤 주민의 요구를 지키나요?', '차가 지나갈 때 어디가 가장 걱정되나요?'],
        errors: ['근거 없이 “멋있어서” 선택'],
        intervene: '오늘 실험(삼각형·대각선) 중 하나를 근거로 쓰게 한다.',
      },
      {
        id: 'wrap', title: '정리', minutes: 3,
        task: '선택안을 확인하고 4차시 설계 공방을 예고해요.',
        done: '차시 마치기',
        script: '다음 시간에 선택안으로 설계를 시작한다고 예고.',
        questions: [],
        errors: [],
        intervene: '선택안이 없는 모둠 확인.',
      },
    ],
  },
  4: {
    lesson: 4,
    place: '교량 설계소',
    subject: '기술·가정 4차시 · 실행',
    bg: 'workshop',
    steps: [
      {
        id: 'roles', title: '역할 정하기', minutes: 5,
        task: '설계·분석·기록 역할을 정하고 오늘 순서를 확인해요.',
        done: '역할을 정하면 완료',
        script: '세 명이 설계·분석·기록을 맡고, 실험 뒤 역할을 바꾼다. 공통 실험은 모두 마을버스로 같은 조건.',
        questions: ['우리 기준에서 가장 먼저 확인할 것은?'],
        errors: ['한 명이 태블릿을 독점'],
        intervene: '단계마다 역할을 교대하도록 알림.',
      },
      {
        id: 'design', title: '평면 설계', minutes: 12,
        task: '격자점을 두 번 눌러 부재를 잇고 도면을 저장해요.',
        done: '부재가 있는 도면 저장',
        script: 'L4:design. 아래 도로는 잠겨 있다. 부재 수·재료·남은 예산은 반대편 복제를 가정한 값임을 설명.',
        questions: ['재료를 줄이면서 삼각형을 지킬 수 있나요?'],
        errors: ['허공에 떠 있는 점', '교차만 하고 접합되지 않은 부재'],
        intervene: '한쪽만 연결된 점을 찾아 지우거나 잇게 한다.',
      },
      {
        id: 'present', title: '30초 발표', minutes: 5,
        task: '우리 도면의 선택 이유를 30초로 발표해요.',
        done: '발표하면 완료',
        script: 'L4:present. 8모둠 30초씩. 교사 화면에서 같은 축척 4×2 보기.',
        questions: ['다른 모둠 도면에서 우리와 다른 점은?'],
        errors: ['도면 설명 없이 결과만 예상'],
        intervene: '타이머 30초마다 다음 모둠으로 넘긴다.',
      },
      {
        id: 'test', title: '공통 실험', minutes: 15,
        task: '마을버스로 공통 실험을 하고 많이 처진 곳을 직접 표시해요.',
        done: '실험 후 처진 곳 표시와 해석',
        script: 'L4:test. 모든 모둠 동일 하중·지지·배율. 수치는 기본 숨김. 불안정 구조는 수치 대신 연결 확인 안내. 해석을 쓴 뒤에만 도움 질문을 연다.',
        questions: ['왜 그곳이 많이 처졌을까요?'],
        errors: ['결과를 실패로만 받아들임'],
        intervene: '“실패한 실험도 다음 설계의 근거예요.”',
      },
      {
        id: 'compare', title: '비교와 판단', minutes: 5,
        task: '다시 볼 근거와 판단을 기록해요.',
        done: '판단 기록',
        script: 'L4:compare. 익명 비교 화면에는 공개 허용 도면과 실험 요약만.',
        questions: ['다른 모둠 결과에서 가져올 아이디어는?'],
        errors: ['수치 순위 경쟁으로 흐름'],
        intervene: '순위 대신 “어느 부재가 일을 했는가”로 질문.',
      },
      {
        id: 'plan', title: '개선 계획', minutes: 3,
        task: '바꿀 위치와 예상 효과를 적어 5차시를 준비해요.',
        done: '바꿀 위치·예상 효과 저장',
        script: '5차시는 오늘 저장한 원본 도면으로 시작한다.',
        questions: [],
        errors: [],
        intervene: '계획이 비어 있는 모둠 확인.',
      },
    ],
  },
  6: {
    lesson: 6,
    place: '마을 회의장',
    subject: '사회 6차시 · 평가와 시민 참여',
    bg: 'council-room',
    steps: [
      {
        id: 'load', title: '우리 기록 모으기', minutes: 7,
        task: '지도, 성공 기준, 최초·최종 실험을 읽기 전용으로 확인해요.',
        done: '기록을 확인하면 완료',
        script: '빠진 기록은 “미실험”으로 표시된다. 없는 결과를 상상해서 채우지 않게 한다.',
        questions: ['처음 지도와 지금 우리 다리는 무엇이 달라졌나요?'],
        errors: ['미실험을 성공으로 적음'],
        intervene: '미실험이면 그 사실을 한계에 쓰도록 안내.',
      },
      {
        id: 'judge', title: '목표 평가와 제안서', minutes: 10,
        task: '기준마다 충족·일부·부족을 고르고 실제 근거를 쓴 뒤 제안서를 확정해요.',
        done: '모든 기준 판정·근거, SDG, 한계, 제안서 확정',
        script: '근거는 실험 결과나 주민 기록에서. 초안은 자동으로 모으지만 학생이 고쳐서 확정한다.',
        questions: ['그 판정의 근거는 어느 기록에 있나요?'],
        errors: ['근거 없이 “충족”'],
        intervene: '근거 칸이 빈 기준은 “일부/부족”을 다시 고민하게 한다.',
      },
      {
        id: 'hearing', title: '공청회', minutes: 15,
        task: '1분 발표를 하고, 다른 모둠 발표에는 주민 역할 카드를 들고 질문해요.',
        done: '발표·질문 참여',
        script: '8팀 각 1분. 듣는 학생은 2차시 주민 카드를 들고 질문. AI 주민이 대신 발표하지 않는다. 지방자치단체의 역할, 주민 의견을 모으는 이유를 짚는다.',
        questions: ['주민 의견을 듣지 않고 다리를 지으면 어떤 문제가 생길까요?', '군청·시청은 이 과정에서 무엇을 하나요?'],
        errors: ['질문 없이 박수로 끝남'],
        intervene: '역할 카드 한 장씩 지정해 질문하게 한다.',
      },
      {
        id: 'action', title: '우리 동네 제안', minutes: 8,
        task: '실제 우리 동네에 낼 제안의 대상·내용·방법을 적어요.',
        done: '대상·내용·방법 작성',
        script: '구청 누리집, 학생 자치회, 주민센터 등 실제 전달 경로를 함께 찾는다.',
        questions: ['누구에게 전하면 실제로 바뀔 수 있을까요?'],
        errors: ['대상이 “어른들”처럼 막연함'],
        intervene: '기관 이름이나 담당 부서까지 구체화.',
      },
      {
        id: 'reflect', title: '개인 성찰', minutes: 5,
        task: '이름 없이 성찰 세 칸을 채워요.',
        done: '성찰 3칸',
        script: '실명 없이 작성. 이 마을과 계산 모형은 단순화한 것이라 실제 다리와 다를 수 있음을 안내.',
        questions: [],
        errors: ['친구 이름을 씀'],
        intervene: '이름 대신 “우리 모둠”, “한 친구”로 쓰게 한다.',
      },
    ],
  },
}

export const RESIDENT_INFO: Record<Resident, { name: string; card: string; ask: string }> = {
  parent: { name: '학부모', card: '아이가 다리 건너 학교에 다녀요. 다리가 끊긴 뒤 통학 시간이 크게 늘었다고 느껴요.', ask: '아이 통학에서 가장 걱정되는 순간은 언제인가요?' },
  merchant: { name: '상인', card: '강 건너 시장에서 가게를 해요. 물건을 싣는 트럭이 먼 길로 돌아와요.', ask: '물건이 늦게 오면 장사에 어떤 일이 생기나요?' },
  elder: { name: '어르신', card: '강 건너 병원에 정기적으로 다녀요. 버스를 갈아타야 해서 힘들어요.', ask: '병원에 갈 때 가장 힘든 구간은 어디인가요?' },
  river: { name: '환경 단체', card: '하천의 물고기와 새를 지켜요. 큰 공사가 강을 해칠까 걱정해요.', ask: '공사할 때 꼭 지켜야 할 것은 무엇인가요?' },
}

export const VEHICLE_HINT: Record<Vehicle, string> = {
  bus: '많은 주민이 함께 타는 이동',
  ambulance: '응급 상황의 빠른 이동',
  truck: '시장·공장의 무거운 짐',
}

/**
 * 교사 평가 기준(공통 평가 요소 4가지, contract의 Criterion과 같은 순서): 관찰 근거만 제시, 자동 채점 없음.
 * levels는 상·중·하 순서의 수준 기술.
 */
export const RUBRIC = [
  { id: 'problem', area: '문제 정의', levels: ['주민 요구와 충돌을 근거로 측정 가능한 기준을 세움', '요구는 정리했으나 기준이 모호함', '문제와 해결책을 구분하지 못함'] },
  { id: 'principle', area: '구조 원리 적용', levels: ['삼각형·인장·압축을 설계 이유로 설명함', '원리를 말하나 도면과 연결이 약함', '원리 없이 모양만 그림'] },
  { id: 'evidence', area: '근거 기반 개선과 판단', levels: ['실험 근거로 바꿀 위치와 예상 효과를 제시하고, AI 질문도 근거로 수용·보류·거부함', '바꿀 위치는 있으나 근거가 약함', '실험 결과를 판단에 쓰지 않음'] },
  { id: 'social', area: '사회적 타당성·지속가능성', levels: ['주민 요구·SDG와 이어 대상·내용·방법을 구체적으로 제안하고 한계를 밝힘', '제안은 있으나 주민 요구·지속가능성과의 연결이 막연함', '제안이 없거나 기록·주민 요구와 무관함'] },
] as const satisfies readonly { id: Criterion; area: string; levels: readonly [string, string, string] }[]
