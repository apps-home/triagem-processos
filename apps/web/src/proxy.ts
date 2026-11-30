import { type NextRequest, NextResponse } from 'next/server'

import { SESSION_COOKIE, isValidSessionToken } from '@/server/session-token'

const PUBLIC_PATHS = ['/entrar', '/api/session']

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (PUBLIC_PATHS.some((path) => pathname === path)) return NextResponse.next()

  const secret = process.env.SESSION_SECRET ?? ''
  const token = request.cookies.get(SESSION_COOKIE)?.value

  if (secret.length >= 32 && (await isValidSessionToken(token, secret))) {
    return NextResponse.next()
  }

  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { statusCode: 401, error: 'Unauthorized', message: 'Sessão expirada. Entre novamente.' },
      { status: 401 }
    )
  }

  return NextResponse.redirect(new URL('/entrar', request.url))
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg).*)']
}
