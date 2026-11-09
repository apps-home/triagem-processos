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

const SUPERIOR_COURT_INDEX = 'api_publica_tst'

export interface DataJudGatewayOptions {
  /** Chave pública do CNJ (wiki do DataJud). Vem de variável de ambiente: o CNJ pode trocá-la. */
  apiKey: string
  baseUrl?: string
  /** Números por requisição. Cada consulta chegou a levar 10-20 s, então lotes pequenos. */
  batchSize?: number
  concurrency?: number
  timeoutMs?: number
  maxAttempts?: number
  /** Base do backoff exponencial (com jitter). O Retry-After do servidor, quando vier, tem prioridade. */
  retryDelayMs?: number
  maxRetryDelayMs?: number
  /** Chamado antes de cada espera, para a interface mostrar progresso em vez de ficar muda */
  onRetry?: (info: { index: string; attempt: number; reason: string; waitMs: number }) => void
  /**
   * Consulta também o TST para os processos que têm registro de 2º grau (recurso de revista).
   * Os registros do TST voltam com grau = 'TST'. Padrão: true.
   */
  includeSuperiorCourt?: boolean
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
  private readonly concurrency: number
  private readonly timeoutMs: number
  private readonly maxAttempts: number
  private readonly retryDelayMs: number
  private readonly maxRetryDelayMs: number
  private readonly onRetry?: DataJudGatewayOptions['onRetry']
  private readonly includeSuperiorCourt: boolean
  private readonly fetchFn: typeof fetch

  constructor(options: DataJudGatewayOptions) {
    this.apiKey = options.apiKey
    this.baseUrl = options.baseUrl ?? 'https://api-publica.datajud.cnj.jus.br'
    this.batchSize = options.batchSize ?? 10
    this.concurrency = options.concurrency ?? 2
    this.timeoutMs = options.timeoutMs ?? 90_000
    this.maxAttempts = options.maxAttempts ?? 5
    this.retryDelayMs = options.retryDelayMs ?? 5_000
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 60_000
    this.onRetry = options.onRetry
    this.includeSuperiorCourt = options.includeSuperiorCourt ?? true
    this.fetchFn = options.fetchFn ?? fetch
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

    for (let start = 0; start < numbers.length; start += this.batchSize) {
      batches.push({ index, numbers: numbers.slice(start, start + this.batchSize) })
    }

    return batches
  }

  /** Devolve o primeiro erro encontrado (e para de consultar), ou null se tudo deu certo */
  private async runBatches(
    batches: Batch[],
    target: Map<string, RawLawsuitRecord[]>,
    transform: (record: RawLawsuitRecord) => RawLawsuitRecord = (record) => record
  ): Promise<LawsuitSourceError | null> {
    const queue = [...batches]
    const state: { failure: LawsuitSourceError | null } = { failure: null }

    const workers = Array.from(
      { length: Math.min(this.concurrency, queue.length) },
      async () => {
        while (queue.length > 0 && !state.failure) {
          const batch = queue.shift()

          if (!batch) return

          const outcome = await this.fetchBatch(batch)

          if (outcome.isLeft()) {
            state.failure = outcome.value

            return
          }

          for (const record of outcome.value.map(transform)) {
            const list = target.get(record.numeroProcesso) ?? []

            list.push(record)
            target.set(record.numeroProcesso, list)
          }
        }
      }
    )

    await Promise.all(workers)

    return state.failure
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
