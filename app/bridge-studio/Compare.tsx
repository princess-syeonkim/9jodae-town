'use client'

import type { Design, Record6, Run } from '../shared/contract'
import { DesignSvg } from './DesignSvg'
import { evidenceGaps, peakXs, splitHistory, VEHICLE_NAME, type DriveTexts } from './flow'
import { changeSummary, FACTOR_LABEL, firstAttempt, keyOfEdge, MODEL_LIMITS, STATE_INFO, stateOf } from './model'
import s from './studio.module.css'
import { fmtM, fmtPeak, Notice, ProfileChart, signed, type Series } from './ui'

export type CompareRecord = Pick<Record6, 'first' | 'last' | 'history' | 'vehicle' | 'criteria'>
export type CompareView = 'overlay' | 'side'

/**
 * 전후 비교 자료. first는 목표 차량의 최초 정상 계산(저장 후 불변), attempt는 실패까지 포함한 첫 시도,
 * last는 최신 정상 재실험. 목표 차량이 아닌 탐색 결과는 explore로 따로 둔다.
 */
export function compareData(r: CompareRecord) {
  const { target, explore } = splitHistory(r)
  return {
    first: r.first,
    last: r.last,
    attempt: firstAttempt(r),
    latest: target.length ? target[target.length - 1] : undefined,
    summary: changeSummary(r.first, r.last),
    explore,
  }
}
export type CompareData = ReturnType<typeof compareData>

/** 지운 부재만 남긴 앞 설계. 좌표 기준 차이(diffDesign)와 같은 부재만 점선으로 겹친다. */
function removedOnly(d: Design, removed: string[]): Design {
  const keep = new Set(removed)
  return { nodes: d.nodes, edges: d.edges.filter((e) => keep.has(keyOfEdge(e))), ties: [] }
}

const where = (run: Run) => {
  const xs = peakXs(run)
  return xs.length ? `x=${xs.join(',')}m` : '-'
}
const stateText = (run: Run | undefined) => STATE_INFO[stateOf(run)].label

/** 무대: 앞뒤 설계를 겹치거나 나란히 놓고, 같은 0~60 배율의 처짐 그래프를 함께 보여 준다. */
export function CompareStage({ data, view, onView, memberColor, roadColor }: {
  data: CompareData
  view: CompareView
  onView: (v: CompareView) => void
  memberColor?: string
  roadColor?: string
}) {
  const { first, last, summary } = data
  const diff = summary.diff
  const series: Series[] = []
  if (first) series.push({ key: 'first', label: `앞: 최초 정상 계산 ${first.id}`, profile: first.profile, tone: last ? 'before' : 'after' })
  if (last) series.push({ key: 'last', label: `뒤: 최신 재실험 ${last.id}`, profile: last.profile, tone: 'after' })
  return (
    <>
      <div className={s.stageBar} role="toolbar" aria-label="비교 보기">
        <div className={s.seg}>
          <button type="button" className={s.tool} aria-pressed={view === 'overlay'} onClick={() => onView('overlay')}>겹쳐 보기</button>
          <button type="button" className={s.tool} aria-pressed={view === 'side'} onClick={() => onView('side')}>나란히 보기</button>
        </div>
        <span className={s.hint}>
          <b style={{ color: '#174d44' }}>＋ 초록 굵은 선</b> 더한 부재 · <b style={{ color: '#a8402f' }}>− 벽돌색 점선</b> 지운 부재
        </span>
      </div>
      <div className={s.stageBody}>
        <div className={s.compare} data-view={view} data-added={diff?.added.length ?? 0} data-removed={diff?.removed.length ?? 0}>
          {!first ? (
            <div className={s.center}>
              <Notice tone="warn">목표 차량의 정상 계산 결과가 아직 없어요. DRIVE에서 목표 차량으로 주행하면 비교할 수 있어요.</Notice>
            </div>
          ) : !last || !diff ? (
            <figure className={s.overlayFig}>
              <figcaption>앞: 최초 정상 계산 · 개선 후 재실험을 기다려요</figcaption>
              <DesignSvg design={first.design} memberColor={memberColor} roadColor={roadColor} title="최초 정상 계산 때의 설계" />
            </figure>
          ) : view === 'overlay' ? (
            <figure className={s.overlayFig}>
              <figcaption>뒤 설계 위에 앞 설계에서 지운 부재를 겹쳤어요</figcaption>
              <DesignSvg design={last.design} ghost={removedOnly(first.design, diff.removed)} marks={{ added: diff.added }}
                memberColor={memberColor} roadColor={roadColor}
                title={`겹쳐 보기: 더한 부재 ${diff.added.length}개, 지운 부재 ${diff.removed.length}개`} />
            </figure>
          ) : (
            <div className={s.pair}>
              <figure>
                <figcaption>앞 · 최초 정상 계산</figcaption>
                <DesignSvg design={first.design} marks={{ removed: diff.removed }} memberColor={memberColor} roadColor={roadColor}
                  title={`앞 설계: 지울 부재 ${diff.removed.length}개 표시`} />
              </figure>
              <figure>
                <figcaption>뒤 · 최신 재실험</figcaption>
                <DesignSvg design={last.design} marks={{ added: diff.added }} memberColor={memberColor} roadColor={roadColor}
                  title={`뒤 설계: 더한 부재 ${diff.added.length}개 표시`} />
              </figure>
            </div>
          )}
          {first ? (
            <div className={s.chartFit}>
              <ProfileChart series={series} showNumbers peaks={last ? peakXs(last) : peakXs(first)}
                label={`앞뒤 처짐 그래프(같은 배율). 앞 최대 ${fmtPeak(first.peak)}${last ? `, 뒤 최대 ${fmtPeak(last.peak)}` : ''}`} />
            </div>
          ) : null}
        </div>
      </div>
    </>
  )
}

