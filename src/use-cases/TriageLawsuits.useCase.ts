import { Either, left, right } from '../core/either'
import { InvalidSinceDateError } from '../domain/errors/LawsuitErrors.error'
import { LawsuitNumber } from '../domain/lawsuit-number'
import {
  LawsuitSourceError,
  LawsuitSourceGateway
} from '../domain/lawsuit-source.gateway'
import { TriageItem, triageLawsuit } from '../domain/triage'

export interface TriageLawsuitsInput {
  lawsuits: {
    number: string
    /** Data da última atualização da cliente para este processo (AAAA-MM-DD) */
    sinceDate: string
  }[]
}

export interface TriageReport {
  items: TriageItem[]
  /** Números que não passaram na validação (formato ou dígito verificador) */
  invalidNumbers: string[]
}

type Response = Either<InvalidSinceDateError | LawsuitSourceError, TriageReport>

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export class TriageLawsuitsUseCase {
  constructor(private lawsuitSourceGateway: LawsuitSourceGateway) {}

  async execute(input: TriageLawsuitsInput): Promise<Response> {
    const invalidNumbers: string[] = []
    const valid: { number: LawsuitNumber; sinceDate: string }[] = []

    for (const item of input.lawsuits) {
      if (!DATE_PATTERN.test(item.sinceDate)) {
        return left(new InvalidSinceDateError(item.sinceDate))
      }

      const number = LawsuitNumber.parse(item.number)

      if (!number) {
        invalidNumbers.push(item.number)

        continue
      }

      valid.push({ number, sinceDate: item.sinceDate })
    }

    const sourceResult = await this.lawsuitSourceGateway.fetchByNumbers(
      valid.map((item) => item.number)
    )

    if (sourceResult.isLeft()) return left(sourceResult.value)

    const recordsByNumber = sourceResult.value

    const items = valid.map(({ number, sinceDate }) =>
      triageLawsuit({
        number,
        sinceDate,
        records: recordsByNumber.get(number.digits) ?? []
      })
    )

    return right({ items, invalidNumbers })
  }
}
