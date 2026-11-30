import { LawsuitNumber } from './lawsuit-number'
import { Movement, RawLawsuitRecord, normalizeMovements } from './movement'
import {
  MovementRelevance,
  SheetField,
  classifyMovement
} from './movement-rules'

export enum TriageStatus {
  /** O DataJud não achou o processo (sigilo, número errado ou fora da base). NUNCA significa "sem novidade". */
  NOT_FOUND = 'NOT_FOUND',
  /** Nenhum movimento além de rotina desde a data de corte */
  NO_NEWS = 'NO_NEWS',
  /** Só movimentos menores ou não classificados: conferir rápido no PJe */
  REVIEW = 'REVIEW',
  /** Há movimento que exige revisar campos da planilha */
  ACTION = 'ACTION'
}

export interface TriageMovement {
  date: string
  degree: string
  code: number
  label: string
  relevance: MovementRelevance
  occurrences: number
}

export interface TriageItem {
  number: string
  status: TriageStatus
  sinceDate: string
  courtName: string | null
  degrees: string[]
  /** Último movimento (de qualquer tipo) conhecido pelo DataJud */
  lastMovementDate: string | null
  /** Quando o CNJ atualizou o registro pela última vez: mostrar sempre no relatório */
  lastDataJudUpdate: string | null
  /**
   * O último movimento do 2º grau é a remessa em grau de recurso (recurso de revista) e não há
   * registro do TST: o TRT-15 parou de andar e o resto está fora do que a ferramenta enxerga.
   */
  possiblyAtHigherCourt: boolean
  movements: TriageMovement[]
  /**
   * Movimentos não-rotina depois de untilDate (só no backtest). Não entram no status:
   * a cliente não podia vê-los quando fechou o mês.
   */
  laterMovements: TriageMovement[]
  hiddenRoutineCount: number
  checklist: SheetField[]
}

interface TriageInput {
  number: LawsuitNumber
  /** YYYY-MM-DD. Movimentos NESSA data entram (falso positivo é melhor que falso negativo). */
  sinceDate: string
  /** YYYY-MM-DD, inclusivo. Opcional: usado no backtest para não olhar o futuro. */
  untilDate?: string
  records: RawLawsuitRecord[]
}

const FIELD_ORDER = Object.values(SheetField)

export function triageLawsuit({
  number,
  sinceDate,
  untilDate,
  records
}: TriageInput): TriageItem {
  if (records.length === 0) {
    return {
      number: number.formatted,
      status: TriageStatus.NOT_FOUND,
      sinceDate,
      courtName: null,
      degrees: [],
      lastMovementDate: null,
      lastDataJudUpdate: null,
      possiblyAtHigherCourt: false,
      movements: [],
      laterMovements: [],
      hiddenRoutineCount: 0,
      checklist: []
    }
  }

  const allMovements = normalizeMovements(records)
  const recent = allMovements.filter(
    (movement) => movement.date >= sinceDate && (!untilDate || movement.date <= untilDate)
  )

  const laterMovements: TriageMovement[] = untilDate
    ? allMovements
        .filter((movement) => movement.date > untilDate)
        .map((movement) => ({ movement, classification: classifyMovement(movement) }))
        .filter(({ classification }) => classification.relevance !== MovementRelevance.NOISE)
        .map(({ movement, classification }) => toTriageMovement(movement, classification.label, classification.relevance))
    : []

  const movements: TriageMovement[] = []
  const checklist = new Set<SheetField>()
  let hiddenRoutineCount = 0
  let status = TriageStatus.NO_NEWS

  for (const movement of recent) {
    const classification = classifyMovement(movement)

    if (classification.relevance === MovementRelevance.NOISE) {
      hiddenRoutineCount += movement.occurrences

      continue
    }

    movements.push(toTriageMovement(movement, classification.label, classification.relevance))

    classification.review.forEach((field) => checklist.add(field))

    if (classification.relevance === MovementRelevance.RELEVANT) {
      status = TriageStatus.ACTION
    } else if (status === TriageStatus.NO_NEWS) {
      status = TriageStatus.REVIEW
    }
  }

  const possiblyAtHigherCourt = mayBeAtHigherCourt(records, allMovements)

  // Nunca dizer "sem novidade" para processo que provavelmente está num tribunal que não vemos
  if (possiblyAtHigherCourt && status === TriageStatus.NO_NEWS) {
    status = TriageStatus.REVIEW
  }

  return {
    number: number.formatted,
    status,
    sinceDate,
    courtName: resolveCourtName(records, allMovements),
    degrees: [...new Set(records.map((record) => record.grau))].sort(),
    lastMovementDate: allMovements.at(-1)?.date ?? null,
    lastDataJudUpdate: latestUpdate(records),
    possiblyAtHigherCourt,
    movements,
    laterMovements,
    hiddenRoutineCount,
    checklist: FIELD_ORDER.filter((field) => checklist.has(field))
  }
}

function toTriageMovement(
  movement: Movement,
  label: string,
  relevance: MovementRelevance
): TriageMovement {
  return {
    date: movement.date,
    degree: movement.degree,
    code: movement.code,
    label,
    relevance,
    occurrences: movement.occurrences
  }
}

/**
 * O orgaoJulgador do topo do registro nem sempre é a vara (já veio "CCP Limeira"
 * num processo que corre na Vara de Araras). O movimento de Distribuição no 1º grau é mais fiel.
 */
function resolveCourtName(
  records: RawLawsuitRecord[],
  movements: Movement[]
): string | null {
  const distribution = movements.find(
    (movement) => movement.degree === 'G1' && movement.code === 26 && movement.courtName
  )

  if (distribution) return distribution.courtName

  const firstDegree = records.find((record) => record.grau === 'G1') ?? records[0]

  return firstDegree?.orgaoJulgador?.nome ?? null
}

function latestUpdate(records: RawLawsuitRecord[]): string | null {
  const dates = records
    .map((record) => record.dataHoraUltimaAtualizacao)
    .filter((value): value is string => Boolean(value))
    .sort()

  return dates.at(-1) ?? null
}

function mayBeAtHigherCourt(
  records: RawLawsuitRecord[],
  movements: Movement[]
): boolean {
  const hasSecondDegree = records.some((record) => record.grau === 'G2')
  const hasSuperiorCourt = records.some((record) => record.grau === 'TST')

  if (!hasSecondDegree || hasSuperiorCourt) return false

  const lastSecondDegree = movements
    .filter(
      (movement) =>
        movement.degree === 'G2' &&
        classifyMovement(movement).relevance !== MovementRelevance.NOISE
    )
    .at(-1)

  return (
    lastSecondDegree?.code === 123 &&
    /recurso/i.test(lastSecondDegree.complements['motivo_da_remessa'] ?? '')
  )
}
