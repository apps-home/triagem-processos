import { Either } from '../core/either'
import {
  LawsuitSourceUnavailableError,
  UnsupportedCourtError
} from './errors/LawsuitErrors.error'
import { LawsuitNumber } from './lawsuit-number'
import { RawLawsuitRecord } from './movement'

export type LawsuitSourceError = LawsuitSourceUnavailableError | UnsupportedCourtError

export abstract class LawsuitSourceGateway {
  /**
   * Chave = número com 20 dígitos. Um número pode ter vários registros (um por grau).
   * Número ausente no mapa = a fonte não encontrou o processo.
   * Falha parcial NUNCA vira resultado parcial: ou volta tudo, ou volta left.
   */
  abstract fetchByNumbers(
    numbers: LawsuitNumber[]
  ): Promise<Either<LawsuitSourceError, Map<string, RawLawsuitRecord[]>>>
}
