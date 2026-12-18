import { handleHttp } from '../../rescue/server.ts'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const MAX_BYTES = 32 * 1024

export async function POST(req: Request) {
  const text = await req.text()
  if (text.length > MAX_BYTES) return Response.json({ ok: false, error: 'bad-request', detail: 'too-large' }, { status: 413 })
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return Response.json({ ok: false, error: 'bad-request' }, { status: 400 })
  }
  const res = await handleHttp(req, body)
  return Response.json(res, { status: res.ok ? 200 : 400, headers: { 'cache-control': 'no-store' } })
}
