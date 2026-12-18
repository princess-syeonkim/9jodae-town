/**
 * 교사용 개념 설명 카드. 학생용 코치의 '정답 비공개' 제한을 그대로 적용하지 않고, 교사가 수업에서 바로 쓸
 * 짧은 교수 활동과 이해 확인 질문 하나를 준다. 학생에게 자동 전송하지 않으며 숫자 계산값은 담지 않는다.
 */
export type ConceptCard = { id: string; title: string; explain: string; activity: string; check: string }

const CARDS: { id: string; match: RegExp; card: Omit<ConceptCard, 'id'> }[] = [
  {
    id: 'tension-compression', match: /(인장|압축|당기|누르|밀)/,
    card: {
      title: '인장과 압축',
      explain: '인장은 막대를 길게 늘이려는 당김, 압축은 짧게 줄이려는 누름이에요.',
      activity: '두 학생이 막대(빨대나 자)의 양끝을 잡고 먼저 서로 당겨 보고, 이어서 마주 밀어 보게 해요. 어느 쪽에서 막대가 길어지려 하고 어느 쪽에서 짧아지려 하는지 손의 느낌으로 말하게 해요. 1~2분이면 충분해요.',
      check: '다리 그림에서 아래쪽에 있는 막대는 손으로 어떻게 하는 것과 닮았는지 말해 볼래?',
    },
  },
  {
    id: 'triangle', match: /(삼각형|대각|버티|안정)/,
    card: {
      title: '삼각형이 잘 버티는 까닭',
      explain: '삼각형은 한 변을 눌러도 모양이 쉽게 바뀌지 않아 힘이 변을 따라 나뉘어 전달돼요.',
      activity: '빨대 네 개와 세 개로 각각 모양을 만들어 모서리를 살짝 눌러 보게 해요. 어느 모양이 더 쉽게 찌그러지는지 손으로 확인하게 해요.',
      check: '막대를 하나 더 넣어 삼각형을 만든 곳이 우리 다리 어디인지 가리켜 볼래?',
    },
  },
  {
    id: 'control-variable', match: /(통제|같게|조건|변인|공정)/,
    card: {
      title: '조건 하나만 바꾸기',
      explain: '두 결과를 견주려면 바꾸는 조건은 하나, 나머지는 같아야 차이의 이유를 말할 수 있어요.',
      activity: '두 실험의 조건표를 나란히 놓고 ‘같은 것’과 ‘다른 것’ 칸으로 학생이 직접 나누게 해요.',
      check: '두 실험에서 다르게 한 것은 하나뿐이었는지 표에서 확인해 볼래?',
    },
  },
]

/** 질문에 맞는 개념 카드. 맞는 것이 없으면 null(엉뚱한 설명을 만들지 않는다). */
export function conceptCardFor(teacherQuestion: string): ConceptCard | null {
  const q = teacherQuestion.trim()
  if (!q) return null
  const hit = CARDS.find((c) => c.match.test(q))
  return hit ? { id: hit.id, ...hit.card } : null
}

export const CONCEPT_IDS = CARDS.map((c) => c.id)
