// 외부로 보내기 전 개인정보·인증값을 최소화한다. 이름은 패턴으로 완전 식별할 수 없으므로
// "이름은 OO" 형태와 숫자 식별자만 가리고, 전체 record는 어떤 경우에도 보내지 않는다.
const RULES: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[이메일]'],
  [/\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b/g, '[전화]'],
  [/\b(sk|pk|key|token|ghp|AIza)[-_A-Za-z0-9]{12,}\b/gi, '[인증값]'],
  [/(\d\s*학년\s*)?\d{1,2}\s*반\s*\d{1,2}\s*번/g, '[학번]'],
  [/\b\d{4,6}\b/g, '[번호]'],
  [/이름은\s*[가-힣]{2,4}(이에요|이야|입니다|예요|이라고)?/g, '[이름]'],
]

export function sanitize(text: unknown, max = 300): string {
  let s = typeof text === 'string' ? text : ''
  s = s.replace(/[\u0000-\u001f\u007f]/g, ' ')
  for (const [re, to] of RULES) s = s.replace(re, to)
  s = s.replace(/\s+/g, ' ').trim()
  return s.length > max ? s.slice(0, max) : s
}
