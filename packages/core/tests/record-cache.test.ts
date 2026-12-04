import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LawsuitNumber } from '../src/domain/lawsuit-number'
import { RawLawsuitRecord } from '../src/domain/movement'
import { DataJudGateway } from '../src/infra/datajud.gateway'
import { FileLawsuitRecordCache } from '../src/infra/file-lawsuit-record.cache'
import { MemoryLawsuitRecordCache } from '../src/infra/lawsuit-record.cache'

// Números fictícios com dígito verificador válido
const first = LawsuitNumber.parse('0000001-91.2026.5.15.0046')!
const second = LawsuitNumber.parse('0000002-76.2026.5.15.0046')!

const HOUR = 60 * 60 * 1000

const record = (number: LawsuitNumber, grau = 'G1'): RawLawsuitRecord => ({
  grau,
  numeroProcesso: number.digits,
  movimentos: []
})

const okResponse = (hits: RawLawsuitRecord[]) =>
  new Response(JSON.stringify({ hits: { hits: hits.map((hit) => ({ _source: hit })) } }), {
    status: 200
  })

const tooManyRequests = () => new Response('', { status: 429 })

let directory: string

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'triagem-cache-'))
})

afterEach(() => rmSync(directory, { recursive: true, force: true }))

describe('FileLawsuitRecordCache', () => {
  it('guarda lista vazia (não encontrado) e devolve null para o que nunca foi consultado', () => {
    const cache = new FileLawsuitRecordCache({ directory, maxAgeMs: HOUR })

    cache.set('api_publica_trt15', first.digits, [])

    expect(cache.get('api_publica_trt15', first.digits)).toEqual([])
    expect(cache.get('api_publica_trt15', second.digits)).toBeNull()
    expect(cache.get('api_publica_tst', first.digits)).toBeNull()
  })

  it('ignora entrada vencida', () => {
    let now = new Date('2026-11-27T10:00:00Z')
    const cache = new FileLawsuitRecordCache({ directory, maxAgeMs: HOUR, now: () => now })

    cache.set('api_publica_trt15', first.digits, [record(first)])

    now = new Date('2026-11-27T11:30:00Z')

    expect(cache.get('api_publica_trt15', first.digits)).toBeNull()
  })
})

describe('DataJudGateway com cache', () => {
  it('retoma depois de uma falha sem repetir o lote que já voltou', async () => {
    const cache = new FileLawsuitRecordCache({ directory, maxAgeMs: HOUR })

    // 1ª execução: o primeiro lote volta, o segundo fica em 429 e a consulta falha inteira
    const failing = vi
      .fn()
      .mockResolvedValueOnce(okResponse([record(first)]))
      .mockResolvedValue(tooManyRequests())

    const firstRun = new DataJudGateway({
      apiKey: 'k',
      fetchFn: failing,
      batchSize: 1,
      concurrency: 1,
      maxAttempts: 2,
      retryDelayMs: 1,
      includeSuperiorCourt: false,
      cache
    })

    const failed = await firstRun.fetchByNumbers([first, second])

    expect(failed.isLeft()).toBe(true)

    // 2ª execução: só o número que faltou vai à API
    const succeeding = vi.fn().mockResolvedValue(okResponse([]))
    const onCacheHit = vi.fn()

    const secondRun = new DataJudGateway({
      apiKey: 'k',
      fetchFn: succeeding,
      batchSize: 1,
      includeSuperiorCourt: false,
      cache,
      onCacheHit
    })

    const result = await secondRun.fetchByNumbers([first, second])

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return

    expect(succeeding).toHaveBeenCalledTimes(1)
    expect(JSON.parse(succeeding.mock.calls[0]![1].body).query.terms.numeroProcesso).toEqual([
      second.digits
    ])

    expect(result.value.get(first.digits)).toHaveLength(1)
    expect(result.value.has(second.digits)).toBe(false)
    expect(onCacheHit).toHaveBeenCalledWith({ index: 'api_publica_trt15', count: 1 })
  })

  it('registro do TST vindo do cache continua marcado como TST', async () => {
    const cache = new FileLawsuitRecordCache({ directory, maxAgeMs: HOUR })

    cache.set('api_publica_trt15', first.digits, [record(first, 'G2')])
    cache.set('api_publica_tst', first.digits, [record(first, 'GS')])

    const fetchFn = vi.fn()
    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn, cache })

    const result = await gateway.fetchByNumbers([first])

    expect(fetchFn).not.toHaveBeenCalled()
    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return

    expect(result.value.get(first.digits)!.map((item) => item.grau)).toEqual(['G2', 'TST'])
  })
})

describe('MemoryLawsuitRecordCache', () => {
  it('devolve o que foi guardado e esquece depois do prazo', () => {
    let now = new Date('2026-11-27T10:00:00Z')
    const cache = new MemoryLawsuitRecordCache({ maxAgeMs: HOUR, now: () => now })

    cache.set('api_publica_trt15', first.digits, [])

    expect(cache.get('api_publica_trt15', first.digits)).toEqual([])

    now = new Date('2026-11-27T11:30:00Z')

    expect(cache.get('api_publica_trt15', first.digits)).toBeNull()
  })
})

describe('DataJudGateway progresso', () => {
  it('informa lotes concluídos por índice, sem contar os que vieram do cache', async () => {
    const cache = new MemoryLawsuitRecordCache({ maxAgeMs: HOUR })

    cache.set('api_publica_trt15', first.digits, [record(first)])

    const onProgress = vi.fn()
    const gateway = new DataJudGateway({
      apiKey: 'k',
      fetchFn: vi.fn().mockResolvedValue(okResponse([record(second)])),
      batchSize: 1,
      includeSuperiorCourt: false,
      cache,
      onProgress
    })

    await gateway.fetchByNumbers([first, second])

    expect(onProgress.mock.calls.map(([info]) => info)).toEqual([
      { index: 'api_publica_trt15', done: 0, total: 1 },
      { index: 'api_publica_trt15', done: 1, total: 1 }
    ])
  })
})

describe('DataJudGateway lote do TST', () => {
  it('consulta o TST um processo por vez, mesmo com lote maior no TRT', async () => {
    const fetchFn = vi.fn(async (url: string, init: { body: string }) => {
      const numbers: string[] = JSON.parse(init.body).query.terms.numeroProcesso

      // No TRT os dois têm 2º grau, então os dois sobem para a consulta no TST
      return url.includes('api_publica_tst')
        ? okResponse([])
        : okResponse(numbers.map((digits) => ({ grau: 'G2', numeroProcesso: digits, movimentos: [] })))
    })

    const gateway = new DataJudGateway({ apiKey: 'k', fetchFn: fetchFn as any, batchSize: 3 })

    await gateway.fetchByNumbers([first, second])

    const calls = fetchFn.mock.calls.map(([url, init]) => ({
      index: url.split('/').at(-2),
      count: JSON.parse(init.body).query.terms.numeroProcesso.length
    }))

    expect(calls).toEqual([
      { index: 'api_publica_trt15', count: 2 },
      { index: 'api_publica_tst', count: 1 },
      { index: 'api_publica_tst', count: 1 }
    ])
  })
})

