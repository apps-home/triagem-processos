import { Movement } from './movement'

/** Colunas da planilha da cliente que o movimento pode obrigar a revisar */
export enum SheetField {
  PHASE = 'Fase processual',
  EVENTS = 'Principais eventos',
  FINAL_DECISION = 'Decisão final',
  LOSS_ASSESSMENT = 'Avaliação de perda',
  CLAIM_VALUES = 'Valores dos pedidos',
  PROVISION = 'Valor da provisão',
  EXPENSES = 'Despesas',
  DEPOSITS = 'Depósitos',
  SUMMARY = 'Resumo do processo'
}

export enum MovementRelevance {
  /** Rotina (expedição, publicação, decurso de prazo...). Fica oculto, mas é contado. */
  NOISE = 'NOISE',
  /** Aparece no relatório, mas não indica revisão de campos específicos */
  MINOR = 'MINOR',
  /** Exige revisar campos da planilha */
  RELEVANT = 'RELEVANT',
  /** Código fora da tabela: SEMPRE aparece, nunca é tratado como ruído */
  UNKNOWN = 'UNKNOWN'
}

export interface MovementClassification {
  relevance: MovementRelevance
  label: string
  review: SheetField[]
}

const {
  PHASE,
  EVENTS,
  FINAL_DECISION,
  LOSS_ASSESSMENT,
  CLAIM_VALUES,
  PROVISION,
  EXPENSES,
  SUMMARY
} = SheetField

/**
 * Códigos observados nos retornos reais do TRT-15 (processo em recurso e processo com acordo).
 * A tabela é um ponto de partida: calibrar com o backtest (aba do mês anterior x mês atual)
 * e com as Tabelas Processuais Unificadas do CNJ. Código novo aparece como UNKNOWN até ser classificado.
 */
const NOISE_CODES = new Set([
  51, // Conclusão
  60, // Expedição de documento
  92, // Publicação
  1051, // Decurso de Prazo
  1061, // Disponibilização no Diário da Justiça Eletrônico
  11010, // Mero expediente
  14736, // Inclusão no Juízo 100% Digital
  15101 // Conclusão
])

const APPEAL_PETITION = /^(recurso|agravo|embargos)/i
const DEFENSE_PETITION = /^contesta/i

const relevant = (label: string, review: SheetField[]): MovementClassification => ({
  relevance: MovementRelevance.RELEVANT,
  label,
  review
})

const minor = (label: string): MovementClassification => ({
  relevance: MovementRelevance.MINOR,
  label,
  review: []
})

export function classifyMovement(movement: Movement): MovementClassification {
  const { code, complements } = movement

  if (NOISE_CODES.has(code)) {
    return {
      relevance: MovementRelevance.NOISE,
      label: movement.name ?? `Movimento ${code}`,
      review: []
    }
  }

  switch (code) {
    case 26:
      return relevant('Distribuição', [PHASE, EVENTS])

    case 85: {
      const type = complements['tipo_de_peticao'] ?? ''

      if (APPEAL_PETITION.test(type)) {
        return relevant(`Petição: ${type}`, [PHASE, EVENTS, SUMMARY])
      }

      if (DEFENSE_PETITION.test(type)) {
        return relevant(`Petição: ${type}`, [EVENTS, SUMMARY])
      }

      // O DataJud não informa o conteúdo ("Petição (outras)"): precisa conferir no PJe
      return minor(type ? `Petição: ${type} (conteúdo não disponível)` : 'Petição')
    }

    case 106:
    case 985:
      return minor('Mandado')

    case 123: {
      const reason = complements['motivo_da_remessa'] ?? ''

      if (/recurso/i.test(reason)) {
        return relevant('Remessa em grau de recurso', [PHASE, EVENTS])
      }

      return minor(`Remessa${reason ? ` (${reason})` : ''}`)
    }

    case 220:
      return relevant('Sentença: improcedência', [
        PHASE,
        EVENTS,
        LOSS_ASSESSMENT,
        CLAIM_VALUES,
        PROVISION,
        SUMMARY
      ])

    case 239:
      // Favorável ou desfavorável depende de quem recorreu: não dá para deduzir do movimento
      return relevant('Acórdão: não-provimento', [
        PHASE,
        EVENTS,
        FINAL_DECISION,
        PROVISION,
        SUMMARY
      ])

    case 36:
      return minor('Redistribuição')

    case 431:
    case 434:
      // 434 apareceu no 2º grau logo antes de um agravo de instrumento em recurso de revista.
      // Significado exato ainda não confirmado: tratado como relevante até calibrar.
      return relevant(`Recurso de revista (código ${code})`, [PHASE, EVENTS, SUMMARY])

    case 466:
      return relevant('Homologação de transação (acordo)', [
        PHASE,
        EXPENSES,
        PROVISION,
        LOSS_ASSESSMENT,
        SUMMARY
      ])

    case 787:
      return minor('Gratuidade da Justiça')

    case 11384:
      return relevant('Liquidação iniciada', [PHASE, CLAIM_VALUES, PROVISION, SUMMARY])

    case 12747:
    case 12749: {
      const kind = code === 12747 ? 'Audiência Inicial' : 'Audiência de Instrução'
      const status = complements['situacao_da_audiencia']

      if (status === 'realizada') return relevant(`${kind} realizada`, [EVENTS, SUMMARY])

      if (status === 'designada') return relevant(`${kind} designada`, [SUMMARY])

      return minor(`${kind}${status ? ` (${status})` : ''}`)
    }

    default: {
      const details = Object.entries(complements)
        .map(([key, value]) => `${key}: ${value}`)
        .join('; ')

      return {
        relevance: MovementRelevance.UNKNOWN,
        label: `${movement.name ?? 'Movimento sem nome'} (código ${code}, não classificado${details ? `; ${details}` : ''})`,
        review: []
      }
    }
  }
}
