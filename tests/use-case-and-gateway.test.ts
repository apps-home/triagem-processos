import { describe, expect, it, vi } from 'vitest'
import { Either, left, right } from '../src/core/either'
import { LawsuitSourceUnavailableError } from '../src/domain/errors/LawsuitErrors.error'
import { LawsuitNumber } from '../src/domain/lawsuit-number'
import {
  LawsuitSourceError,
  LawsuitSourceGateway
} from '../src/domain/lawsuit-source.gateway'
import { RawLawsuitRecord } from '../src/domain/movement'
import { TriageStatus } from '../src/domain/triage'
import { DataJudGateway } from '../src/infra/datajud.gateway'
import { TriageLawsuitsUseCase } from '../src/use-cases/TriageLawsuits.useCase'
import { appealNumber, appealRecord, settlementNumber, settlementRecord } from './fixtures'

class FakeGateway implements LawsuitSourceGateway {
  constructor(private result: Either<LawsuitSourceError, Map<string, RawLawsuitRecord[]>>) {}

  async fetchByNumbers() {
    return this.result
  }
}

describe('TriageLawsuitsUseCase', () => {
  it('separa números inválidos e triagem os válidos', async () => {
    const records = new Map([[settlementRecord.numeroProcesso, [settlementRecord]]])
    const useCase = new TriageLawsuitsUseCase(new FakeGateway(right(records)))

    const result = await useCase.execute({
      lawsuits: [
        { number: settlementNumber, sinceDate: '2026-09-20' },
        { number: '0010818-58.2022.5.15.0046', sinceDate: '2026-09-20' }
      ]
    })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return

    expect(result.value.invalidNumbers).toEqual(['0010818-58.2022.5.15.0046'])
    expect(result.value.items).toHaveLength(1)
    expect(result.value.items[0]?.status).toBe(TriageStatus.ACTION)
  })

  it('número válido que a fonte não encontra vira NOT_FOUND', async () => {
    const useCase = new TriageLawsuitsUseCase(new FakeGateway(right(new Map())))

    const result = await useCase.execute({
      lawsuits: [{ number: settlementNumber, sinceDate: '2026-09-20' }]
    })

    expect(result.isRight() && result.value.items[0]?.status).toBe(TriageStatus.NOT_FOUND)
  })

  it('falha da fonte vira left, sem relatório parcial', async () => {
    const failure = new LawsuitSourceUnavailableError('teste')
    const useCase = new TriageLawsuitsUseCase(new FakeGateway(left(failure)))

    const result = await useCase.execute({
      lawsuits: [{ number: settlementNumber, sinceDate: '2026-09-20' }]
    })

    expect(result.isLeft()).toBe(true)
  })

  it('rejeita data de corte inválida', async () => {
    const useCase = new TriageLawsuitsUseCase(new FakeGateway(right(new Map())))

    const result = await useCase.execute({
      lawsuits: [{ number: settlementNumber, sinceDate: '20/10/2026' }]
    })

    expect(result.isLeft()).toBe(true)
  })
})

describe('DataJudGateway', () => {
  const number = LawsuitNumber.parse(settlementNumber)!

  const okResponse = (hits: RawLawsuitRecord[], extra = {}) =>
    new Response(
      JSON.stringify({ timed_out: false, _shards: { failed: 0 }, hits: { hits: hits.map((_source) => ({ _source })) }, ...extra }),
      { status: 200 }
    )

  it('consulta o índice do TRT-15 com terms e agrupa por número', async () => {
    const fetchFn = vi.fn().mockResolvedValue(okResponse([settlementRecord]))
    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn })

    const result = await gateway.fetchByNumbers([number])

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return

    expect(result.value.get(number.digits)).toHaveLength(1)

    const [url, init] = fetchFn.mock.calls[0]!

    expect(url).toContain('/api_publica_trt15/_search')
    expect(JSON.parse(init.body).query.terms.numeroProcesso).toEqual([number.digits])
  })

  it('tenta de novo em erro 500 e devolve o resultado', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('erro', { status: 500 }))
      .mockResolvedValueOnce(okResponse([settlementRecord]))
    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn, retryDelayMs: 1 })

    const result = await gateway.fetchByNumbers([number])

    expect(result.isRight()).toBe(true)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('trata timed_out como falha, nunca como resultado parcial', async () => {
    const fetchFn = vi.fn().mockResolvedValue(okResponse([], { timed_out: true }))
    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn, retryDelayMs: 1, maxAttempts: 2 })

    const result = await gateway.fetchByNumbers([number])

    expect(result.isLeft()).toBe(true)
    expect(fetchFn).toHaveBeenCalledTimes(2)
  })

  it('em 429 respeita o Retry-After, avisa via onRetry e tenta de novo', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('x', { status: 429, headers: { 'Retry-After': '0' } }))
      .mockResolvedValueOnce(okResponse([settlementRecord]))
    const onRetry = vi.fn()
    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn, onRetry })

    const result = await gateway.fetchByNumbers([number])

    expect(result.isRight()).toBe(true)
    expect(onRetry).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 1, reason: 'HTTP 429', waitMs: 0 })
    )
  })

  it('consulta também o TST quando há registro de 2º grau e marca o grau como TST', async () => {
    const tstRecord = { ...appealRecord, grau: 'G3', movimentos: [] }
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(okResponse([appealRecord]))
      .mockResolvedValueOnce(okResponse([tstRecord]))
    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn })

    const result = await gateway.fetchByNumbers([LawsuitNumber.parse(appealNumber)!])

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return

    expect(fetchFn).toHaveBeenCalledTimes(2)
    expect(fetchFn.mock.calls[1]![0]).toContain('/api_publica_tst/_search')
    expect(result.value.get('00108185920225150046')?.map((record) => record.grau)).toEqual([
      'G2',
      'TST'
    ])
  })

  it('não consulta o TST quando só há 1º grau', async () => {
    const fetchFn = vi.fn().mockResolvedValue(okResponse([settlementRecord]))
    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn })

    await gateway.fetchByNumbers([number])

    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('não repete quando a chave é recusada (401)', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('x', { status: 401 }))
    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn, retryDelayMs: 1 })

    const result = await gateway.fetchByNumbers([number])

    expect(result.isLeft()).toBe(true)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
})
