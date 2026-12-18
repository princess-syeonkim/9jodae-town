'use client'

import { useState } from 'react'
import type { ComponentType } from 'react'
import type { Lesson, ToolProps } from '../shared/contract'
import s from './lessons.module.css'
import Aid from './Aid'
import { LESSONS } from './data'
import { SaverContext, useSaverRoot, useStep as useStepIndex } from './hooks'
import { lessonMissing } from './model'
import Lesson1 from './Lesson1'
import Lesson2 from './Lesson2'
import Lesson3 from './Lesson3'
import Lesson4 from './Lesson4'
import Lesson6 from './Lesson6'
import { TeacherBoard, TeacherSide } from './TeacherView'
import type { LessonCtx } from './ui'

type Mine = Exclude<Lesson, 5>
const VIEWS: Record<Mine, ComponentType<LessonCtx>> = { 1: Lesson1, 2: Lesson2, 3: Lesson3, 4: Lesson4, 6: Lesson6 }
const BG: Record<string, string> = { 'survey-room': s.bg_survey, 'research-room': s.bg_research, workshop: s.bg_workshop, 'council-room': s.bg_council }
const STATUS_TEXT = { idle: '저장 대기', saving: '저장 중', saved: '저장됨', failed: '저장 실패' } as const

/** 1·2·3·4·6차시 학생/교사 수업 화면. 공용 플랫폼이 ToolProps를 주입한다. */
export default function LessonPanel(p: ToolProps) {
  if (p.lesson === 5) {
    return (
      <div className={s.root}>
        <p className={s.notice} style={{ margin: 24 }}>5차시 화면은 이 패널에서 다루지 않아요.</p>
      </div>
    )
  }
  return <Panel key={`${p.group}-${p.lesson}-${p.role}`} p={p} lesson={p.lesson} />
}

function Panel({ p, lesson }: { p: ToolProps; lesson: Mine }) {
  const def = LESSONS[lesson]
  const steps = def.steps
  const saver = useSaverRoot(p.patch)
  // 교사 화면은 모둠을 바꿔 봐도 같은 수업 단계에 머물고, 같은 탭의 학생 화면(체험판)과 단계 저장이 섞이지 않는다.
  const [idx, setIdx] = useStepIndex(p.role === 'teacher' ? `lessons:t:L${lesson}` : `lessons:g${p.group}:L${lesson}`, steps.length)
  const [help, setHelp] = useState(false)
  const [confirm, setConfirm] = useState<string[] | null>(null)
  const step = steps[idx]
  const teacher = p.role === 'teacher'
  const View = VIEWS[lesson]
  const goStep = (id: string) => {
    const i = steps.findIndex((x) => x.id === id)
    if (i >= 0) setIdx(i)
  }
  // 교사 진행 신호 "L{n}:{단계}"가 이 차시의 다른 단계를 가리키면 학생에게 안내한다.
  const signalled = !teacher && p.phase?.startsWith(`L${lesson}:`) ? steps.findIndex((x) => `L${lesson}:${x.id}` === p.phase) : -1
  const last = idx === steps.length - 1

  const leave = (fn: () => void) => {
    saver.flushAll()
    fn()
  }
  const finish = () => {
    saver.flushAll()
    const miss = lessonMissing(lesson, p.record)
    if (miss.length) setConfirm(miss)
    else p.finish()
  }

  return (
    <SaverContext.Provider value={saver}>
      <div className={`${s.root} ${BG[def.bg] ?? ''}`} style={{ position: 'relative' }}>
        <header className={s.top}>
          <span className={s.place}>{def.place}</span>
          <span className={s.subject}>{def.subject} · {p.group}모둠{teacher ? ' · 교사' : ''}</span>
          <span className={s.spacer} />
          <span className={`${s.status} ${saver.status !== 'idle' ? s[`status_${saver.status}`] : ''}`} role="status" aria-live="polite">{STATUS_TEXT[saver.status]}</span>
          <button type="button" className={`${s.btn} ${help ? s.chipOn : ''}`} aria-expanded={help} onClick={() => setHelp(!help)}>{teacher ? '교사용 도우미' : '구조대'}</button>
          <button type="button" className={s.btn} onClick={() => saver.flushAll()}>중간 저장</button>
          <button type="button" className={`${s.btn} ${s.ghost}`} onClick={() => leave(p.home)}>마을로</button>
        </header>

        <div className={`${s.body} ${teacher || help ? s.bodyTeacher : ''}`}>
          <main className={s.main}>
            <div className={s.taskBar}>
              <p className={s.task}>{step.task}</p>
              <span className={s.stepTitle}>{idx + 1}/{steps.length} · {step.title}</span>
              <p className={s.done}>완료 조건: {step.done}</p>
            </div>
            {signalled >= 0 && signalled !== idx && (
              <p className={s.notice} role="status">
                선생님이 「{steps[signalled].title}」 단계를 안내하고 있어요.{' '}
                <button type="button" className={`${s.btn} ${s.accent}`} onClick={() => setIdx(signalled)}>그 단계로 가기</button>
              </p>
            )}
            {teacher && <TeacherBoard p={p} lesson={lesson} />}
            {!teacher && <View key={step.id} p={p} stepId={step.id} goStep={goStep} />}
          </main>
          {help ? (
            <div className={s.aside}>
              {/* 교사 화면에서는 같은 자리에 교사용 도우미(관찰 근거·개입 신호·발문 추천)를 연다. */}
              <Aid p={p} kind={teacher ? 'teacher' : 'tour'} student="" title={teacher ? `${p.group}모둠 · 교사용 도우미` : '구조대'} fallback={<p className={s.muted}>지금 할 일: {step.task}<br />막히면 완료 조건을 다시 읽고, 모둠 친구 한 명에게 설명해 보세요.</p>} />
              <button type="button" className={s.btn} onClick={() => setHelp(false)}>{teacher ? '도우미 닫기' : '구조대 닫기'}</button>
            </div>
          ) : teacher ? (
            <TeacherSide p={p} step={step} lesson={lesson} />
          ) : null}
        </div>

        <footer className={s.bottom}>
          <div className={s.bottomLeft}>
            <button type="button" className={s.btn} onClick={() => setIdx(idx - 1)} disabled={idx === 0}>이전</button>
          </div>
          <nav className={s.progress} aria-label="단계">
            {steps.map((x, i) => (
              <button key={x.id} type="button" className={`${s.dot} ${i === idx ? s.dotNow : i < idx ? s.dotPast : ''}`} aria-current={i === idx ? 'step' : undefined} onClick={() => setIdx(i)}>
                {i + 1}. {x.title}
              </button>
            ))}
          </nav>
          {last ? (
            <button type="button" className={`${s.btn} ${s.primary}`} onClick={finish}>차시 마치기</button>
          ) : (
            <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => setIdx(idx + 1)}>다음</button>
          )}
        </footer>

        {confirm && (
          <div className={s.dialogBack} role="presentation">
            <div className={s.dialog} role="dialog" aria-modal="true" aria-label="마치기 확인">
              <b>아직 빈 곳이 있어요</b>
              <ul style={{ margin: 0, paddingLeft: 18 }}>{confirm.map((m) => <li key={m}>{m}</li>)}</ul>
              <div className={s.row}>
                <button type="button" className={`${s.btn} ${s.primary}`} onClick={() => setConfirm(null)}>돌아가서 채우기</button>
                <button type="button" className={s.btn} onClick={() => { setConfirm(null); p.finish() }}>그래도 마치기</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </SaverContext.Provider>
  )
}
