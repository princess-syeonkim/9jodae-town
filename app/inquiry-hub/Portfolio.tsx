'use client'

import type { Record6 } from '../shared/contract'
import { buildPortfolio, type Assessments, type Audience } from './assessment'
import type { TeacherFeedback } from './feedback'
import s from './inquiry.module.css'

export type PortfolioProps = { record: Record6; assessments: Assessments; feedbacks: TeacherFeedback[]; audience: Audience }

/** 누적 포트폴리오. 쓰지 않은 칸은 '아직 작성 전'으로 보이고, 공개용에는 개인 기록이 포함되지 않는다. */
export default function Portfolio({ record, assessments, feedbacks, audience }: PortfolioProps) {
  const sections = buildPortfolio(record, assessments, feedbacks, audience)
  return (
    <section className={s.card} aria-label={audience === 'public' ? '공개 포트폴리오' : '교사용 포트폴리오'}>
      <h2>{audience === 'public' ? '공개 포트폴리오' : '교사용 포트폴리오'}</h2>
      {sections.map((sec) => (
        <div key={sec.lesson}>
          <h3 style={{ margin: '4px 0' }}>{sec.lesson}차시 {sec.title}</h3>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {sec.rows.map((r, i) => {
              const lines = r.text && r.text.includes('\n') ? r.text.split('\n').filter(Boolean) : null
              return (
                <li key={i} data-run={r.runId}>
                  {r.label}:{' '}
                  {lines ? <ul style={{ margin: '2px 0', paddingLeft: 16 }}>{lines.map((l, k) => <li key={k}>{l}</li>)}</ul> : (r.text ?? <em>아직 작성 전</em>)}
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      <button type="button" className={`${s.btn} ${s.noprint}`} onClick={() => window.print()}>인쇄 보기</button>
    </section>
  )
}
