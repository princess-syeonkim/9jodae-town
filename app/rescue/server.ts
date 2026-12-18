import { createHttpProvider, resolveConfig, type Provider } from './provider.ts'
import { createRescueService, type RescueRequest } from './engine.ts'

// 서버 전용 모듈(provider가 process.env를 읽음). 클라이언트 컴포넌트에서 import하지 않는다.
// 세션·학급·모둠 권한 확인은 공통 기반이 제공한다. 연결되기 전에는 항상 false이므로
// 실제 외부 호출은 차단되고 카드 모드로만 동작한다.
type Auth = (req: RescueRequest, http: Request) => boolean
let authorizeLive: Auth = () => false
let teacherVerified: Auth = () => false
export function setRescueAuth(a: { live?: Auth; teacher?: Auth }) {
  if (a.live) authorizeLive = a.live
  if (a.teacher) teacherVerified = a.teacher
}

function buildProvider(): Provider | null {
  const cfg = resolveConfig(process.env)
  if (cfg.mode !== 'live') return null
  return createHttpProvider(cfg, process.env.AI_API_KEY ?? '', (url, init) => fetch(url, init))
}

const service = createRescueService({
  provider: buildProvider(),
  authorizeLive: (r, ctx) => authorizeLive(r, ctx as Request),
  teacherVerified: (r, ctx) => teacherVerified(r, ctx as Request),
})

export const handleHttp = (http: Request, body: unknown) => service.handle(body, http)
