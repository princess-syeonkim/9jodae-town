// Provider Adapter. 서버 전용: 이 파일은 'use client' 컴포넌트에서 import하지 않는다.
// 키는 process.env에서만 읽고 저장·출력·반환하지 않는다.

export type ProviderErrorCode = 'unconfigured' | 'rate-limit' | 'timeout' | 'bad-response' | 'http'
export class ProviderError extends Error {
  code: ProviderErrorCode
  constructor(code: ProviderErrorCode) {
    super(code)
    this.code = code
  }
}

export type CompleteArgs = { system: string; user: string; signal?: AbortSignal; maxTokens?: number }
export interface Provider {
  name: string
  // 대회가 허용한 무료 제공자로 문서에 확정되고 실호출이 검증된 경우에만 true. 지금은 어느 것도 아님.
  verified: boolean
  complete(args: CompleteArgs): Promise<string>
}

export type AllowedEntry = { baseUrl: string; models: readonly string[] }

// 서버 고정 허용 목록. 대회 허용 무료 제공자·모델이 확정되기 전까지 비어 있어
// 어떤 환경변수 조합으로도 외부 호출이 켜지지 않는다. (사용자 지정 URL 금지)
export const ALLOWED_PROVIDERS: Record<string, AllowedEntry> = {}

export type ResolvedConfig =
  | { mode: 'card'; reason: 'disabled' | 'unconfirmed-provider' | 'unconfirmed-model' | 'url-not-allowed' | 'no-key' }
  | { mode: 'live'; provider: string; baseUrl: string; model: string }

type Env = Record<string, string | undefined>

export function resolveConfig(env: Env, allowed: Record<string, AllowedEntry> = ALLOWED_PROVIDERS): ResolvedConfig {
  if (env.AI_ENABLED !== 'true') return { mode: 'card', reason: 'disabled' }
  const name = (env.AI_PROVIDER ?? '').trim()
  const entry = Object.prototype.hasOwnProperty.call(allowed, name) ? allowed[name] : undefined
  if (!entry) return { mode: 'card', reason: 'unconfirmed-provider' }
  const base = (env.AI_BASE_URL ?? '').replace(/\/+$/, '')
  if (base !== entry.baseUrl.replace(/\/+$/, '')) return { mode: 'card', reason: 'url-not-allowed' }
  const model = (env.AI_MODEL ?? '').trim()
  if (!entry.models.includes(model)) return { mode: 'card', reason: 'unconfirmed-model' }
  if (!env.AI_API_KEY) return { mode: 'card', reason: 'no-key' }
  return { mode: 'live', provider: name, baseUrl: entry.baseUrl.replace(/\/+$/, ''), model }
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal }) => Promise<{
  ok: boolean
  status: number
  json(): Promise<unknown>
}>

// OpenAI 호환 chat/completions 요청·응답 어댑터. 제공자별 확정 사양이 없으므로 미검증.
export function createHttpProvider(
  cfg: { provider: string; baseUrl: string; model: string },
  apiKey: string,
  fetchImpl: FetchLike,
  timeoutMs = 8000,
): Provider {
  return {
    name: cfg.provider,
    verified: false,
    async complete({ system, user, signal, maxTokens = 120 }) {
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), timeoutMs)
      const onAbort = () => ctl.abort()
      signal?.addEventListener('abort', onAbort)
      try {
        const res = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model: cfg.model,
            max_tokens: maxTokens,
            temperature: 0.3,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
          }),
          signal: ctl.signal,
        })
        if (res.status === 429) throw new ProviderError('rate-limit')
        if (!res.ok) throw new ProviderError('http')
        const body = (await res.json()) as { choices?: { message?: { content?: unknown } }[] }
        const content = body?.choices?.[0]?.message?.content
        if (typeof content !== 'string' || !content.trim()) throw new ProviderError('bad-response')
        return content.trim()
      } catch (e) {
        if (e instanceof ProviderError) throw e
        if (ctl.signal.aborted) throw new ProviderError('timeout')
        throw new ProviderError('bad-response')
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
      }
    },
  }
}

export type MockBehavior =
  | { type: 'text'; texts: string[] }
  | { type: 'error'; code: ProviderErrorCode }
  | { type: 'delay'; ms: number; text: string }

// 테스트 전용 모의 제공자. 외부 호출을 하지 않는다.
export function createMockProvider(b: MockBehavior): Provider & { calls: number } {
  const p = {
    name: 'mock',
    verified: false,
    calls: 0,
    async complete({ signal }: CompleteArgs) {
      const n = p.calls++
      if (b.type === 'error') throw new ProviderError(b.code)
      if (b.type === 'delay') {
        await new Promise<void>((res, rej) => {
          const t = setTimeout(res, b.ms)
          signal?.addEventListener('abort', () => {
            clearTimeout(t)
            rej(new ProviderError('timeout'))
          })
        })
        return b.text
      }
      return b.texts[Math.min(n, b.texts.length - 1)]
    },
  }
  return p
}
