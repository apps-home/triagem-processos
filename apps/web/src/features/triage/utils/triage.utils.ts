import { LawsuitNumber } from '@triagem/core/domain/lawsuit-number'
import { MovementRelevance } from '@triagem/core/domain/movement-rules'
import type { SheetLawsuit } from '@triagem/core/domain/sheet-lawsuit'
import type { TriageReport } from '@triagem/core/use-cases/TriageLawsuits.useCase'

import {
  type GroupedMovement,
  type LoadedSheet,
  type TriageMovement,
  type TriageResultRow,
  TriageStatus,
  type TriageSubmission
} from '../types/triage.types'

/** Ordem de leitura: primeiro o que exige ação, por último o que só não teve novidade */
export const STATUS_ORDER: TriageStatus[] = [
  TriageStatus.ACTION,
  TriageStatus.REVIEW,
  TriageStatus.NOT_FOUND,
  TriageStatus.NO_NEWS
]

export const STATUS_LABEL: Record<TriageStatus, string> = {
  [TriageStatus.ACTION]: 'Revisar planilha',
  [TriageStatus.REVIEW]: 'Conferir no PJe',
  [TriageStatus.NOT_FOUND]: 'Não encontrado',
  [TriageStatus.NO_NEWS]: 'Sem novidade no DataJud'
}

export const STATUS_DESCRIPTION: Record<TriageStatus, string> = {
  [TriageStatus.ACTION]: 'Há movimento que mexe em colunas da planilha.',
  [TriageStatus.REVIEW]:
    'Só movimentos menores ou não classificados (ex.: petição sem conteúdo no DataJud).',
  [TriageStatus.NOT_FOUND]:
    'O DataJud não achou o processo (sigilo, número errado ou fora da base). Não significa "sem novidade".',
  [TriageStatus.NO_NEWS]:
    'Nenhum movimento além de rotina no DataJud. Não é garantia: confira a data da última atualização do DataJud.'
}

export const STATUS_BADGE_VARIANT: Record<
  TriageStatus,
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  [TriageStatus.ACTION]: 'default',
  [TriageStatus.REVIEW]: 'secondary',
  [TriageStatus.NOT_FOUND]: 'destructive',
  [TriageStatus.NO_NEWS]: 'outline'
}

const MONTH_SHEET = /^\S.* - \d{4}$/

/** A aba mais recente é a última aba de mês (pula "Arquivados" e outras) */
export function pickDefaultSheet(names: string[]): string | null {
  const months = names.filter((name) => MONTH_SHEET.test(name))

  return months.at(-1) ?? names.at(-1) ?? null
}

export function buildSubmission(sheet: LoadedSheet): TriageSubmission {
  const numbers: string[] = []
  const invalidNumbers: string[] = []

  for (const lawsuit of sheet.lawsuits) {
    const number = LawsuitNumber.parse(lawsuit.rawNumber)

    if (number) {
      if (!numbers.includes(number.formatted)) numbers.push(number.formatted)
    } else {
      invalidNumbers.push(lawsuit.rawNumber)
    }
  }

  return { sinceDate: sheet.baseDate, numbers, invalidNumbers }
}

export function groupMovements(movements: TriageMovement[]): GroupedMovement[] {
  const groups = new Map<string, GroupedMovement>()

  for (const movement of movements) {
    const key = `${movement.date}|${movement.degree}|${movement.code}|${movement.label}`
    const existing = groups.get(key)

    if (existing) {
      existing.occurrences += movement.occurrences

      continue
    }

    groups.set(key, { ...movement, key })
  }

  return [...groups.values()]
}

export const isUnclassified = (movement: TriageMovement) =>
  movement.relevance === MovementRelevance.UNKNOWN

export function buildResultRows(
  report: TriageReport,
  sheet: LoadedSheet | null
): TriageResultRow[] {
  const byNumber = new Map<string, SheetLawsuit>()

  for (const lawsuit of sheet?.lawsuits ?? []) {
    const number = LawsuitNumber.parse(lawsuit.rawNumber)

    if (number) byNumber.set(number.formatted, lawsuit)
  }

  return report.items
    .map((item) => ({
      item,
      sheetLawsuit: byNumber.get(item.number) ?? null,
      movements: groupMovements(item.movements)
    }))
    .sort(
      (a, b) =>
        STATUS_ORDER.indexOf(a.item.status) -
          STATUS_ORDER.indexOf(b.item.status) ||
        (a.sheetLawsuit?.firstRow ?? 0) - (b.sheetLawsuit?.firstRow ?? 0)
    )
}

export function countByStatus(rows: TriageResultRow[]): Record<TriageStatus, number> {
  const counts = Object.fromEntries(STATUS_ORDER.map((status) => [status, 0])) as Record<
    TriageStatus,
    number
  >

  for (const row of rows) counts[row.item.status] += 1

  return counts
}
