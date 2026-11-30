import 'server-only'

const MAX_ATTEMPTS = 5
const WINDOW_MS = 15 * 60 * 1000

interface Attempts {
  count: number
  firstAt: number
}

/** Senha única: sem limite, daria para testar senhas à vontade. Fica em memória, por IP. */
const store: Map<string, Attempts> = ((globalThis as any).__triagemLoginAttempts ??= new Map())

export function isLoginBlocked(key: string, now = Date.now()): boolean {
  const attempts = store.get(key)

  if (!attempts) return false

  if (now - attempts.firstAt > WINDOW_MS) {
    store.delete(key)

    return false
  }

  return attempts.count >= MAX_ATTEMPTS
}

export function registerFailedLogin(key: string, now = Date.now()) {
  const attempts = store.get(key)

  if (!attempts || now - attempts.firstAt > WINDOW_MS) {
    store.set(key, { count: 1, firstAt: now })

    return
  }

  attempts.count += 1
}

export function clearLoginAttempts(key: string) {
  store.delete(key)
}
