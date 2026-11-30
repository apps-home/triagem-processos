import ExcelJS from 'exceljs'
import { Either, left, right } from '../core/either'
import {
  SheetError,
  SheetFileUnreadableError,
  SheetLayoutError,
  SheetNotFoundError
} from '../domain/errors/SheetErrors.error'
import { LawsuitSheetReader } from '../domain/lawsuit-sheet.reader'
import {
  LawsuitSheet,
  PHASE_HEADER,
  SheetLawsuit,
  UPDATE_DATE_HEADER
} from '../domain/sheet-lawsuit'

const NUMBER_HEADER = 'Número do processo'
const CLAIMS_HEADER = 'Sumário dos Pedidos'
const BASE_DATE_HEADER = 'Juros'

const LAWSUIT_NUMBER = /\d{7}-?\d{2}\.?\d{4}\.?\d\.?\d{2}\.?\d{4}/

/** Linha 1 e 2 são cabeçalho; os processos começam na 3 */
const FIRST_DATA_ROW = 3

interface CellContent {
  text: string
  isFormula: boolean
  isRed: boolean
}

const collapse = (value: string) => value.replace(/\s+/g, ' ').trim()

const isoDate = (date: Date) => date.toISOString().slice(0, 10)

/** Vermelho = canal R alto e G/B baixos (FFFF0000, FFC00000...). Cor de tema não conta. */
function isRedArgb(argb: string | undefined): boolean {
  if (!argb || argb.length !== 8) return false

  const red = parseInt(argb.slice(2, 4), 16)
  const green = parseInt(argb.slice(4, 6), 16)
  const blue = parseInt(argb.slice(6, 8), 16)

  return red >= 0xb0 && green <= 0x50 && blue <= 0x50
}

/**
 * Lê o conteúdo sem usar cell.text, que derruba o exceljs em células mescladas e vazias
 * (A1:A2 da planilha da cliente).
 */
function safeContent(cell: ExcelJS.Cell): CellContent {
  const value = cell.value as unknown
  const cellRed = isRedArgb(cell.font?.color?.argb)

  if (value === null || value === undefined) {
    return { text: '', isFormula: false, isRed: false }
  }

  if (value instanceof Date) {
    return { text: isoDate(value), isFormula: false, isRed: cellRed }
  }

  if (typeof value !== 'object') {
    const text = String(value)

    return { text, isFormula: false, isRed: cellRed && text.trim() !== '' }
  }

  if ('formula' in value || 'sharedFormula' in value) {
    return { text: '', isFormula: true, isRed: false }
  }

  if ('richText' in value && Array.isArray(value.richText)) {
    const parts = value.richText as ExcelJS.RichText[]
    const text = parts.map((part) => part.text).join('')

    const isRed = parts.some(
      (part) =>
        part.text.trim() !== '' && (isRedArgb(part.font?.color?.argb) || (!part.font?.color && cellRed))
    )

    return { text, isFormula: false, isRed }
  }

  if ('text' in value && typeof value.text === 'string') {
    return { text: value.text, isFormula: false, isRed: cellRed && value.text.trim() !== '' }
  }

  return { text: '', isFormula: false, isRed: false }
}

/** Cabeçalho de 2 linhas: quando a linha 1 é um grupo (ex.: "Principais eventos"), junta com a linha 2 */
function readHeaders(worksheet: ExcelJS.Worksheet): Map<number, string> {
  const headers = new Map<number, string>()
  const top = worksheet.getRow(1)
  const sub = worksheet.getRow(2)

  for (let column = 1; column <= worksheet.columnCount; column++) {
    const topCell = top.getCell(column)
    const topText = collapse(safeContent(topCell.master).text)

    if (!topText) continue

    const neighbour = column < worksheet.columnCount ? top.getCell(column + 1) : null
    const isGroup =
      Number(topCell.master.col) !== column ||
      (neighbour !== null && neighbour.master.address === topCell.master.address)

    const subCell = sub.getCell(column)
    const subIsSameCell = subCell.master.address === topCell.master.address
    const subText = subIsSameCell ? '' : collapse(safeContent(subCell).text)

    headers.set(column, isGroup && subText ? `${topText} / ${subText}` : topText)
  }

  return headers
}

function findColumn(headers: Map<number, string>, header: string): number | null {
  for (const [column, text] of headers) {
    if (text === header) return column
  }

  return null
}

function toIsoDate(content: ExcelJS.Cell): string | null {
  const value = content.value as unknown

  if (value instanceof Date) return isoDate(value)

  if (value && typeof value === 'object' && 'result' in value && value.result instanceof Date) {
    return isoDate(value.result)
  }

  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(collapse(safeContent(content).text))

  return match ? `${match[3]}-${match[2]}-${match[1]}` : null
}

/** Caminho do arquivo (CLI, Node) ou conteúdo já lido (navegador: o .xlsx nunca sai da máquina) */
export type SheetSource = string | ArrayBuffer

export class ExcelLawsuitSheetReader implements LawsuitSheetReader {
  private workbook: ExcelJS.Workbook | null = null

  constructor(private readonly source: SheetSource) {}

  /** Abas do arquivo, na ordem em que aparecem */
  async listSheetNames(): Promise<Either<SheetFileUnreadableError, string[]>> {
    const workbookResult = await this.loadWorkbook()

    if (workbookResult.isLeft()) return left(workbookResult.value)

    return right(workbookResult.value.worksheets.map((worksheet) => worksheet.name))
  }

