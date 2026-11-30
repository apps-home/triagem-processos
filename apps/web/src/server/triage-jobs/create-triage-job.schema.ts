import { z } from 'zod'

/** Mesmo formato aceito pelo núcleo (com ou sem pontuação); o dígito verificador é conferido lá */
const LAWSUIT_NUMBER = /^\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}$/

export const MAX_LAWSUITS_PER_JOB = 300

export const createTriageJobSchema = z.object({
  numbers: z
    .array(z.string().trim().regex(LAWSUIT_NUMBER, 'Número de processo em formato inválido'))
    .min(1, 'Informe pelo menos um processo')
    .max(MAX_LAWSUITS_PER_JOB, `No máximo ${MAX_LAWSUITS_PER_JOB} processos por consulta`)
    .transform((numbers) => [...new Set(numbers)]),
  sinceDate: z.iso.date('Data-base inválida (use AAAA-MM-DD)')
})
