import 'server-only'

import {
  type TriageJobProgress,
  TriageJobStatus,
  type TriageJobView
} from '@/shared/types/triage-job.types'

/** Resultado fica disponível por 1 hora depois de pronto; depois some da memória */
const RETENTION_MS = 60 * 60 * 1000

export class TriageJobBusyError extends Error {
  constructor() {
    super('Já existe uma consulta em andamento. Aguarde ela terminar para iniciar outra.')
    this.name = 'TriageJobBusyError'
  }
}

/**
 * Fila de uma consulta por vez (o DataJud bloqueia com 429 quem consulta em paralelo).
 * Só em memória: nada vai para disco nem para log, e reiniciar o servidor apaga tudo.
 */
export class TriageJobStore {
  private readonly jobs = new Map<string, TriageJobView>()

  constructor(private readonly now: () => Date = () => new Date()) {}

  create(input: { lawsuitCount: number; sinceDate: string }): TriageJobView {
    this.prune()

    if (this.activeJob()) throw new TriageJobBusyError()

    const job: TriageJobView = {
      id: crypto.randomUUID(),
      status: TriageJobStatus.QUEUED,
      createdAt: this.now().toISOString(),
      finishedAt: null,
      lawsuitCount: input.lawsuitCount,
      sinceDate: input.sinceDate,
      progress: { stage: null, done: 0, total: 0 },
      notice: null,
      error: null,
      report: null
    }

    this.jobs.set(job.id, job)

    return job
  }

  get(id: string): TriageJobView | null {
    this.prune()

    return this.jobs.get(id) ?? null
  }

  activeJob(): TriageJobView | null {
    for (const job of this.jobs.values()) {
      if (job.status === TriageJobStatus.QUEUED || job.status === TriageJobStatus.RUNNING) {
        return job
      }
    }

    return null
  }

  markRunning(id: string) {
    this.update(id, { status: TriageJobStatus.RUNNING })
  }

  setProgress(id: string, progress: TriageJobProgress) {
    this.update(id, { progress, notice: null })
  }

  setNotice(id: string, notice: string) {
    this.update(id, { notice })
  }

  finish(id: string, report: NonNullable<TriageJobView['report']>) {
    this.update(id, {
      status: TriageJobStatus.DONE,
      report,
      notice: null,
      finishedAt: this.now().toISOString()
    })
  }

  fail(id: string, error: string) {
    this.update(id, {
      status: TriageJobStatus.FAILED,
      error,
      notice: null,
      finishedAt: this.now().toISOString()
    })
  }

  private update(id: string, changes: Partial<TriageJobView>) {
    const job = this.jobs.get(id)

    if (job) this.jobs.set(id, { ...job, ...changes })
  }

  private prune() {
    const limit = this.now().getTime() - RETENTION_MS

    for (const [id, job] of this.jobs) {
      if (job.finishedAt && new Date(job.finishedAt).getTime() < limit) this.jobs.delete(id)
    }
  }
}
