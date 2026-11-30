import { describe, expect, it } from 'vitest'

import {
  constantTimeEqual,
  createSessionToken,
  isValidSessionToken,
  SESSION_DURATION_MS
} from '@/server/session-token'

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres'

describe('session token', () => {
  it('aceita o token assinado com o mesmo segredo dentro do prazo', async () => {
    const now = Date.UTC(2026, 10, 27, 10)
    const token = await createSessionToken(SECRET, now)

    expect(await isValidSessionToken(token, SECRET, now + 1000)).toBe(true)
  })

  it('recusa token vencido, adulterado ou de outro segredo', async () => {
    const now = Date.UTC(2026, 10, 27, 10)
    const token = await createSessionToken(SECRET, now)
    const [version, expiresAt, signature] = token.split('.')

    expect(await isValidSessionToken(token, SECRET, now + SESSION_DURATION_MS + 1)).toBe(false)
    expect(await isValidSessionToken(`${version}.${Number(expiresAt) + 1}.${signature}`, SECRET, now)).toBe(false)
    expect(await isValidSessionToken(token, `${SECRET}-outro`, now)).toBe(false)
    expect(await isValidSessionToken(undefined, SECRET, now)).toBe(false)
    expect(await isValidSessionToken('lixo', SECRET, now)).toBe(false)
  })

  it('compara senhas sem depender do tamanho', () => {
    expect(constantTimeEqual('abc', 'abc')).toBe(true)
    expect(constantTimeEqual('abc', 'abd')).toBe(false)
    expect(constantTimeEqual('abc', 'abcd')).toBe(false)
  })
})
