import 'server-only'

import { cookies } from 'next/headers'

import { serverEnv } from './env'
import { SESSION_COOKIE, isValidSessionToken } from './session-token'

/** Defesa em profundidade: o proxy já barra, mas as rotas de API conferem de novo */
export async function hasValidSession(): Promise<boolean> {
  const store = await cookies()

  return isValidSessionToken(store.get(SESSION_COOKIE)?.value, serverEnv().SESSION_SECRET)
}
