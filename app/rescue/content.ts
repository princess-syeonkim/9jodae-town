import type { Resident } from '../shared/contract.ts'

export const RESIDENT_LABEL = 'AI가 연기하는 가상 주민'
export const RESIDENTS: Resident[] = ['parent', 'merchant', 'elder', 'river']

export const RESIDENT_INFO: Record<Resident, { name: string; role: string; cards: { match: RegExp; text: string }[] }> = {
  parent: {
    name: '학부모',
    role: '우회 등교',
    cards: [
      { match: /(왜|불편|힘들|어때)/, text: '다리가 끊긴 뒤로 아이가 먼 길로 돌아 등교해요. 아침마다 시간이 빠듯해서 걱정이 커요.' },
      { match: /(바라|원해|필요)/, text: '아이가 안전하게 학교까지 갈 수 있는 길이 가장 마음에 걸려요.' },
      { match: /.*/, text: '저는 우회해서 등교하는 아이를 둔 보호자 역할이에요. 겪는 일은 말해 줄 수 있지만 해결 방법은 같이 찾아봐야 해요.' },
    ],
  },
  merchant: {
    name: '상인',
    role: '배송 지연',
    cards: [
      { match: /(왜|불편|힘들|어때)/, text: '물건을 실은 차가 돌아서 오느라 배송이 자꾸 늦어져요. 신선한 물건이 걱정이에요.' },
      { match: /(바라|원해|필요)/, text: '가게에 물건이 제때 들어오는 길이 있으면 좋겠다고 생각해요.' },
      { match: /.*/, text: '저는 시장 상인 역할이에요. 배송이 늦어지는 어려움은 말할 수 있지만 해결 방법은 같이 찾아봐야 해요.' },
    ],
  },
  elder: {
    name: '어르신',
    role: '병원 접근',
    cards: [
      { match: /(왜|불편|힘들|어때)/, text: '병원에 가는 길이 멀어져서 몸이 불편한 날은 망설이게 돼요.' },
      { match: /(바라|원해|필요)/, text: '필요할 때 병원에 편하게 닿을 수 있는지가 제일 마음에 걸려요.' },
      { match: /.*/, text: '저는 병원 가는 길이 걱정인 어르신 역할이에요. 제 경험만 이야기할 수 있어요.' },
    ],
  },
  river: {
    name: '환경 단체',
    role: '하천 생태 우려',
    cards: [
      { match: /(왜|불편|힘들|어때)/, text: '공사 때문에 하천 생물의 서식지가 흔들릴까 봐 걱정돼요.' },
      { match: /(바라|원해|필요)/, text: '다리를 만들 때 하천이 덜 다치는 방법도 함께 고민해 주면 좋겠어요.' },
      { match: /.*/, text: '저는 하천 생태를 걱정하는 환경 단체 역할이에요. 제 걱정을 들려줄 수 있어요.' },
    ],
  },
}

export function residentCard(resident: Resident, ask: string): string {
  const info = RESIDENT_INFO[resident]
  return (info.cards.find((c) => c.match.test(ask)) ?? info.cards[info.cards.length - 1]).text
}

export const ROLE_CARDS_LESSON6 = RESIDENTS.map((r) => ({
  resident: r,
  title: `${RESIDENT_INFO[r].name} 역할 카드`,
  text: `${RESIDENT_INFO[r].role}이(가) 가장 큰 걱정인 입장에서 우리 제안을 읽어 보세요. (정적 역할 카드이며 AI가 답하지 않아요)`,
}))

// 서버(engine.ts)와 브라우저 대체 카드(client.ts)가 함께 쓰는 고정 문구. 한 곳에서만 고친다.
export const CARD_TEXT = {
  help: '위쪽에 차시와 저장 상태가 있고, 활동 화면 아래쪽의 이전·다음 버튼으로 단계를 옮겨요. 막히면 언제든 닫아도 돼요.',
  roleCards: '주민 역할 카드를 골라 그 입장에서 읽어 보세요.',
  roleCardsLabel: '가상 주민 역할 카드',
  residentClosed: '주민 인터뷰는 2차시에서만 열려요.',
  tourAsk: '화면 탐색, 개념, 수업 운영에 대해 물어봐 주세요.',
} as const

export const tourSuggestion = (chapter: number) => `${chapter}차시로 이동하는 것을 제안해요. 직접 눌러 이동해 주세요.`

export const TEACHER_CARD = {
  basic: '방향 효과를 보려면 차량·지지·재료 중 실제로 달라진 항목을 짚고, 무엇을 같게 할까?',
  standard: '두 실험에서 실제로 달라진 항목은 무엇이고, 방향 효과를 보려면 무엇을 같게 둘까?',
  deep: '결과 차이를 방향 효과로 말하려면 어떤 항목을 같게 두어야 하고 그 이유는 무엇일까?',
} as const

export const TOUR_STEPS = [
  { target: '수업 목적', text: '이 마을은 학생이 이동 접근성 문제를 직접 판단해 보는 수업이에요. 먼저 마을 지도를 둘러볼까요?' },
  { target: '모둠 기록', text: '모둠 기록 영역에서 학생이 남긴 근거와 판단을 볼 수 있어요. 지금 한번 열어 보세요.' },
  { target: '구조대 토끼', text: '구조대 토끼는 학생에게 질문만 건네요. 학생 화면에서 해석을 쓴 뒤 직접 눌러 확인해 보세요.' },
  { target: '개입 신호', text: '교사용 화면에서 근거가 비어 있는 곳과 추천 발문을 볼 수 있어요.' },
  { target: '차시 이동', text: '준비가 되면 2차시 현장 조사로 이동해 볼까요? 이동은 직접 눌러서만 해요.' },
] as const

export const TOUR_FAQ: { match: RegExp; kind: 'screen' | 'concept' | 'class'; text: string; chapter?: number }[] = [
  { match: /(어디|화면|버튼|메뉴)/, kind: 'screen', text: '위쪽에는 현재 차시와 저장 상태가 있고, 활동 화면 아래쪽에서 이전·다음 단계로 옮겨요.' },
  { match: /(SDG|지속가능|개념|접근성)/, kind: 'concept', text: 'SDG 11은 모두가 안전하게 오갈 수 있는 도시를 만드는 목표예요. 이 수업에서는 다리가 끊긴 뒤 누구의 이동이 불편해졌는지 비교해요.' },
  { match: /(수업|운영|진행|모둠|시간)/, kind: 'class', text: '45분씩 6차시로 진행하고 모둠은 태블릿 한 대로 함께 활동해요. 교사 화면에서 모둠별 기록을 볼 수 있어요.' },
  { match: /(다음|이동|차시|챕터)/, kind: 'class', text: '다음 활동으로 넘어갈 준비가 되었다면 2차시를 제안해요. 이동은 직접 눌러 주세요.', chapter: 2 },
]
