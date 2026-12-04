import { Either, left, right } from '../core/either'
import {
  LawsuitSourceUnavailableError,
  UnsupportedCourtError
} from '../domain/errors/LawsuitErrors.error'
import { LawsuitNumber } from '../domain/lawsuit-number'
import {
  LawsuitSourceError,
  LawsuitSourceGateway
} from '../domain/lawsuit-source.gateway'
import { RawLawsuitRecord } from '../domain/movement'
import { LawsuitRecordCache } from './lawsuit-record.cache'

const SUPERIOR_COURT_INDEX = 'api_publica_tst'

export interface DataJudGatewayOptions {
  /** Chave pública do CNJ (wiki do DataJud). Vem de variável de ambiente: o CNJ pode trocá-la. */
  apiKey: string
  baseUrl?: string
  /** Números por requisição. Cada consulta chegou a levar 10-20 s, então lotes pequenos. */
  batchSize?: number
  /**
   * Números por requisição no TST. O índice do TST devolve timed_out com lotes de 3
   * (04/12/2026), então o padrão é 1 processo por requisição.
   */
  superiorCourtBatchSize?: number
  concurrency?: number
  timeoutMs?: number
  maxAttempts?: number
  /** Base do backoff exponencial (com jitter). O Retry-After do servidor, quando vier, tem prioridade. */
  retryDelayMs?: number
  maxRetryDelayMs?: number
  /** Espera entre um lote e o próximo do mesmo worker. O CNJ devolve 429 sob carga contínua. */
  pauseBetweenBatchesMs?: number
  /** Chamado antes de cada espera, para a interface mostrar progresso em vez de ficar muda */
  onRetry?: (info: { index: string; attempt: number; reason: string; waitMs: number }) => void
  /**
   * Consulta também o TST para os processos que têm registro de 2º grau (recurso de revista).
   * Os registros do TST voltam com grau = 'TST'. Padrão: true.
   */
  includeSuperiorCourt?: boolean
  /** Opcional: permite retomar uma consulta interrompida sem repetir os lotes que já voltaram */
  cache?: LawsuitRecordCache
  /**
   * Avisado a cada lote concluído (após o cache). O TST só entra depois do TRT,
   * porque depende de quem tem registro de 2º grau: o total do TST aparece só nessa etapa.
   */
  onProgress?: (info: { index: string; done: number; total: number }) => void
  /** Avisado quando números vêm do cache, para a interface dizer de onde veio cada dado */
  onCacheHit?: (info: { index: string; count: number }) => void
  fetchFn?: typeof fetch
}

interface Batch {
  index: string
  numbers: LawsuitNumber[]
}

interface DataJudSearchResponse {
  timed_out?: boolean
  _shards?: { failed?: number }
  hits: { hits: { _source: RawLawsuitRecord }[] }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Só o formato em segundos; data HTTP é ignorada e cai no backoff */
function parseRetryAfter(value: string | null): number | null {
  if (!value) return null

  const seconds = Number(value)

  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null
}

export class DataJudGateway implements LawsuitSourceGateway {
  private readonly apiKey: string
  private readonly baseUrl: string
  private readonly batchSize: number
  private readonly superiorCourtBatchSize: number
  private readonly concurrency: number
  private readonly timeoutMs: number
  private readonly maxAttempts: number
  private readonly retryDelayMs: number
  private readonly maxRetryDelayMs: number
  private readonly pauseBetweenBatchesMs: number
  private readonly onRetry?: DataJudGatewayOptions['onRetry']
  private readonly includeSuperiorCourt: boolean
  private readonly fetchFn: typeof fetch
  private readonly cache?: LawsuitRecordCache
  private readonly onCacheHit?: DataJudGatewayOptions['onCacheHit']
  private readonly onProgress?: DataJudGatewayOptions['onProgress']

