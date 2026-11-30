import ExcelJS from 'exceljs'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Either, right } from '../src/core/either'
import { LawsuitSheetReader } from '../src/domain/lawsuit-sheet.reader'
import {
  LawsuitSourceError,
  LawsuitSourceGateway
} from '../src/domain/lawsuit-source.gateway'
import { RawLawsuitRecord } from '../src/domain/movement'
import { LawsuitSheet, compareSheetLawsuits } from '../src/domain/sheet-lawsuit'
import { TriageStatus } from '../src/domain/triage'
import { ExcelLawsuitSheetReader } from '../src/infra/excel-lawsuit-sheet-reader'
import { BacktestCategory, BacktestMonthUseCase } from '../src/use-cases/BacktestMonth.useCase'

// Números fictícios com dígito verificador válido
const FIRST = '0000001-91.2026.5.15.0046'
const SECOND = '0000002-76.2026.5.15.0046'
const THIRD = '0000003-95.2025.5.15.0046'

const RED = { argb: 'FFFF0000' }

interface BlockSpec {
  number: string
  updateDate: string
  phase: string
  summary: string
  claims: string[]
  redSummary?: boolean
}

/** Reproduz o layout da cliente: cabeçalho em 2 linhas, blocos mesclados, TOTAL e separador */
function addMonthSheet(workbook: ExcelJS.Workbook, name: string, baseDate: Date, blocks: BlockSpec[]) {
  const sheet = workbook.addWorksheet(name)

  sheet.getCell('B1').value = 'Número do processo'
  sheet.getCell('C1').value = 'Autor'
  sheet.getCell('J1').value = 'Data de Atualização'
  sheet.getCell('K1').value = 'Sumário dos Pedidos'
  sheet.getCell('M1').value = 'Valor total original do pedido'
  sheet.getCell('N1').value = 'Valor total atualizado do pedido'
  sheet.getCell('Q1').value = 'Juros'
  sheet.getCell('AB1').value = 'Fase processual'
  sheet.getCell('AC1').value = 'Principais eventos'
  sheet.getCell('AC2').value = 'Órgão'
  sheet.getCell('AD2').value = 'Evento'
  sheet.getCell('AI1').value = 'Resumo do processo'

  // A1:A2 mesclada e vazia: foi o que derrubou o cell.text do exceljs
  sheet.mergeCells('A1:A2')

  for (const column of ['B', 'C', 'J', 'K', 'M', 'N', 'AB', 'AI']) {
    sheet.mergeCells(`${column}1:${column}2`)
  }

  sheet.mergeCells('AC1:AD1')
  sheet.getCell('Q2').value = baseDate

  let row = 3

  for (const block of blocks) {
    const first = row
    const last = row + block.claims.length - 1

    sheet.getCell(`B${first}`).value = block.number
    sheet.getCell(`C${first}`).value = 'AUTOR FICTÍCIO'
    sheet.getCell(`J${first}`).value = block.updateDate
    sheet.getCell(`AB${first}`).value = block.phase
    sheet.getCell(`AC${first}`).value = '1ª Instância'
    sheet.getCell(`AD${first}`).value = 'Sentença'
    sheet.getCell(`AI${first}`).value = block.redSummary
      ? { richText: [{ text: 'Log antigo. ' }, { text: 'Novidade do mês.', font: { color: RED } }] }
      : block.summary

    block.claims.forEach((claim, index) => {
      sheet.getCell(`K${first + index}`).value = claim
      sheet.getCell(`M${first + index}`).value = 1000
      sheet.getCell(`N${first + index}`).value = { formula: `M${first + index}*2`, result: 2000 }
    })

    if (last > first) {
      for (const column of ['B', 'C', 'J', 'AB', 'AI']) {
        sheet.mergeCells(`${column}${first}:${column}${last}`)
      }
    }

    sheet.getCell(`K${last + 1}`).value = 'TOTAL'
    sheet.getCell(`M${last + 1}`).value = { formula: `SUM(M${first}:M${last})`, result: 1000 }

    row = last + 3
  }
}

let directory: string
let filePath: string

