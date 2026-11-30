import { describe, expect, it } from 'vitest'

import { createTriageJobSchema } from '@/server/triage-jobs/create-triage-job.schema'
import { TriageJobBusyError, TriageJobStore } from '@/server/triage-jobs/triage-job.store'
import { TriageJobStatus } from '@/shared/types/triage-job.types'

const report = { items: [], invalidNumbers: [] }

describe('TriageJobStore', () => {
  it('aceita uma consulta por vez', () => {
    const store = new TriageJobStore()
    const job = store.create({ lawsuitCount: 2, sinceDate: '2026-10-20' })

    expect(() => store.create({ lawsuitCount: 1, sinceDate: '2026-10-20' })).toThrow(
      TriageJobBusyError
    )

    store.markRunning(job.id)
    store.finish(job.id, report)

    expect(store.get(job.id)?.status).toBe(TriageJobStatus.DONE)
    expect(store.activeJob()).toBeNull()
    expect(() => store.create({ lawsuitCount: 1, sinceDate: '2026-10-20' })).not.toThrow()
  })

  it('falha nunca traz resultado parcial', () => {
    const store = new TriageJobStore()
    const job = store.create({ lawsuitCount: 2, sinceDate: '2026-10-20' })

    store.fail(job.id, 'HTTP 429 após 8 tentativas')

    expect(store.get(job.id)).toMatchObject({
      status: TriageJobStatus.FAILED,
      report: null,
      error: 'HTTP 429 após 8 tentativas'
    })
  })

  it('esquece o resultado 1 hora depois de pronto', () => {
    let now = new Date('2026-11-27T10:00:00Z')
    const store = new TriageJobStore(() => now)
    const job = store.create({ lawsuitCount: 1, sinceDate: '2026-10-20' })

    store.finish(job.id, report)

    now = new Date('2026-11-27T11:01:00Z')

    expect(store.get(job.id)).toBeNull()
  })
})

describe('createTriageJobSchema', () => {
  it('aceita números no formato CNJ e remove repetidos', () => {
    const parsed = createTriageJobSchema.parse({
      numbers: ['0000001-91.2026.5.15.0046', '0000001-91.2026.5.15.0046'],
      sinceDate: '2026-10-20'
    })

    expect(parsed.numbers).toEqual(['0000001-91.2026.5.15.0046'])
  })

  it('recusa qualquer coisa além de número e data (ex.: nome do autor)', () => {
    expect(
      createTriageJobSchema.safeParse({ numbers: ['FULANO DE TAL'], sinceDate: '2026-10-20' }).success
    ).toBe(false)
    expect(
      createTriageJobSchema.safeParse({ numbers: ['0000001-91.2026.5.15.0046'], sinceDate: '20/10/2026' }).success
    ).toBe(false)
    expect(createTriageJobSchema.safeParse({ numbers: [], sinceDate: '2026-10-20' }).success).toBe(false)
  })
})
