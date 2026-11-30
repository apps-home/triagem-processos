export interface RawMovement {
  codigo: number
  nome?: string
  dataHora: string
  complementosTabelados?: {
    codigo: number
    descricao: string
    valor: number
    nome: string
  }[]
  orgaoJulgador?: { codigo: number | string; nome: string }
}

export interface RawLawsuitRecord {
  grau: string
  numeroProcesso: string
  dataAjuizamento?: string
  orgaoJulgador?: { codigo: number | string; nome: string }
  classe?: { codigo: number; nome: string }
  dataHoraUltimaAtualizacao?: string
  movimentos?: RawMovement[]
  assuntos?: { codigo: number; nome: string }[]
}

export interface Movement {
  code: number
  name: string | null
  /** YYYY-MM-DD exatamente como o DataJud enviou. Não converter fuso: o "Z" parece ser só rótulo. */
  date: string
  /** Usado apenas para ordenar */
  dateTime: string
  degree: string
  courtName: string | null
  /** descricao -> nome (ex.: situacao_da_audiencia -> realizada) */
  complements: Record<string, string>
  /** Quantas vezes o mesmo movimento veio repetido (o DataJud duplica bastante) */
  occurrences: number
}

export function normalizeMovements(records: RawLawsuitRecord[]): Movement[] {
  const byKey = new Map<string, Movement>()

  for (const record of records) {
    for (const raw of record.movimentos ?? []) {
      const complements = Object.fromEntries(
        (raw.complementosTabelados ?? [])
          .map((item) => [item.descricao, item.nome] as const)
          .sort(([a], [b]) => a.localeCompare(b))
      )

      const key = [
        record.grau,
        raw.codigo,
        raw.dataHora,
        JSON.stringify(complements)
      ].join('|')

      const existing = byKey.get(key)

      if (existing) {
        existing.occurrences += 1

        continue
      }

      byKey.set(key, {
        code: raw.codigo,
        name: raw.nome?.trim() || null,
        date: raw.dataHora.slice(0, 10),
        dateTime: raw.dataHora,
        degree: record.grau,
        courtName: raw.orgaoJulgador?.nome ?? null,
        complements,
        occurrences: 1
      })
    }
  }

  return [...byKey.values()].sort(
    (a, b) => a.dateTime.localeCompare(b.dateTime) || a.code - b.code
  )
}
