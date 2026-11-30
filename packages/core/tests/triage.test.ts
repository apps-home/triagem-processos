import { describe, expect, it } from 'vitest'
import { LawsuitNumber } from '../src/domain/lawsuit-number'
import { normalizeMovements } from '../src/domain/movement'
import { SheetField } from '../src/domain/movement-rules'
import { TriageStatus, triageLawsuit } from '../src/domain/triage'
import { appealNumber, appealRecord, settlementNumber, settlementRecord } from './fixtures'

const number = LawsuitNumber.parse(settlementNumber)!

describe('normalizeMovements', () => {
  const movements = normalizeMovements([settlementRecord])

  it('ordena por data mesmo quando o DataJud manda fora de ordem', () => {
    const dates = movements.map((movement) => movement.dateTime)

    expect(dates).toEqual([...dates].sort())
    expect(movements[0]?.code).toBe(26)
  })

  it('junta movimentos idênticos e conta as ocorrências', () => {
    const dispatch = movements.find((movement) => movement.code === 60)

    expect(dispatch?.occurrences).toBe(2)
  })

  it('mantém a data como veio, sem converter fuso', () => {
    const publication = movements.find((movement) => movement.code === 1061)

    expect(publication?.date).toBe('2026-03-26')
  })
})

describe('triageLawsuit', () => {
  it('marca ACTION e monta o checklist do acordo (caso real de outubro)', () => {
    const item = triageLawsuit({ number, sinceDate: '2026-09-20', records: [settlementRecord] })

    expect(item.status).toBe(TriageStatus.ACTION)
    expect(item.movements.map((movement) => movement.label)).toContain(
      'Homologação de transação (acordo)'
    )
    expect(item.checklist).toEqual(
      expect.arrayContaining([
        SheetField.PHASE,
        SheetField.EXPENSES,
        SheetField.PROVISION,
        SheetField.LOSS_ASSESSMENT,
        SheetField.SUMMARY
      ])
    )
  })

  it('nunca esconde movimento sem nome ou fora da tabela', () => {
    const item = triageLawsuit({ number, sinceDate: '2026-09-20', records: [settlementRecord] })
    const unknown = item.movements.find((movement) => movement.code === 15238)

    expect(unknown?.label).toContain('não classificado')
  })

  it('esconde rotina, mas conta quantos movimentos foram ocultados', () => {
    const item = triageLawsuit({ number, sinceDate: '2026-03-01', records: [settlementRecord] })

    expect(item.movements.some((movement) => movement.code === 60)).toBe(false)
    expect(item.hiddenRoutineCount).toBeGreaterThan(0)
  })

  it('devolve NO_NEWS quando só houve movimento antes da data de corte', () => {
    const item = triageLawsuit({ number, sinceDate: '2026-10-01', records: [settlementRecord] })

    expect(item.status).toBe(TriageStatus.NO_NEWS)
    expect(item.movements).toHaveLength(0)
    expect(item.lastMovementDate).toBe('2026-09-30')
  })

  it('inclui movimentos da própria data de corte (REVIEW por petição sem conteúdo)', () => {
    const item = triageLawsuit({ number, sinceDate: '2026-09-30', records: [settlementRecord] })

    expect(item.status).toBe(TriageStatus.REVIEW)
  })

  it('usa a vara do movimento de distribuição, não o órgão do topo do registro', () => {
    const item = triageLawsuit({ number, sinceDate: '2026-09-20', records: [settlementRecord] })

    expect(item.courtName).toBe('Vara do Trabalho de Araras')
  })

  it('não diz "sem novidade" quando o processo subiu ao TST e não há dados do TST', () => {
    const item = triageLawsuit({
      number: LawsuitNumber.parse(appealNumber)!,
      sinceDate: '2026-10-20',
      records: [appealRecord]
    })

    expect(item.possiblyAtHigherCourt).toBe(true)
    expect(item.status).toBe(TriageStatus.REVIEW)
  })

  it('com registro do TST, não levanta o alerta de tribunal superior', () => {
    const item = triageLawsuit({
      number: LawsuitNumber.parse(appealNumber)!,
      sinceDate: '2026-10-20',
      records: [appealRecord, { ...appealRecord, grau: 'TST', movimentos: [] }]
    })

    expect(item.possiblyAtHigherCourt).toBe(false)
    expect(item.status).toBe(TriageStatus.NO_NEWS)
  })

  it('NOT_FOUND quando a fonte não devolve registros (nunca "sem novidade")', () => {
    const item = triageLawsuit({ number, sinceDate: '2026-09-20', records: [] })

    expect(item.status).toBe(TriageStatus.NOT_FOUND)
  })

  it('expõe a data de atualização do registro no DataJud', () => {
    const item = triageLawsuit({ number, sinceDate: '2026-09-20', records: [settlementRecord] })

    expect(item.lastDataJudUpdate).toBe('2026-10-06T04:20:18.845000Z')
  })
})
