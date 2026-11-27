import { TriageItem, TriageMovement } from './domain/triage'

function movementLine(movement: TriageMovement): string {
  const repeated = movement.occurrences > 1 ? ` x${movement.occurrences}` : ''

  return `${movement.date} [${movement.degree}] ${movement.label}${repeated} (${movement.relevance})`
}

export function formatTriageItem(item: TriageItem, indent = ''): string[] {
  const lines: string[] = []

  lines.push(`${indent}${item.status.padEnd(9)} ${item.number}  (desde ${item.sinceDate})`)
  lines.push(`${indent}  vara: ${item.courtName ?? '-'} | graus: ${item.degrees.join(', ') || '-'}`)
  lines.push(
    `${indent}  último movimento: ${item.lastMovementDate ?? '-'} | registro DataJud atualizado em: ${item.lastDataJudUpdate ?? '-'}`
  )

  if (item.possiblyAtHigherCourt) {
    lines.push(
      `${indent}  ATENÇÃO: o último movimento é a remessa ao TST e o DataJud não trouxe dados do TST; conferir no TST/PJe`
    )
  }

  for (const movement of item.movements) {
    lines.push(`${indent}  - ${movementLine(movement)}`)
  }

  if (item.checklist.length > 0) {
    lines.push(`${indent}  revisar: ${item.checklist.join(', ')}`)
  }

  if (item.hiddenRoutineCount > 0) {
    lines.push(`${indent}  (${item.hiddenRoutineCount} movimentos de rotina ocultos)`)
  }

  if (item.laterMovements.length > 0) {
    lines.push(`${indent}  depois da data-base (não contam no status):`)

    for (const movement of item.laterMovements) {
      lines.push(`${indent}    · ${movementLine(movement)}`)
    }
  }

  return lines
}
