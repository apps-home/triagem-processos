import { Either } from '../core/either'
import { SheetError } from './errors/SheetErrors.error'
import { LawsuitSheet } from './sheet-lawsuit'

/** Leitura do relatório da cliente. Somente leitura: nenhuma implementação pode gravar no arquivo. */
export abstract class LawsuitSheetReader {
  abstract read(sheetName: string): Promise<Either<SheetError, LawsuitSheet>>
}
