import { MovementRelevance } from '@triagem/core/domain/movement-rules'
import type ExcelJS from 'exceljs'

import { formatDate } from '@/shared/utils/format-date'

import type { TriageResultRow } from '../types/triage.types'
import { countByStatus, STATUS_DESCRIPTION, STATUS_LABEL, STATUS_ORDER } from './triage.utils'

export interface TriageExportMeta {
  /** Aba conferida (null quando a planilha não está carregada na página) */
  sheetName: string | null
  sinceDate: string
  finishedAt: string | null
  invalidNumbers: string[]
}

const RELEVANCE_LABEL: Record<MovementRelevance, string> = {
  [MovementRelevance.RELEVANT]: 'Relevante',
  [MovementRelevance.MINOR]: 'Menor',
  [MovementRelevance.UNKNOWN]: 'Não classificado',
  [MovementRelevance.NOISE]: 'Rotina'
}

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE5E7EB' }
}

const formatDateTime = (value: string | null) =>
  value ? new Date(value).toLocaleString('pt-BR') : '-'

function styleHeader(sheet: ExcelJS.Worksheet) {
  const header = sheet.getRow(1)

  header.font = { bold: true }
  header.fill = HEADER_FILL
  header.alignment = { vertical: 'middle', wrapText: true }

  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: sheet.columnCount }
  }
}

function addSummarySheet(
  workbook: ExcelJS.Workbook,
  rows: TriageResultRow[],
  meta: TriageExportMeta
) {
  const sheet = workbook.addWorksheet('Resumo')
  const counts = countByStatus(rows)

  sheet.columns = [{ width: 34 }, { width: 90 }]

  sheet.addRow(['Triagem de processos (DataJud)']).font = { bold: true, size: 14 }
  sheet.addRow([])
  sheet.addRow(['Aba conferida', meta.sheetName ?? '-'])
  sheet.addRow(['Movimentos a partir de (data-base)', formatDate(meta.sinceDate)])
  sheet.addRow(['Consulta concluída em', formatDateTime(meta.finishedAt)])
  sheet.addRow(['Processos consultados', rows.length])
  sheet.addRow([])

  sheet.addRow(['Status', 'Quantidade e significado']).font = { bold: true }

  for (const status of STATUS_ORDER) {
    sheet.addRow([STATUS_LABEL[status], `${counts[status]} · ${STATUS_DESCRIPTION[status]}`])
  }

  if (meta.invalidNumbers.length > 0) {
    sheet.addRow([])
    sheet.addRow(['Não consultados (número inválido)', meta.invalidNumbers.join(', ')])
  }

  sheet.addRow([])
  sheet.addRow([
    'Atenção',
    'A triagem só aponta onde olhar. Valores, provisão, avaliação de perda, fase e resultado são sempre conferidos e decididos por quem mantém o relatório. "Sem novidade" vale só para o DataJud, que não traz o conteúdo das petições.'
  ])

  sheet.getColumn(2).alignment = { wrapText: true, vertical: 'top' }
}

function addLawsuitsSheet(workbook: ExcelJS.Workbook, rows: TriageResultRow[]) {
  const sheet = workbook.addWorksheet('Processos')

  sheet.columns = [
    { header: 'Status', key: 'status', width: 22 },
    { header: 'Número do processo', key: 'number', width: 28 },
    { header: 'Fase na planilha', key: 'phase', width: 16 },
    { header: 'Linhas na aba', key: 'rows', width: 12 },
    { header: 'Colunas a revisar', key: 'checklist', width: 36 },
    { header: 'O que aconteceu desde a data-base', key: 'movements', width: 70 },
    { header: 'Avisos', key: 'warnings', width: 40 },
    { header: 'Último movimento no DataJud', key: 'lastMovement', width: 16 },
    { header: 'DataJud atualizado em', key: 'lastUpdate', width: 16 },
    { header: 'Graus', key: 'degrees', width: 12 }
  ]

  for (const { item, sheetLawsuit, movements } of rows) {
    const warnings = [
      item.possiblyAtHigherCourt &&
        'Último movimento do TRT é a remessa ao TST, sem dados do TST: conferir no TST/PJe.',
      item.hiddenRoutineCount > 0 && `${item.hiddenRoutineCount} movimento(s) de rotina ocultos.`
    ].filter(Boolean)

    const row = sheet.addRow({
      status: STATUS_LABEL[item.status],
      number: item.number,
      phase: sheetLawsuit?.phase ?? '-',
      rows: sheetLawsuit ? `${sheetLawsuit.firstRow} a ${sheetLawsuit.lastRow}` : '-',
      checklist: item.checklist.join('\n'),
      movements: movements
        .map(
          (movement) =>
            `${formatDate(movement.date)} [${movement.degree}] ${movement.label}${movement.occurrences > 1 ? ` x${movement.occurrences}` : ''}`
        )
        .join('\n'),
      warnings: warnings.join('\n'),
      lastMovement: formatDate(item.lastMovementDate),
      lastUpdate: formatDate(item.lastDataJudUpdate),
      degrees: item.degrees.join(', ')
    })

    row.alignment = { wrapText: true, vertical: 'top' }
  }

  styleHeader(sheet)
}

function addMovementsSheet(workbook: ExcelJS.Workbook, rows: TriageResultRow[]) {
  const sheet = workbook.addWorksheet('Movimentos')

  sheet.columns = [
    { header: 'Número do processo', key: 'number', width: 28 },
    { header: 'Data', key: 'date', width: 12 },
    { header: 'Grau', key: 'degree', width: 8 },
    { header: 'Movimento', key: 'label', width: 60 },
    { header: 'Código', key: 'code', width: 10 },
    { header: 'Tipo', key: 'relevance', width: 18 },
    { header: 'Vezes', key: 'occurrences', width: 8 }
  ]

  for (const { item, movements } of rows) {
    for (const movement of movements) {
      sheet.addRow({
        number: item.number,
        date: formatDate(movement.date),
        degree: movement.degree,
        label: movement.label,
        code: movement.code,
        relevance: RELEVANCE_LABEL[movement.relevance],
        occurrences: movement.occurrences
      })
    }
  }

  styleHeader(sheet)
}

/**
 * Planilha nova com o resultado da triagem, montada no navegador.
 * Nunca toca no relatório original e não passa pelo servidor.
 */
export async function buildTriageWorkbook(
  rows: TriageResultRow[],
  meta: TriageExportMeta
): Promise<ExcelJS.Workbook> {
  const { default: Excel } = await import('exceljs')
  const workbook = new Excel.Workbook()

  workbook.creator = 'Triagem de processos'
  workbook.created = new Date()

  addSummarySheet(workbook, rows, meta)
  addLawsuitsSheet(workbook, rows)
  addMovementsSheet(workbook, rows)

  return workbook
}

export function triageExportFileName(meta: TriageExportMeta, now = new Date()): string {
  const day = now.toISOString().slice(0, 10)
  const sheet = meta.sheetName ? ` - ${meta.sheetName}` : ''

  return `Triagem${sheet} - ${day}.xlsx`
}
