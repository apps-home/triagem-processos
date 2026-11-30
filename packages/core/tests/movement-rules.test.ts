import { describe, expect, it } from 'vitest'
import { Movement } from '../src/domain/movement'
import { MovementRelevance, SheetField, classifyMovement } from '../src/domain/movement-rules'

const build = (
  code: number,
  name: string | null,
  complements: Record<string, string> = {},
  degree = 'TST'
): Movement => ({
  code,
  name,
  date: '2026-01-01',
  dateTime: '2026-01-01T00:00:00.000Z',
  degree,
  courtName: null,
  complements,
  occurrences: 1
})

describe('classifyMovement', () => {
  it('redistribuição aparece, mas sem exigir revisão de campos', () => {
    const result = classifyMovement(build(36, 'Redistribuição'))

    expect(result.relevance).toBe(MovementRelevance.MINOR)
    expect(result.review).toEqual([])
  })

  it('recurso de revista (434) é tratado como relevante', () => {
    const result = classifyMovement(build(434, 'Recurso de Revista'))

    expect(result.relevance).toBe(MovementRelevance.RELEVANT)
  })

  it('agravo de instrumento em recurso de revista (petição) é relevante', () => {
    const result = classifyMovement(
      build(85, 'Petição', { tipo_de_peticao: 'Agravo de Instrumento em Recurso de Revista' })
    )

    expect(result.relevance).toBe(MovementRelevance.RELEVANT)
  })

  it('código desconhecido mostra os complementos para ajudar a calibrar', () => {
    const result = classifyMovement(build(99999, 'Algo novo', { motivo: 'teste' }))

    expect(result.relevance).toBe(MovementRelevance.UNKNOWN)
    expect(result.label).toContain('99999')
    expect(result.label).toContain('motivo: teste')
  })

  // Códigos que vieram como UNKNOWN no backtest setembro x outubro/2026
  it('procedência em parte (221) é relevante e aponta provisão e avaliação de perda', () => {
    const result = classifyMovement(build(221, 'Procedência em Parte', {}, 'G1'))

    expect(result.relevance).toBe(MovementRelevance.RELEVANT)
    expect(result.review).toEqual(
      expect.arrayContaining([SheetField.PROVISION, SheetField.LOSS_ASSESSMENT, SheetField.CLAIM_VALUES])
    )
  })

  it('trânsito em julgado (848) aponta decisão final', () => {
    const result = classifyMovement(build(848, 'Trânsito em julgado', {}, 'G1'))

    expect(result.relevance).toBe(MovementRelevance.RELEVANT)
    expect(result.review).toContain(SheetField.FINAL_DECISION)
  })

  it('arquivamento definitivo (246) é relevante', () => {
    const result = classifyMovement(build(246, 'Definitivo', {}, 'G1'))

    expect(result.relevance).toBe(MovementRelevance.RELEVANT)
    expect(result.label).toContain('Arquivamento')
  })

  it('baixa definitiva no 2º grau é retorno à origem, não arquivamento', () => {
    const appeal = classifyMovement(build(22, 'Baixa Definitiva', {}, 'G2'))
    const origin = classifyMovement(build(22, 'Baixa Definitiva', {}, 'G1'))

    expect(appeal.relevance).toBe(MovementRelevance.RELEVANT)
    expect(appeal.label).toContain('retorno à origem')
    expect(appeal.review).toContain(SheetField.EVENTS)
    expect(origin.label).toBe('Baixa definitiva')
  })

  it('recebimento (132) aparece, sem exigir revisão de campos', () => {
    const result = classifyMovement(build(132, 'Recebimento', {}, 'TST'))

    expect(result.relevance).toBe(MovementRelevance.MINOR)
    expect(result.label).toContain('TST')
  })

  it('15238 continua não classificado (vem sem nome)', () => {
    expect(classifyMovement(build(15238, null, {}, 'G1')).relevance).toBe(MovementRelevance.UNKNOWN)
  })
})
