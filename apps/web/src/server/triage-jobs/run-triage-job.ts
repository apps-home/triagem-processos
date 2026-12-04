import 'server-only'

import { DataJudGateway } from '@triagem/core/infra/datajud.gateway'
import { MemoryLawsuitRecordCache } from '@triagem/core/infra/lawsuit-record.cache'
import { TriageLawsuitsUseCase } from '@triagem/core/use-cases/TriageLawsuits.useCase'

import { serverEnv } from '@/server/env'
import { TriageJobStage } from '@/shared/types/triage-job.types'

import type { TriageJobStore } from './triage-job.store'

const SUPERIOR_COURT_INDEX = 'api_publica_tst'

/**
 * Respostas completas ficam 6 h em memória: se a consulta cair num 429, a cliente
 * tenta de novo e só os lotes que faltaram vão ao DataJud.
 */
const CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000

const recordCache: MemoryLawsuitRecordCache = ((globalThis as any).__triagemRecordCache ??=
  new MemoryLawsuitRecordCache({ maxAgeMs: CACHE_MAX_AGE_MS }))

const stageOf = (index: string) =>
  index === SUPERIOR_COURT_INDEX ? TriageJobStage.SUPERIOR : TriageJobStage.REGIONAL

/** Roda em segundo plano, fora da requisição que criou o job. Não registra os números em log. */
export async function runTriageJob(
  store: TriageJobStore,
  jobId: string,
  input: { numbers: string[]; sinceDate: string }
) {
  store.markRunning(jobId)

  try {
    const env = serverEnv()

    const gateway = new DataJudGateway({
      apiKey: env.DATAJUD_API_KEY,
      baseUrl: env.DATAJUD_BASE_URL,
      batchSize: env.DATAJUD_BATCH_SIZE,
      superiorCourtBatchSize: env.DATAJUD_TST_BATCH_SIZE,
      concurrency: env.DATAJUD_CONCURRENCY,
      maxAttempts: env.DATAJUD_MAX_ATTEMPTS,
      pauseBetweenBatchesMs: env.DATAJUD_PAUSE_MS,
      cache: recordCache,
      onProgress: ({ index, done, total }) =>
        store.setProgress(jobId, { stage: stageOf(index), done, total }),
      onRetry: ({ attempt, reason, waitMs }) =>
        store.setNotice(
          jobId,
          `O DataJud respondeu "${reason}" (tentativa ${attempt}). Nova tentativa em ${Math.round(waitMs / 1000)} s.`
        )
    })

    const useCase = new TriageLawsuitsUseCase(gateway)

    const result = await useCase.execute({
      lawsuits: input.numbers.map((number) => ({ number, sinceDate: input.sinceDate }))
    })

    if (result.isLeft()) {
      store.fail(jobId, result.value.message)

      return
    }

    store.finish(jobId, result.value)
  } catch (error) {
    store.fail(jobId, error instanceof Error ? error.message : 'Erro inesperado na consulta')
  }
}
