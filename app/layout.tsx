import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: '다시 잇는 우리 마을 · BRIDGE TOWN',
  description: 'SDG 11 이동 접근성을 다루는 6차시 융합 수업',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  )
}
