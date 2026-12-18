'use client'

import type { Record6, Run } from '../shared/contract'
import { VEHICLE_LABEL } from '../shared/config'
import { DesignSvg } from '../bridge-studio/DesignSvg'
import { readReason } from '../bridge-studio/model'
import { fmtM, fmtPeak } from '../bridge-studio/format'
import Portfolio from '../inquiry-hub/Portfolio'
import { emptyAssessments } from '../inquiry-hub/assessment'
import Modal from './Modal'
import { installState, needItems, statementOf, trialOf } from './model'
import { GROUP } from './store'
import s from './showcase.module.css'

function Fig({ title, run }: { title: string; run: Run | null }) {
  return (
    <figure className={s.recFig}>
      <div className={s.recDraw}>
        {run ? <DesignSvg design={run.design} compact title={title} /> : <p className={s.placeholder}>아직 없어요</p>}
      </div>
      <figcaption>
        <b>{title}</b>
        {run && <span>처짐 {fmtPeak(run.peak)} · 재료 {fmtM(run.material)}</span>}
      </figcaption>
    </figure>
  )
}

/** 마을에 공개할 수 있는 탐구 기록. 학생 개인 성찰·교사 메모·평가는 넣지 않는다. */
export default function RecordsDialog({ record, onClose }: { record: Record6; onClose: () => void }) {
  const t = trialOf(record)
  const inst = installState(record)
  const reason = readReason(record).trim()
  const statement = statementOf(record).trim()
  const needs = needItems(record)
  const vehicle = t.first ? VEHICLE_LABEL[t.first.vehicle] : record.vehicle ? VEHICLE_LABEL[record.vehicle] : ''
  const status = inst.state === 'installed' ? '다리 설치 완료 · 실험 기준을 채웠어요'
    : inst.state === 'preview' ? `검토 중인 설계 · ${inst.reason}` : '아직 다리를 놓지 않았어요'
  return (
    <Modal title="탐구 기록 보기" onClose={onClose} wide>
      <div className={s.rec}>
        <header className={s.recHead}>
          <h3>{GROUP}모둠 · {record.problem || '우리 모둠이 고른 문제'}{vehicle && ` · ${vehicle}`}</h3>
          <span className={s.chip} data-state={inst.state}>{status}</span>
        </header>

        <section aria-label="주민이 바라는 것">
          <h4>주민이 바라는 것</h4>
          {needs.length
            ? <ul className={s.needList}>{needs.map((n, i) => <li key={i}>{n.label ? <b data-kind={/충돌/.test(n.label) ? 'conflict' : 'need'}>{n.label}</b> : null}<span>{n.text}</span></li>)}</ul>
            : <p><span className={s.unfilled}>미작성</span></p>}
        </section>

        <section aria-label="처음 설계와 최종 설계">
          <h4>처음 설계와 최종 설계</h4>
          <div className={s.recPair}>
            <Fig title="처음 설계" run={t.first} />
            <Fig title="최종 설계" run={t.final} />
          </div>
        </section>

        <section aria-label="우리 모둠의 이유와 한계">
          <h4>우리 모둠의 이유와 한계</h4>
          <dl>
            <dt>고친 이유</dt><dd>{reason || <span className={s.unfilled}>미작성</span>}</dd>
            <dt>제안 한 문장</dt><dd>{statement || <span className={s.unfilled}>미작성</span>}</dd>
            <dt>남은 한계</dt><dd>{record.limits.trim() || <span className={s.unfilled}>미작성</span>}</dd>
          </dl>
        </section>

        <details className={s.what}>
          <summary>자세한 탐구 포트폴리오 보기</summary>
          <Portfolio record={record} assessments={emptyAssessments()} feedbacks={[]} audience="public" />
        </details>
      </div>
    </Modal>
  )
}