beforeAll(async () => {
  directory = mkdtempSync(join(tmpdir(), 'triagem-'))
  filePath = join(directory, 'relatorio.xlsx')

  const workbook = new ExcelJS.Workbook()

  addMonthSheet(workbook, 'Setembro - 2026', new Date(Date.UTC(2026, 8, 20)), [
    { number: FIRST, updateDate: '20/09/2026', phase: 'CONHECIMENTO', summary: 'Log antigo.', claims: ['HORAS EXTRAS', 'FGTS'] },
    { number: SECOND, updateDate: '20/09/2026', phase: 'RECURSAL', summary: 'Aguardando.', claims: ['DANO MORAL'] },
    { number: THIRD, updateDate: '31/08/2025', phase: 'EXECUÇÃO', summary: 'Parado.', claims: ['PLR'] }
  ])

  addMonthSheet(workbook, 'Outubro - 2026', new Date(Date.UTC(2026, 9, 20)), [
    // Resumo mudou (novidade em vermelho)
    { number: FIRST, updateDate: '20/10/2026', phase: 'CONHECIMENTO', summary: '', claims: ['HORAS EXTRAS', 'FGTS'], redSummary: true },
    // Só a data J mudou
    { number: SECOND, updateDate: '20/10/2026', phase: 'RECURSAL', summary: 'Aguardando.', claims: ['DANO MORAL'] },
    // Igual
    { number: THIRD, updateDate: '31/08/2025', phase: 'EXECUÇÃO', summary: 'Parado.', claims: ['PLR'] }
  ])

  await workbook.xlsx.writeFile(filePath)
})

afterAll(() => rmSync(directory, { recursive: true, force: true }))

describe('ExcelLawsuitSheetReader', () => {
  it('lê data-base, um processo por bloco mesclado e ignora fórmulas e a linha TOTAL', async () => {
    const result = await new ExcelLawsuitSheetReader(filePath).read('Outubro - 2026')

    expect(result.isRight()).toBe(true)

    const sheet = result.value as LawsuitSheet

    expect(sheet.baseDate).toBe('2026-10-20')
    expect(sheet.lawsuits.map((item) => item.rawNumber)).toEqual([FIRST, SECOND, THIRD])

    const [first] = sheet.lawsuits

    expect(first.firstRow).toBe(3)
    expect(first.lastRow).toBe(4)
    expect(first.phase).toBe('CONHECIMENTO')
    expect(first.updateDate).toBe('2026-10-20')
    expect(first.values['Sumário dos Pedidos']).toBe('HORAS EXTRAS\nFGTS')
    expect(first.values['Valor total atualizado do pedido']).toBeUndefined()
    expect(first.redColumns).toEqual(['Resumo do processo'])
  })

  it('cabeçalho agrupado na linha 1 vira "grupo / subcoluna"', async () => {
    const result = await new ExcelLawsuitSheetReader(filePath).read('Outubro - 2026')
    const sheet = result.value as LawsuitSheet

    expect(sheet.lawsuits[0].values['Principais eventos / Órgão']).toBe('1ª Instância')
    expect(sheet.lawsuits[0].values['Principais eventos / Evento']).toBe('Sentença')
  })

  it('aba inexistente vira left com a lista de abas', async () => {
    const result = await new ExcelLawsuitSheetReader(filePath).read('Novembro - 2026')

    expect(result.isLeft()).toBe(true)
    expect((result.value as Error).message).toContain('Setembro - 2026')
  })

  it('lê a partir do conteúdo do arquivo (navegador) e lista as abas', async () => {
    const content = readFileSync(filePath)
    const buffer = content.buffer.slice(content.byteOffset, content.byteOffset + content.byteLength)
    const reader = new ExcelLawsuitSheetReader(buffer)

    const names = await reader.listSheetNames()
    const sheet = await reader.read('Outubro - 2026')

    expect(names.value).toEqual(['Setembro - 2026', 'Outubro - 2026'])
    expect((sheet.value as LawsuitSheet).lawsuits).toHaveLength(3)
  })

  it('nunca grava no arquivo lido', async () => {
    const before = readFileSync(filePath)
    const reader = new ExcelLawsuitSheetReader(filePath)

    await reader.read('Setembro - 2026')
    await reader.read('Outubro - 2026')

    expect(readFileSync(filePath).equals(before)).toBe(true)
  })
})

