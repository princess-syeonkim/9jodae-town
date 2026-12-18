import { notFound } from 'next/navigation'
import CheckClient from './CheckClient.tsx'

export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <CheckClient />
}