  constructor(options: DataJudGatewayOptions) {
    this.apiKey = options.apiKey
    this.baseUrl = options.baseUrl ?? 'https://api-publica.datajud.cnj.jus.br'
    this.batchSize = options.batchSize ?? 10
    this.superiorCourtBatchSize = options.superiorCourtBatchSize ?? 1
    this.concurrency = options.concurrency ?? 2
    this.timeoutMs = options.timeoutMs ?? 90_000
    this.maxAttempts = options.maxAttempts ?? 5
    this.retryDelayMs = options.retryDelayMs ?? 5_000
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 60_000
    this.pauseBetweenBatchesMs = options.pauseBetweenBatchesMs ?? 0
    this.onRetry = options.onRetry
    this.includeSuperiorCourt = options.includeSuperiorCourt ?? true
    this.fetchFn = options.fetchFn ?? fetch
    this.cache = options.cache
    this.onCacheHit = options.onCacheHit
    this.onProgress = options.onProgress
  }

  async fetchByNumbers(
    numbers: LawsuitNumber[]
  ): Promise<Either<LawsuitSourceError, Map<string, RawLawsuitRecord[]>>> {
    const batchesResult = this.buildBatches(numbers)

    if (batchesResult.isLeft()) return left(batchesResult.value)

    const recordsByNumber = new Map<string, RawLawsuitRecord[]>()
    const firstPassFailure = await this.runBatches(batchesResult.value, recordsByNumber)

    if (firstPassFailure) return left(firstPassFailure)

    if (this.includeSuperiorCourt) {
      // Quem tem 2º grau pode ter subido ao TST (recurso de revista): o registro do TRT para de andar
      const appealed = numbers.filter((number) =>
        recordsByNumber.get(number.digits)?.some((record) => record.grau === 'G2')
      )

      if (appealed.length > 0) {
        const superiorFailure = await this.runBatches(
          this.chunk(SUPERIOR_COURT_INDEX, appealed),
          recordsByNumber,
          (record) => ({ ...record, grau: 'TST' })
        )

        if (superiorFailure) return left(superiorFailure)
      }
    }

    return right(recordsByNumber)
  }

  private buildBatches(
    numbers: LawsuitNumber[]
  ): Either<UnsupportedCourtError, Batch[]> {
    const byIndex = new Map<string, LawsuitNumber[]>()

    for (const number of numbers) {
      const index = number.dataJudIndex

      if (!index) return left(new UnsupportedCourtError(number.formatted))

      const list = byIndex.get(index) ?? []

      list.push(number)
      byIndex.set(index, list)
    }

    const batches: Batch[] = []

    for (const [index, list] of byIndex) {
      batches.push(...this.chunk(index, list))
    }

    return right(batches)
  }

  private chunk(index: string, numbers: LawsuitNumber[]): Batch[] {
    const batches: Batch[] = []

    const size = index === SUPERIOR_COURT_INDEX ? this.superiorCourtBatchSize : this.batchSize

    for (let start = 0; start < numbers.length; start += size) {
      batches.push({ index, numbers: numbers.slice(start, start + size) })
    }

    return batches
  }

  /** Devolve o primeiro erro encontrado (e para de consultar), ou null se tudo deu certo */
  private async runBatches(
    batches: Batch[],
    target: Map<string, RawLawsuitRecord[]>,
    transform: (record: RawLawsuitRecord) => RawLawsuitRecord = (record) => record
  ): Promise<LawsuitSourceError | null> {
    const store = (records: RawLawsuitRecord[]) => {
      for (const record of records.map(transform)) {
        const list = target.get(record.numeroProcesso) ?? []

        list.push(record)
        target.set(record.numeroProcesso, list)
      }
    }

    const pending = this.takeFromCache(batches, store)
    const queue = [...pending]
    const doneByIndex = new Map<string, number>()
    const totalByIndex = new Map<string, number>()

    for (const batch of pending) {
      totalByIndex.set(batch.index, (totalByIndex.get(batch.index) ?? 0) + 1)
    }

    for (const [index, total] of totalByIndex) this.onProgress?.({ index, done: 0, total })

    const state: { failure: LawsuitSourceError | null } = { failure: null }

    const workers = Array.from(
      { length: Math.min(this.concurrency, queue.length) },
      async () => {
        let isFirst = true

        while (queue.length > 0 && !state.failure) {
          const batch = queue.shift()

          if (!batch) return

          if (!isFirst && this.pauseBetweenBatchesMs > 0) await sleep(this.pauseBetweenBatchesMs)

          isFirst = false

          const outcome = await this.fetchBatch(batch)

          if (outcome.isLeft()) {
            state.failure = outcome.value

            return
          }

          this.saveToCache(batch, outcome.value)
          store(outcome.value)

          const done = (doneByIndex.get(batch.index) ?? 0) + 1

          doneByIndex.set(batch.index, done)
          this.onProgress?.({ index: batch.index, done, total: totalByIndex.get(batch.index) ?? done })
        }
      }
    )

    await Promise.all(workers)

    return state.failure
  }

