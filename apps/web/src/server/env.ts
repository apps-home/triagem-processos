import 'server-only'

import { z } from 'zod'

const schema = z.object({
  DATAJUD_API_KEY: z.string().min(1, 'DATAJUD_API_KEY não definida'),
  APP_PASSWORD: z.string().min(8, 'APP_PASSWORD precisa ter pelo menos 8 caracteres'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET precisa ter pelo menos 32 caracteres'),
  /** Só para testes locais (servidor falso); em produção fica vazio e usa a API pública do CNJ */
  DATAJUD_BASE_URL: z.url().optional(),
  DATAJUD_BATCH_SIZE: z.coerce.number().int().positive().default(3),
  DATAJUD_TST_BATCH_SIZE: z.coerce.number().int().positive().default(1),
  DATAJUD_CONCURRENCY: z.coerce.number().int().positive().default(1),
  DATAJUD_MAX_ATTEMPTS: z.coerce.number().int().positive().default(8),
  DATAJUD_PAUSE_MS: z.coerce.number().int().nonnegative().default(4000)
})

export type ServerEnv = z.infer<typeof schema>

let cached: ServerEnv | null = null

/** Validado na primeira chamada (em tempo de execução, não no build) */
export function serverEnv(): ServerEnv {
  if (cached) return cached

  const parsed = schema.safeParse(process.env)

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => issue.message).join('; ')

    throw new Error(`Configuração inválida: ${issues}`)
  }

  cached = parsed.data

  return cached
}
