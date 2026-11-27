import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { RawLawsuitRecord } from '../domain/movement'

/**
 * Guarda a resposta bruta do DataJud por (índice, número) para retomar uma consulta interrompida
 * sem refazer os lotes que já deram certo (o CNJ bloqueia com 429 quem insiste).
 *
 * Só entra no cache resposta COMPLETA de um lote (sem timed_out, sem shard com falha).
 * Lista vazia também é guardada: significa "o DataJud não achou", nunca "sem novidade".
 */
export abstract class LawsuitRecordCache {
  /** null = não está no cache (ou expirou): precisa consultar */
  abstract get(index: string, digits: string): RawLawsuitRecord[] | null

  abstract set(index: string, digits: string, records: RawLawsuitRecord[]): void
}

interface CacheEntry {
  fetchedAt: string
  records: RawLawsuitRecord[]
}

export interface FileLawsuitRecordCacheOptions {
  directory: string
  /** Entradas mais velhas que isso são ignoradas. O DataJud muda: o cache serve para retomar, não para guardar. */
  maxAgeMs: number
  now?: () => Date
}

export class FileLawsuitRecordCache implements LawsuitRecordCache {
  private readonly now: () => Date

  constructor(private readonly options: FileLawsuitRecordCacheOptions) {
    this.now = options.now ?? (() => new Date())
  }

  get(index: string, digits: string): RawLawsuitRecord[] | null {
    let entry: CacheEntry

    try {
      entry = JSON.parse(readFileSync(this.pathFor(index, digits), 'utf8')) as CacheEntry
    } catch {
      // Arquivo ausente ou corrompido: consulta de novo
      return null
    }

    const age = this.now().getTime() - new Date(entry.fetchedAt).getTime()

    if (!Number.isFinite(age) || age < 0 || age > this.options.maxAgeMs) return null

    return Array.isArray(entry.records) ? entry.records : null
  }

  set(index: string, digits: string, records: RawLawsuitRecord[]): void {
    const path = this.pathFor(index, digits)
    const entry: CacheEntry = { fetchedAt: this.now().toISOString(), records }

    mkdirSync(join(this.options.directory, index), { recursive: true })

    // Grava em arquivo temporário e renomeia: uma interrupção no meio não deixa entrada pela metade
    writeFileSync(`${path}.tmp`, JSON.stringify(entry))
    renameSync(`${path}.tmp`, path)
  }

  private pathFor(index: string, digits: string): string {
    if (!/^[a-z0-9_]+$/.test(index) || !/^\d{20}$/.test(digits)) {
      throw new Error(`Chave de cache inválida: ${index}/${digits}`)
    }

    return join(this.options.directory, index, `${digits}.json`)
  }
}
