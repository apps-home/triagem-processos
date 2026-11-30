/**
 * Cookie de sessão assinado (HMAC-SHA256): "v1.<expiraEmMs>.<assinatura>".
 * Sem banco e sem dado pessoal: o cookie só prova que a senha foi digitada.
 * Usa Web Crypto para rodar igual no proxy e nas rotas.
 */
export const SESSION_COOKIE = 'triagem_session'

export const SESSION_DURATION_MS = 12 * 60 * 60 * 1000

const VERSION = 'v1'

const encoder = new TextEncoder()

function toBase64Url(bytes: ArrayBuffer): string {
  let binary = ''

  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)

  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

async function sign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )

  return toBase64Url(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)))
}

/** Comparação em tempo constante (não vaza, pelo tempo, quantos caracteres batem) */
export function constantTimeEqual(a: string, b: string): boolean {
  const left = encoder.encode(a)
  const right = encoder.encode(b)
  let difference = left.length ^ right.length

  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0)
  }

  return difference === 0
}

export async function createSessionToken(secret: string, now = Date.now()): Promise<string> {
  const payload = `${VERSION}.${now + SESSION_DURATION_MS}`

  return `${payload}.${await sign(payload, secret)}`
}

export async function isValidSessionToken(
  token: string | undefined,
  secret: string,
  now = Date.now()
): Promise<boolean> {
  if (!token) return false

  const [version, expiresAt, signature] = token.split('.')

  if (version !== VERSION || !expiresAt || !signature) return false

  const expected = await sign(`${version}.${expiresAt}`, secret)

  if (!constantTimeEqual(signature, expected)) return false

  return Number(expiresAt) > now
}
