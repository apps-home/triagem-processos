import type { TriageReport } from '@triagem/core/use-cases/TriageLawsuits.useCase'

/** Contrato entre a rota /api/triage-jobs e a tela (o servidor não guarda nada além disso, e só em memória) */
export enum TriageJobStatus {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  DONE = 'DONE',
  FAILED = 'FAILED'
}

export enum TriageJobStage {
  /** Tribunal Regional (1º e 2º grau) */
  REGIONAL = 'REGIONAL',
  /** TST, só para quem tem registro de 2º grau */
  SUPERIOR = 'SUPERIOR'
}

export interface TriageJobProgress {
  stage: TriageJobStage | null
  done: number
  total: number
}

export interface TriageJobView {
  id: string
  status: TriageJobStatus
  createdAt: string
  finishedAt: string | null
  lawsuitCount: number
  sinceDate: string
  progress: TriageJobProgress
  /** Último aviso do DataJud (429, 504...) enquanto o servidor espera para tentar de novo */
  notice: string | null
  error: string | null
  report: TriageReport | null
}

export interface CreateTriageJobDTO {
  numbers: string[]
  /** AAAA-MM-DD: data-base da aba */
  sinceDate: string
}