  async read(sheetName: string): Promise<Either<SheetError, LawsuitSheet>> {
    const workbookResult = await this.loadWorkbook()

    if (workbookResult.isLeft()) return left(workbookResult.value)

    const workbook = workbookResult.value
    const worksheet = workbook.getWorksheet(sheetName)

    if (!worksheet) {
      return left(
        new SheetNotFoundError(
          sheetName,
          workbook.worksheets.map((item) => item.name)
        )
      )
    }

    return this.parseWorksheet(worksheet)
  }

  /** Só leitura: o arquivo é aberto uma vez e nunca gravado */
  private async loadWorkbook(): Promise<Either<SheetFileUnreadableError, ExcelJS.Workbook>> {
    if (this.workbook) return right(this.workbook)

    try {
      const workbook = new ExcelJS.Workbook()

      if (typeof this.source === 'string') {
        await workbook.xlsx.readFile(this.source)
      } else {
        await workbook.xlsx.load(this.source)
      }

      this.workbook = workbook

      return right(workbook)
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)

      const name = typeof this.source === 'string' ? this.source : 'enviada'

      return left(new SheetFileUnreadableError(name, reason))
    }
  }

  private parseWorksheet(worksheet: ExcelJS.Worksheet): Either<SheetLayoutError, LawsuitSheet> {
    const headers = readHeaders(worksheet)

    const numberColumn = findColumn(headers, NUMBER_HEADER)
    const baseDateColumn = findColumn(headers, BASE_DATE_HEADER)

    if (!numberColumn) {
      return left(new SheetLayoutError(worksheet.name, `cabeçalho "${NUMBER_HEADER}" não encontrado`))
    }

    if (!baseDateColumn) {
      return left(new SheetLayoutError(worksheet.name, `cabeçalho "${BASE_DATE_HEADER}" não encontrado`))
    }

    const baseDate = toIsoDate(worksheet.getRow(2).getCell(baseDateColumn))

    if (!baseDate) {
      return left(
        new SheetLayoutError(worksheet.name, `data-base ausente na linha 2 sob "${BASE_DATE_HEADER}"`)
      )
    }

    const claimsColumn = findColumn(headers, CLAIMS_HEADER)
    const starts: number[] = []

    for (let row = FIRST_DATA_ROW; row <= worksheet.rowCount; row++) {
      const cell = worksheet.getRow(row).getCell(numberColumn)

      if (cell.master.address !== cell.address) continue

      if (LAWSUIT_NUMBER.test(safeContent(cell).text)) starts.push(row)
    }

    const lawsuits = starts.map((firstRow, index) => {
      const nextStart = starts[index + 1] ?? worksheet.rowCount + 1
      const lastRow = this.findBlockEnd(worksheet, firstRow, nextStart - 1, claimsColumn)

      return this.parseBlock(worksheet, headers, numberColumn, firstRow, lastRow)
    })

    return right({ sheetName: worksheet.name, baseDate, lawsuits })
  }

  /** O bloco termina antes da linha TOTAL (só fórmulas) e da linha cinza separadora */
  private findBlockEnd(
    worksheet: ExcelJS.Worksheet,
    firstRow: number,
    limit: number,
    claimsColumn: number | null
  ): number {
    if (!claimsColumn) return limit

    for (let row = firstRow; row <= limit; row++) {
      const text = collapse(safeContent(worksheet.getRow(row).getCell(claimsColumn)).text)

      if (text.toUpperCase() === 'TOTAL') return row - 1
    }

    return limit
  }

  private parseBlock(
    worksheet: ExcelJS.Worksheet,
    headers: Map<number, string>,
    numberColumn: number,
    firstRow: number,
    lastRow: number
  ): SheetLawsuit {
    const values: Record<string, string[]> = {}
    const redColumns = new Set<string>()

    for (let row = firstRow; row <= lastRow; row++) {
      const sheetRow = worksheet.getRow(row)

      for (const [column, header] of headers) {
        const cell = sheetRow.getCell(column)

        // Célula mesclada: só a principal tem o conteúdo
        if (cell.master.address !== cell.address) continue

        const content = safeContent(cell)

        if (content.isFormula) continue

        if (content.isRed) redColumns.add(header)

        const text = content.text.trim()

        if (!text) continue

        values[header] = [...(values[header] ?? []), text]
      }
    }

    const joined = Object.fromEntries(
      Object.entries(values).map(([header, lines]) => [header, lines.join('\n')])
    )

    const rawNumber = LAWSUIT_NUMBER.exec(
      safeContent(worksheet.getRow(firstRow).getCell(numberColumn)).text
    )![0]

    const updateDateColumn = findColumn(headers, UPDATE_DATE_HEADER)
    const updateDate = updateDateColumn
      ? toIsoDate(worksheet.getRow(firstRow).getCell(updateDateColumn)) ??
        (joined[UPDATE_DATE_HEADER] || null)
      : null

    return {
      rawNumber,
      firstRow,
      lastRow,
      phase: joined[PHASE_HEADER] ?? null,
      updateDate,
      values: joined,
      redColumns: [...headers.values()].filter((header) => redColumns.has(header))
    }
  }
}