  /** Devolve só os lotes que ainda precisam ir à API (refeitos com os números fora do cache) */
  private takeFromCache(
    batches: Batch[],
    store: (records: RawLawsuitRecord[]) => void
  ): Batch[] {
    if (!this.cache) return batches

    const missingByIndex = new Map<string, LawsuitNumber[]>()
    const hitsByIndex = new Map<string, number>()

    for (const batch of batches) {
      for (const number of batch.numbers) {
        const cached = this.cache.get(batch.index, number.digits)

        if (cached) {
          store(cached)
          hitsByIndex.set(batch.index, (hitsByIndex.get(batch.index) ?? 0) + 1)

          continue
        }

        const list = missingByIndex.get(batch.index) ?? []

        list.push(number)
        missingByIndex.set(batch.index, list)
      }
    }

    for (const [index, count] of hitsByIndex) this.onCacheHit?.({ index, count })

    return [...missingByIndex].flatMap(([index, numbers]) => this.chunk(index, numbers))
  }

  /** Lote completo: grava cada número, inclusive os não encontrados (lista vazia) */
  private saveToCache(batch: Batch, records: RawLawsuitRecord[]) {
    if (!this.cache) return

    for (const number of batch.numbers) {
      this.cache.set(
        batch.index,
        number.digits,
        records.filter((record) => record.numeroProcesso === number.digits)
      )
    }
  }

  private async fetchBatch(
    batch: Batch
  ): Promise<Either<LawsuitSourceUnavailableError, RawLawsuitRecord[]>> {
    let lastReason = 'erro desconhecido'

    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      let retryAfterMs: number | null = null

      try {
        const response = await this.fetchFn(`${this.baseUrl}/${batch.index}/_search`, {
          method: 'POST',
          headers: {
            Authorization: `APIKey ${this.apiKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            // Até um registro por grau (G1, G2...) para cada número
            size: batch.numbers.length * 4,
            query: { terms: { numeroProcesso: batch.numbers.map((item) => item.digits) } }
          }),
          signal: AbortSignal.timeout(this.timeoutMs)
        })

        if (response.status === 401 || response.status === 403) {
          return left(
            new LawsuitSourceUnavailableError('chave do DataJud inválida ou expirada')
          )
        }

        if (!response.ok) {
          lastReason = `HTTP ${response.status}`
          retryAfterMs = parseRetryAfter(response.headers.get('retry-after'))
        } else {
          const body = (await response.json()) as DataJudSearchResponse

          // Resultado parcial seria um "sem novidade" falso: trata como falha e tenta de novo
          if (body.timed_out || (body._shards?.failed ?? 0) > 0) {
            lastReason = 'resultado parcial (timed_out ou shards com falha)'
          } else {
            return right(body.hits.hits.map((hit) => hit._source))
          }
        }
      } catch (error) {
        lastReason = error instanceof Error ? error.message : String(error)
      }

      if (attempt < this.maxAttempts) {
        const backoff = this.retryDelayMs * 2 ** (attempt - 1) * (1 + Math.random() * 0.25)
        const waitMs = Math.min(retryAfterMs ?? backoff, this.maxRetryDelayMs)

        this.onRetry?.({ index: batch.index, attempt, reason: lastReason, waitMs })

        await sleep(waitMs)
      }
    }

    return left(
      new LawsuitSourceUnavailableError(
        `${batch.index}: ${lastReason} após ${this.maxAttempts} tentativas`
      )
    )
  }
}