describe('compareSheetLawsuits', () => {
  it('separa mudança de conteúdo da mudança só na data de atualização', async () => {
    const reader = new ExcelLawsuitSheetReader(filePath)
    const previous = (await reader.read('Setembro - 2026')).value as LawsuitSheet
    const current = (await reader.read('Outubro - 2026')).value as LawsuitSheet

    const first = compareSheetLawsuits(previous.lawsuits[0], current.lawsuits[0])
    const second = compareSheetLawsuits(previous.lawsuits[1], current.lawsuits[1])
    const third = compareSheetLawsuits(previous.lawsuits[2], current.lawsuits[2])

    expect(first.changedColumns).toEqual(['Resumo do processo'])
    expect(second.changedColumns).toEqual([])
    expect(second.updateDateChanged).toBe(true)
    expect(third.changedColumns).toEqual([])
    expect(third.updateDateChanged).toBe(false)
  })

  it('processo ausente na aba anterior é novo', async () => {
    const current = (await new ExcelLawsuitSheetReader(filePath).read('Outubro - 2026'))
      .value as LawsuitSheet

    expect(compareSheetLawsuits(undefined, current.lawsuits[0]).isNew).toBe(true)
  })
})

class FakeGateway extends LawsuitSourceGateway {
  constructor(private records: Map<string, RawLawsuitRecord[]>) {
    super()
  }

  async fetchByNumbers(): Promise<Either<LawsuitSourceError, Map<string, RawLawsuitRecord[]>>> {
    return right(this.records)
  }
}

const record = (digits: string, movements: [number, string][]): RawLawsuitRecord => ({
  grau: 'G1',
  numeroProcesso: digits,
  dataHoraUltimaAtualizacao: '2026-11-01T00:00:00.000Z',
  movimentos: movements.map(([codigo, dataHora]) => ({ codigo, dataHora, nome: 'X' }))
})

describe('BacktestMonthUseCase', () => {
  it('classifica cada processo e usa só a janela entre as datas-base', async () => {
    const records = new Map([
      // Sentença dentro da janela
      ['00000019120265150046', [record('00000019120265150046', [[220, '2026-10-01T10:00:00Z']])]],
      // Só rotina na janela; sentença DEPOIS da data-base não pode contar
      [
        '00000027620265150046',
        [record('00000027620265150046', [[60, '2026-10-05T10:00:00Z'], [220, '2026-11-02T10:00:00Z']])]
      ],
      // Audiência designada, mas a cliente não mexeu
      [
        '00000039520255150046',
        [
          {
            ...record('00000039520255150046', []),
            movimentos: [
              {
                codigo: 12749,
                dataHora: '2026-10-10T10:00:00Z',
                complementosTabelados: [
                  { codigo: 1, descricao: 'situacao_da_audiencia', valor: 1, nome: 'designada' }
                ]
              }
            ]
          }
        ]
      ]
    ])

    const reader: LawsuitSheetReader = new ExcelLawsuitSheetReader(filePath)
    const useCase = new BacktestMonthUseCase(reader, new FakeGateway(records))

    const result = await useCase.execute({
      previousSheet: 'Setembro - 2026',
      currentSheet: 'Outubro - 2026'
    })

    expect(result.isRight()).toBe(true)

    if (result.isLeft()) return

    const { items, sinceDate, untilDate } = result.value

    expect([sinceDate, untilDate]).toEqual(['2026-09-20', '2026-10-20'])

    expect(items.map((item) => item.category)).toEqual([
      BacktestCategory.UPDATED_WITH_SIGNAL,
      BacktestCategory.UPDATE_DATE_ONLY,
      BacktestCategory.SIGNAL_WITHOUT_UPDATE
    ])

    expect(items[1].onlyUpdateDateChanged).toBe(true)
    expect(items[1].triage?.status).toBe(TriageStatus.NO_NEWS)
    expect(items[1].triage?.laterMovements.map((movement) => movement.code)).toEqual([220])
  })
})
