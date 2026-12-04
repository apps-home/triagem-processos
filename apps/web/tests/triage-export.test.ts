import { MovementRelevance } from '@triagem/core/domain/movement-rules'
import { TriageStatus } from '@triagem/core/domain/triage'
import { describe, expect, it } from 'vitest'

import type { TriageResultRow } from '@/features/triage/types/triage.types'
import { buildTriageWorkbook, triageExportFileName } from '@/features/triage/utils/triage-export'

// Números fictícios com dígito verificador válido
const item = (number: string, status: TriageStatus, overrides = {}) => ({
  number,
  status,
  sinceDate: '2026-10-20',
  courtName: 'Vara do Trabalho de Araras',
  degrees: ['G1'],
  lastMovementDate: '2026-10-21',
  lastDataJudUpdate: '2026-11-02T10:00:00Z',
  possiblyAtHigherCourt: false,
  movements: [],
  laterMovements: [],
  hiddenRoutineCount: 0,
  checklist: [],
  ...overrides
})

const rows: TriageResultRow[] = [
  {
    item: item('0000101-17.2024.5.15.0046', TriageStatus.ACTION, {
      checklist: ['Valor da provisão', 'Avaliação de perda']
    }),
    sheetLawsuit: {
      rawNumber: '0000101-17.2024.5.15.0046',
      firstRow: 3,
      lastRow: 4,
      phase: 'CONHECIMENTO',
      updateDate: null,
      values: {},
      redColumns: []
    },
    movements: [
      {
        key: 'a',
        date: '2026-10-21',
        degree: 'G1',
        code: 221,
        label: 'Sentença: procedência em parte',
        relevance: MovementRelevance.RELEVANT,
        occurrences: 1
      },
      {
        key: 'b',
        date: '2026-10-25',
        degree: 'G1',
        code: 85,
        label: 'Petição',
        relevance: MovementRelevance.MINOR,
        occurrences: 2
      }
    ]
  },
  { item: item('0000104-40.2022.5.15.0046', TriageStatus.NOT_FOUND), sheetLawsuit: null, movements: [] }
]

const meta = {
  sheetName: 'Outubro - 2026',
  sinceDate: '2026-10-20',
  finishedAt: '2026-12-04T18:32:23Z',
  invalidNumbers: ['0000106-00.2026.5.15.0046']
}

describe('buildTriageWorkbook', () => {
  it('gera Resumo, Processos e Movimentos com o conteúdo da triagem', async () => {
    const workbook = await buildTriageWorkbook(rows, meta)

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['Resumo', 'Processos', 'Movimentos'])

    const lawsuits = workbook.getWorksheet('Processos')!
    const first = lawsuits.getRow(2)

    expect(first.getCell('status').value).toBe('Revisar planilha')
    expect(first.getCell('phase').value).toBe('CONHECIMENTO')
    expect(first.getCell('rows').value).toBe('3 a 4')
    expect(first.getCell('checklist').value).toBe('Valor da provisão\nAvaliação de perda')
    expect(first.getCell('movements').value).toBe(
      '21/10/2026 [G1] Sentença: procedência em parte\n25/10/2026 [G1] Petição x2'
    )
    expect(first.getCell('lastUpdate').value).toBe('02/11/2026')

    // NOT_FOUND aparece como "Não encontrado", nunca como sem novidade
    expect(lawsuits.getRow(3).getCell('status').value).toBe('Não encontrado')

    const movements = workbook.getWorksheet('Movimentos')!

    expect(movements.rowCount).toBe(3)
    expect(movements.getRow(3).getCell('relevance').value).toBe('Menor')

    const summary = workbook.getWorksheet('Resumo')!
    const summaryText = summary.getSheetValues().flat().join(' ')

    expect(summaryText).toContain('0000106-00.2026.5.15.0046')
    expect(summaryText).toContain('20/10/2026')
  })

  it('gera um arquivo válido que abre de novo', async () => {
    const workbook = await buildTriageWorkbook(rows, meta)
    const buffer = await workbook.xlsx.writeBuffer()
    const { default: Excel } = await import('exceljs')
    const reopened = new Excel.Workbook()

    await reopened.xlsx.load(buffer)

    expect(reopened.getWorksheet('Processos')!.getRow(2).getCell(2).value).toBe(
      '0000101-17.2024.5.15.0046'
    )
  })

  it('nomeia o arquivo com a aba e o dia', () => {
    expect(triageExportFileName(meta, new Date('2026-12-04T12:00:00Z'))).toBe(
      'Triagem - Outubro - 2026 - 2026-12-04.xlsx'
    )
  })
})
