/** Um processo da planilha da cliente: um bloco de linhas (uma por pedido) com células mescladas */
export interface SheetLawsuit {
  /** Como está na célula (pode ter dígito verificador errado: a validação é feita depois) */
  rawNumber: string
  firstRow: number
  lastRow: number
  /** Coluna "Fase processual" (CONHECIMENTO, RECURSAL, EXECUÇÃO, ACORDO...) */
  phase: string | null
  /** Coluna J "Data de Atualização" (texto dd/mm/aaaa). Só leitura: alimenta os juros. */
  updateDate: string | null
  /**
   * Cabeçalho -> texto do bloco (linhas em ordem, separadas por \n).
   * Só entradas da cliente: células com fórmula ficam de fora (mudam sozinhas todo mês).
   */
  values: Record<string, string>
  /** Cabeçalhos com algum texto em vermelho no bloco (a cliente marca a mudança do mês assim) */
  redColumns: string[]
}

export interface LawsuitSheet {
  sheetName: string
  /** AAAA-MM-DD, data digitada sob o cabeçalho "Juros" na linha 2 */
  baseDate: string
  lawsuits: SheetLawsuit[]
}

export const UPDATE_DATE_HEADER = 'Data de Atualização'
export const PHASE_HEADER = 'Fase processual'

/**
 * Colunas que mudam todo mês sem a cliente mexer no processo (ou que ela digita mecanicamente).
 * "Valor da Provisão Anterior" é digitado, mas é cópia do mês anterior.
 */
const MECHANICAL_HEADERS = new Set([UPDATE_DATE_HEADER, 'Valor da Provisão Anterior'])

export interface SheetLawsuitChange {
  rawNumber: string
  /** Não existia na aba anterior */
  isNew: boolean
  /** Colunas cujo conteúdo mudou (sem a data de atualização e sem fórmulas) */
  changedColumns: string[]
  updateDateChanged: boolean
  redColumns: string[]
}

const normalizeNumber = (raw: string) => raw.replace(/\D/g, '')

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim()

export function compareSheetLawsuits(
  previous: SheetLawsuit | undefined,
  current: SheetLawsuit
): SheetLawsuitChange {
  if (!previous) {
    return {
      rawNumber: current.rawNumber,
      isNew: true,
      changedColumns: [],
      updateDateChanged: true,
      redColumns: current.redColumns
    }
  }

  const headers = new Set([...Object.keys(previous.values), ...Object.keys(current.values)])

  const changedColumns = [...headers].filter(
    (header) =>
      !MECHANICAL_HEADERS.has(header) &&
      normalizeText(previous.values[header] ?? '') !== normalizeText(current.values[header] ?? '')
  )

  return {
    rawNumber: current.rawNumber,
    isNew: false,
    changedColumns,
    updateDateChanged: (previous.updateDate ?? '') !== (current.updateDate ?? ''),
    redColumns: current.redColumns
  }
}

export function indexByNumber(lawsuits: SheetLawsuit[]): Map<string, SheetLawsuit> {
  return new Map(lawsuits.map((lawsuit) => [normalizeNumber(lawsuit.rawNumber), lawsuit]))
}

export { normalizeNumber as sheetNumberKey }
