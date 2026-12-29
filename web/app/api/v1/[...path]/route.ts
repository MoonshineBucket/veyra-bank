import { NextRequest, NextResponse } from 'next/server'

const backend = process.env.VEYRA_API_URL || 'http://127.0.0.1:8090'
const cookie = 'veyra-session'
const paths =
  /^(GET (support|admin(?:\/[\da-f-]{36})?|wallet|accounts\/[\da-f-]{36}\/(statement|receipts\/[\da-f-]{36}))|DELETE schedules\/[\da-f-]{36}|POST (family|purchases\/[\da-f-]{36}|accounts\/[\da-f-]{36}\/(details|history)|support|phone\/resolve|admin\/[\da-f-]{36}|schedules|auth\/(login|register|demo|logout)|transfers|products(?:\/quote)?|live-ticket)|PUT (home|cashback(?:\/partner)?|budgets|profile|notifications\/read|accounts\/[\da-f-]{36}\/(card|limit|pin))|(PUT|DELETE) (phone|templates\/[\da-f-]{36}|notifications\/device))$/

async function proxy(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const path = (await params).path.join('/')
  if (!paths.test(req.method + ' ' + path)) return new NextResponse(null, { status: 404 })
  // Non-simple requests require a same-origin client. Never forward cookies to Spring.
  if (req.headers.get('x-veyra-client') !== '1' || req.headers.get('sec-fetch-site') === 'cross-site') {
    return new NextResponse(null, { status: 403 })
  }
  const starting = path.startsWith('auth/') && path !== 'auth/logout'
  const token = req.cookies.get(cookie)?.value
  const headers = new Headers({ 'Content-Type': 'application/json' })
  if (token && !starting) headers.set('Authorization', 'Bearer ' + token)
  const key = req.headers.get('idempotency-key')
  if (key) headers.set('Idempotency-Key', key)
  try {
    const upstream = await fetch(backend + '/api/v1/' + path, {
      method: req.method,
      headers,
      cache: 'no-store',
      redirect: 'error',
      body: req.method === 'GET' || req.method === 'DELETE' ? undefined : await req.text(),
      signal: AbortSignal.timeout(12000),
    })
    if (upstream.ok && upstream.headers.get('content-type')?.includes('application/pdf')) {
      return new NextResponse(upstream.body, {
        headers: {
          'Content-Type': 'application/pdf',
          'Cache-Control': 'no-store',
          'Content-Disposition': upstream.headers.get('content-disposition') || 'attachment',
        },
      })
    }
    const data = await upstream.json().catch(() => null)
    const result =
      starting && upstream.ok
        ? NextResponse.json({ authenticated: true })
        : upstream.status === 204
          ? new NextResponse(null, { status: 204 })
          : NextResponse.json(data, { status: upstream.status })
    if (starting && upstream.ok) {
      if (token)
        await fetch(backend + '/api/v1/auth/logout', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token },
          redirect: 'error',
          signal: AbortSignal.timeout(3000),
        }).catch(() => {})
      result.cookies.set(cookie, data.token, {
        httpOnly: true,
        sameSite: 'strict',
        path: '/api/v1',
        secure: req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https',
        maxAge: 12 * 3600,
      })
    } else if (path === 'auth/logout' || (!starting && upstream.status === 401)) {
      result.cookies.set(cookie, '', { path: '/api/v1', maxAge: 0 })
    }
    result.headers.set('Cache-Control', 'no-store')
    return result
  } catch {
    return NextResponse.json({ error: 'offline' }, { status: 503 })
  }
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as DELETE }