/** 옆 패널: 숫자 비교·공정한 비교 판단·성공 기준·부족한 근거·모형의 한계. */
export function CompareFacts({ data, criteria, texts }: { data: CompareData; criteria: string[]; texts: DriveTexts }) {
  const { first, last, attempt, latest, summary, explore } = data
  const gaps = evidenceGaps({ first, last }, texts)
  const verdict = summary.verdict
  const diff = summary.diff
  const peakWord = (d: number | null) => (d === null ? '' : d < 0 ? '줄었어요' : d > 0 ? '늘었어요' : '같아요')
  return (
    <>
      <section className={s.panel} aria-label="숫자로 비교">
        <h3>숫자로 비교</h3>
        {first ? (
          <table className={s.table}>
            <thead>
              <tr><th scope="col">항목</th><th scope="col">앞</th><th scope="col">뒤</th><th scope="col">변화</th></tr>
            </thead>
            <tbody>
              <tr><th scope="row">차량</th><td>{VEHICLE_NAME[first.vehicle]}</td><td>{last ? VEHICLE_NAME[last.vehicle] : '-'}</td><td>{last ? (last.vehicle === first.vehicle ? '같음' : '다름') : ''}</td></tr>
              <tr><th scope="row">재료</th><td>{fmtM(first.material)}</td><td>{last ? fmtM(last.material) : '-'}</td><td>{summary.materialDelta !== null ? `${signed(summary.materialDelta)}m` : ''}</td></tr>
              <tr><th scope="row">최대 처짐</th><td>{fmtPeak(first.peak)}</td><td>{last ? fmtPeak(last.peak) : '-'}</td><td>{summary.peakDelta !== null ? `${signed(summary.peakDelta, 2)} ${peakWord(summary.peakDelta)}` : ''}</td></tr>
              <tr><th scope="row">많이 처진 곳</th><td>{where(first)}</td><td>{last ? where(last) : '-'}</td><td /></tr>
              {diff ? <tr><th scope="row">부재</th><td colSpan={2}>＋{diff.added.length} / −{diff.removed.length}</td><td>{diff.tiesAdded.length || diff.tiesRemoved.length ? `가로 연결 ＋${diff.tiesAdded.length}/−${diff.tiesRemoved.length}` : ''}</td></tr> : null}
            </tbody>
          </table>
        ) : <p className={s.hint}>아직 비교할 정상 계산이 없어요.</p>}
        {first ? <p className={s.hint}>실험 근거: 앞 {first.id}{last ? ` · 뒤 ${last.id}` : ''}</p> : null}
        {attempt && (!first || attempt.id !== first.id) ? (
          <p className={s.hint}>목표 차량 첫 시도({attempt.id})는 ‘{stateText(attempt)}’였어요.{first ? ' 비교의 시작점은 최초 정상 계산이에요.' : ''}</p>
        ) : null}
        {latest && last && latest.id !== last.id && stateOf(latest) !== 'normal' ? (
          <p className={s.hint}>가장 최근 시도({latest.id})는 ‘{stateText(latest)}’라서 그 전 정상 재실험과 비교해요.</p>
        ) : null}
      </section>

      <section className={s.panel} aria-label="공정한 비교인가요">
        <h3>공정한 비교인가요?</h3>
        {verdict ? (
          <>
            {verdict.factors.length ? (
              <div className={s.chips} aria-label="바뀐 요소">
                {verdict.factors.map((f) => <span key={f} className={s.badge} data-tone={f === 'structure' ? 'good' : 'warn'}>{f === 'structure' ? '✓' : '!'} {FACTOR_LABEL[f]}</span>)}
              </div>
            ) : null}
            <Notice tone={verdict.fair ? (verdict.factors.includes('structure') ? 'good' : 'info') : 'warn'}>{verdict.text}</Notice>
            {verdict.many ? <p className={s.hint}>두 가지 이상이 함께 바뀌었어요. 원인을 나누려면 하나씩 바꿔 보세요. 탐색은 계속해도 돼요.</p> : null}
          </>
        ) : <p className={s.hint}>최초 정상 계산과 개선 후 재실험이 모두 있어야 비교할 수 있어요.</p>}
        {diff?.color ? <p className={s.hint}>색 변경은 비교에서 빼요. 색만 바꾼 것은 개선으로 세지 않아요.</p> : null}
      </section>

      <section className={s.panel} aria-label="성공 기준">
        <h3>우리 모둠 성공 기준</h3>
        {criteria.length ? <ul className={s.list}>{criteria.map((c, i) => <li key={`${i}-${c}`}>{c}</li>)}</ul> : <p className={s.hint}>2차시에 정한 기준이 없어요. 최종 이유에 판단 기준을 함께 적어요.</p>}
      </section>

      <section className={s.panel} aria-label="부족한 근거">
        <h3>6차시로 넘기기 전에</h3>
        {gaps.length ? (
          <ul className={s.list} data-gaps={gaps.length}>{gaps.map((g) => <li key={g}><b aria-hidden="true">! </b>{g}</li>)}</ul>
        ) : <Notice tone="good">필요한 근거가 모두 있어요.</Notice>}
        <p className={s.hint} style={{ marginTop: 6 }}>근거가 부족해도 제출할 수 있어요. 6차시에서 보완해요.</p>
      </section>

      {explore.length ? (
        <section className={s.panel} aria-label="탐색 결과">
          <h3>다른 차량 탐색 {explore.length}회 · 비교에서 빼요</h3>
          <ul className={s.list}>
            {explore.slice(-5).map((h, i) => <li key={`${i}-${h.id}`}>{VEHICLE_NAME[h.vehicle]} · {stateText(h)} · 최대 {fmtPeak(h.peak)}</li>)}
          </ul>
        </section>
      ) : null}

      <section className={s.panel} aria-label="모형의 한계">
        <h3>모형의 한계</h3>
        <ul className={s.list}>{MODEL_LIMITS.map((t) => <li key={t} className={s.hint}>{t}</li>)}</ul>
      </section>
    </>
  )
}
