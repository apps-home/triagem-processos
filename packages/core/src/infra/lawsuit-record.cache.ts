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

export interface MemoryLawsuitRecordCacheOptions {
  /** Entradas mais velhas que isso são ignoradas e removidas */
  maxAgeMs: number
  now?: () => Date
}

/**
 * Cache só em memória (versão web): nada vai para disco e tudo some quando o processo reinicia.
 * Serve para a cliente repetir a consulta depois de um 429 sem refazer os lotes que já voltaram.
 */
export class MemoryLawsuitRecordCache implements LawsuitRecordCache {
  private readonly entries = new Map<string, { fetchedAt: number; records: RawLawsuitRecord[] }>()
  private readonly now: () => Date

  constructor(private readonly options: MemoryLawsuitRecordCacheOptions) {
    this.now = options.now ?? (() => new Date())
  }

  get(index: string, digits: string): RawLawsuitRecord[] | null {
    const key = `${index}/${digits}`
    const entry = this.entries.get(key)

    if (!entry) return null

    if (this.now().getTime() - entry.fetchedAt > this.options.maxAgeMs) {
      this.entries.delete(key)

      return null
    }

    return entry.records
  }

  set(index: string, digits: string, records: RawLawsuitRecord[]): void {
    this.prune()
    this.entries.set(`${index}/${digits}`, { fetchedAt: this.now().getTime(), records })
  }

  private prune() {
    const limit = this.now().getTime() - this.options.maxAgeMs

    for (const [key, entry] of this.entries) {
      if (entry.fetchedAt < limit) this.entries.delete(key)
    }
  }
}
