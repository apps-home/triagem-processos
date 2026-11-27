import { Either, left, right } from '../core/either'
import { SheetError } from '../domain/errors/SheetErrors.error'
import { LawsuitNumber } from '../domain/lawsuit-number'
import { LawsuitSheetReader } from '../domain/lawsuit-sheet.reader'
import {
  LawsuitSourceError,
  LawsuitSourceGateway
} from '../domain/lawsuit-source.gateway'
import {
  SheetLawsuitChange,
  compareSheetLawsuits,
  indexByNumber,
  sheetNumberKey
} from '../domain/sheet-lawsuit'
import { TriageItem, TriageStatus, triageLawsuit } from '../domain/triage'

export enum BacktestCategory {
  /** Entrou na aba neste mês (vem do Espaider/cadastro, não do DataJud) */
  NEW_LAWSUIT = 'NEW_LAWSUIT',
  /** A cliente mexeu e a ferramenta sinalizou (ACTION/REVIEW) */
  UPDATED_WITH_SIGNAL = 'UPDATED_WITH_SIGNAL',
  /** A cliente mexeu e a ferramenta ficou quieta: é a lista que calibra as regras */
  UPDATED_WITHOUT_SIGNAL = 'UPDATED_WITHOUT_SIGNAL',
  /** A ferramenta sinalizou, mas a cliente não mexeu (falso positivo ou esquecimento) */
  SIGNAL_WITHOUT_UPDATE = 'SIGNAL_WITHOUT_UPDATE',
  /** Só a coluna J mudou: a cliente conferiu, mas não escreveu nada. Não prova mudança. */
  UPDATE_DATE_ONLY = 'UPDATE_DATE_ONLY',
  QUIET = 'QUIET'
}

export interface BacktestItem {
  rawNumber: string
  category: BacktestCategory
  phase: string | null
  change: SheetLawsuitChange
  /** Só a coluna J mudou: não prova que o processo mudou */
  onlyUpdateDateChanged: boolean
  /** null quando o número não passa no dígito verificador */
  triage: TriageItem | null
}

export interface BacktestReport {
  previousSheet: string
  currentSheet: string
  /** Janela usada para os movimentos: [sinceDate, untilDate] */
  sinceDate: string
  untilDate: string
  items: BacktestItem[]
  /** Estavam na aba anterior e sumiram da atual (arquivados?) */
  removedNumbers: string[]
  invalidNumbers: string[]
}

export interface BacktestMonthInput {
  previousSheet: string
  currentSheet: string
}

type Response = Either<SheetError | LawsuitSourceError, BacktestReport>

const SIGNAL_STATUSES = new Set([TriageStatus.ACTION, TriageStatus.REVIEW])

export class BacktestMonthUseCase {
  constructor(
    private lawsuitSheetReader: LawsuitSheetReader,
    private lawsuitSourceGateway: LawsuitSourceGateway
  ) {}

  async execute({ previousSheet, currentSheet }: BacktestMonthInput): Promise<Response> {
    const previousResult = await this.lawsuitSheetReader.read(previousSheet)

    if (previousResult.isLeft()) return left(previousResult.value)

    const currentResult = await this.lawsuitSheetReader.read(currentSheet)

    if (currentResult.isLeft()) return left(currentResult.value)

    const previous = previousResult.value
    const current = currentResult.value

    // Mesma janela para todos: da data-base do mês anterior até a data-base do mês atual
    const sinceDate = previous.baseDate
    const untilDate = current.baseDate

    const parsed = current.lawsuits.map((lawsuit) => ({
      lawsuit,
      number: LawsuitNumber.parse(lawsuit.rawNumber)
    }))

    const validNumbers = parsed
      .map((item) => item.number)
      .filter((number): number is LawsuitNumber => number !== null)

    const sourceResult = await this.lawsuitSourceGateway.fetchByNumbers(validNumbers)

    if (sourceResult.isLeft()) return left(sourceResult.value)

    const recordsByNumber = sourceResult.value
    const previousByNumber = indexByNumber(previous.lawsuits)

    const items = parsed.map(({ lawsuit, number }): BacktestItem => {
      const change = compareSheetLawsuits(
        previousByNumber.get(sheetNumberKey(lawsuit.rawNumber)),
        lawsuit
      )

      const triage = number
        ? triageLawsuit({
            number,
            sinceDate,
            untilDate,
            records: recordsByNumber.get(number.digits) ?? []
          })
        : null

      const onlyUpdateDateChanged =
        !change.isNew && change.changedColumns.length === 0 && change.updateDateChanged

      return {
        rawNumber: lawsuit.rawNumber,
        category: categorize(change, triage),
        phase: lawsuit.phase,
        change,
        onlyUpdateDateChanged,
        triage
      }
    })

    const currentKeys = new Set(current.lawsuits.map((item) => sheetNumberKey(item.rawNumber)))

    const removedNumbers = previous.lawsuits
      .filter((item) => !currentKeys.has(sheetNumberKey(item.rawNumber)))
      .map((item) => item.rawNumber)

    const invalidNumbers = parsed
      .filter((item) => item.number === null)
      .map((item) => item.lawsuit.rawNumber)

    return right({
      previousSheet,
      currentSheet,
      sinceDate,
      untilDate,
      items,
      removedNumbers,
      invalidNumbers
    })
  }
}

function categorize(change: SheetLawsuitChange, triage: TriageItem | null): BacktestCategory {
  if (change.isNew) return BacktestCategory.NEW_LAWSUIT

  const updated = change.changedColumns.length > 0

  // NOT_FOUND e número inválido nunca contam como sinal (nem como "sem novidade")
  const signal = triage !== null && SIGNAL_STATUSES.has(triage.status)

  if (!updated && change.updateDateChanged) return BacktestCategory.UPDATE_DATE_ONLY

  if (updated && signal) return BacktestCategory.UPDATED_WITH_SIGNAL

  if (updated) return BacktestCategory.UPDATED_WITHOUT_SIGNAL

  if (signal) return BacktestCategory.SIGNAL_WITHOUT_UPDATE

  return BacktestCategory.QUIET
}
