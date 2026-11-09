import { describe, expect, it } from 'vitest'
import { Movement } from '../src/domain/movement'
import { MovementRelevance, classifyMovement } from '../src/domain/movement-rules'

const build = (
  code: number,
  name: string | null,
  complements: Record<string, string> = {}
): Movement => ({
  code,
  name,
  date: '2026-01-01',
  dateTime: '2026-01-01T00:00:00.000Z',
  degree: 'TST',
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
})
