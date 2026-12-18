import { notFound } from 'next/navigation'
import CheckClient from './CheckClient'

/** 개발 확인용 화면. 배포 환경에서는 열리지 않는다. */
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <CheckClient />
}
