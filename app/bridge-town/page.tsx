'use client'

import Link from 'next/link'
import styles from './page.module.css'

export default function BridgeTownHome() {
  return (
    <main className={styles.home}>
      <h1>다시 잇는 우리 마을 · BRIDGE TOWN</h1>
      <p>지난여름 폭우로 다리가 끊겼어요. 누구의 이동을 어떻게 회복할까요?</p>
      <p className="badge">로컬 예시 전용 · 실제 학급 데이터가 아니에요</p>
      <div className={styles.actions}>
        <Link href="/guided-demo"><button className="primary">체험 입장</button></Link>
      </div>
    </main>
  )
}
