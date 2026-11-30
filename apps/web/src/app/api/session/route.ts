import { NextResponse } from 'next/server'
import { z } from 'zod'

import { serverEnv } from '@/server/env'
import { clientKey, errorResponse } from '@/server/http'
import { clearLoginAttempts, isLoginBlocked, registerFailedLogin } from '@/server/login-attempts'
import {
  SESSION_COOKIE,
  SESSION_DURATION_MS,
  constantTimeEqual,
  createSessionToken
} from '@/server/session-token'

const signInSchema = z.object({ password: z.string().min(1).max(200) })

export async function POST(request: Request) {
  const key = clientKey(request.headers)

  if (isLoginBlocked(key)) {
    return errorResponse(429, 'Too Many Requests', 'Muitas tentativas. Aguarde 15 minutos e tente de novo.')
  }

  const parsed = signInSchema.safeParse(await request.json().catch(() => null))

  if (!parsed.success) return errorResponse(400, 'Bad Request', 'Informe a senha.')

  const env = serverEnv()

  if (!constantTimeEqual(parsed.data.password, env.APP_PASSWORD)) {
    registerFailedLogin(key)

    return errorResponse(401, 'Unauthorized', 'Senha incorreta.')
  }

  clearLoginAttempts(key)

  const response = NextResponse.json({ message: 'Sessão iniciada' })

  response.cookies.set(SESSION_COOKIE, await createSessionToken(env.SESSION_SECRET), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_DURATION_MS / 1000
  })

  return response
}

export async function DELETE() {
  const response = NextResponse.json({ message: 'Sessão encerrada' })

  response.cookies.delete(SESSION_COOKIE)

  return response
}
