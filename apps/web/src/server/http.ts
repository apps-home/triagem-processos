import 'server-only'

import { NextResponse } from 'next/server'

/** Mesmo formato de erro que a tela espera (ApiErrorResponse) */
export function errorResponse(statusCode: number, error: string, message: string) {
  return NextResponse.json({ statusCode, error, message }, { status: statusCode })
}

export const unauthorized = () => errorResponse(401, 'Unauthorized', 'Sessão expirada. Entre novamente.')

/** Atrás de proxy reverso (Nginx/Caddy) o IP real vem no X-Forwarded-For */
export function clientKey(headers: Headers): string {
  return headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'local'
}
