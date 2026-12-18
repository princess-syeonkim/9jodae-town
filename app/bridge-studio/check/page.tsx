import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import CheckClient from './CheckClient'

export const metadata: Metadata = {
  title: '교량 실습실 독립 검증 (개발용)',
  robots: { index: false, follow: false },
}

/** 개발 전용 독립 검증 화면(/bridge-studio/check). 운영 빌드에서는 404로 막는다. */
export default function BridgeStudioCheckPage() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <CheckClient />
}
