import { describe, expect, it } from 'vitest'
import { LawsuitNumber } from '../src/domain/lawsuit-number'

// Os dois números vieram de retornos reais do DataJud
const VALID_FORMATTED = '0010818-59.2022.5.15.0046'
const VALID_DIGITS = '00108185920225150046'

describe('LawsuitNumber', () => {
  it('aceita número formatado e sem pontuação, com o mesmo resultado', () => {
    const formatted = LawsuitNumber.parse(VALID_FORMATTED)
    const digits = LawsuitNumber.parse(VALID_DIGITS)

    expect(formatted).not.toBeNull()
    expect(digits?.digits).toBe(formatted?.digits)
    expect(digits?.formatted).toBe(VALID_FORMATTED)
  })

  it('aceita o segundo número real', () => {
    expect(LawsuitNumber.parse('0010393-90.2026.5.15.0046')).not.toBeNull()
  })

  it('rejeita dígito verificador errado (erro de digitação)', () => {
    expect(LawsuitNumber.parse('0010818-58.2022.5.15.0046')).toBeNull()
    expect(LawsuitNumber.parse('0010819-59.2022.5.15.0046')).toBeNull()
  })

  it('rejeita lixo e formatos incompletos', () => {
    expect(LawsuitNumber.parse('')).toBeNull()
    expect(LawsuitNumber.parse('abc')).toBeNull()
    expect(LawsuitNumber.parse('0010818-59.2022.5.15')).toBeNull()
  })

  it('aponta o índice do TRT-15 no DataJud', () => {
    expect(LawsuitNumber.parse(VALID_FORMATTED)?.dataJudIndex).toBe('api_publica_trt15')
  })
})
