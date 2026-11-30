import type { SheetLawsuit } from '@triagem/core/domain/sheet-lawsuit'
import type { TriageItem, TriageMovement } from '@triagem/core/domain/triage'

export type {
  CreateTriageJobDTO,
  TriageJobProgress,
  TriageJobView
} from '@/shared/types/triage-job.types'
export { TriageJobStage, TriageJobStatus } from '@/shared/types/triage-job.types'
export { TriageStatus } from '@triagem/core/domain/triage'
export type { TriageItem, TriageMovement }

/** Aba lida no navegador (nunca sai daqui) */
export interface LoadedSheet {
  sheetName: string
  baseDate: string
  lawsuits: SheetLawsuit[]
}

/** O que vai ao servidor, mostrado para a cliente antes do envio */
export interface TriageSubmission {
  sinceDate: string
  /** Números com dígito verificador válido, no formato do CNJ */
  numbers: string[]
  /** Números da planilha que não passaram na validação: não são enviados */
  invalidNumbers: string[]
}

/** Movimentos iguais no mesmo dia viram uma linha só ("Petição x2") */
export interface GroupedMovement extends TriageMovement {
  key: string
}

export interface TriageResultRow {
  item: TriageItem
  /** Dados da aba, quando a planilha ainda está carregada nesta página */
  sheetLawsuit: SheetLawsuit | null
  movements: GroupedMovement[]
}
