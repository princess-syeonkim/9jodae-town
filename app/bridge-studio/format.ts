// 숫자 표기(React 없이 테스트할 수 있게 따로 둔다).
export const fmtM = (n: number) => `${Math.round(n * 10) / 10}m`
export const fmtPeak = (n: number | null) => (n === null ? '-' : n.toFixed(2))
export const signed = (n: number, digits = 1) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toFixed(digits)}`
