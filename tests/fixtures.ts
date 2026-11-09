import { RawLawsuitRecord, RawMovement } from '../src/domain/movement'

const araras = { codigo: '18784', nome: 'Vara do Trabalho de Araras' }

const movement = (
  codigo: number,
  dataHora: string,
  nome?: string,
  complementos: [string, string][] = []
): RawMovement => ({
  codigo,
  dataHora,
  ...(nome ? { nome } : {}),
  ...(complementos.length > 0
    ? {
        complementosTabelados: complementos.map(([descricao, valor], index) => ({
          codigo: index + 1,
          descricao,
          valor: index + 1,
          nome: valor
        }))
      }
    : {}),
  orgaoJulgador: araras
})

// Trecho do retorno real do DataJud (TRT-15) de um processo que terminou em acordo em set/2026.
// Troque o número por um fictício (com dígito verificador válido) antes de subir para repositório compartilhado.
export const settlementNumber = '0010393-90.2026.5.15.0046'

export const settlementRecord: RawLawsuitRecord = {
  grau: 'G1',
  numeroProcesso: '00103939020265150046',
  dataAjuizamento: '20260310105153',
  // O topo do registro veio com "CCP Limeira", mas o processo corre na Vara de Araras
  orgaoJulgador: { codigo: 88171, nome: 'CCP LIMEIRA - Centro de Conciliação Pré Processual' },
  dataHoraUltimaAtualizacao: '2026-10-06T04:20:18.845000Z',
  movimentos: [
    movement(26, '2026-03-10T10:51:53.000Z', 'Distribuição', [['tipo_de_distribuicao_redistribuicao', 'sorteio']]),
    movement(85, '2026-03-19T10:37:16.000Z', 'Petição', [['tipo_de_peticao', 'Petição (outras)']]),
    movement(60, '2026-03-25T11:43:45.000Z', 'Expedição de documento'),
    movement(60, '2026-03-25T11:43:45.000Z', 'Expedição de documento'),
    movement(1061, '2026-03-26T05:23:54.000Z', 'Disponibilização no Diário da Justiça Eletrônico'),
    movement(85, '2026-04-07T21:08:22.000Z', 'Petição', [['tipo_de_peticao', 'Contestação']]),
    movement(12749, '2026-09-24T13:28:29.000Z', 'de Instrução', [
      ['situacao_da_audiencia', 'realizada'],
      ['dirigida_por', 'Juiz(a)']
    ]),
    movement(787, '2026-09-24T13:28:29.000Z', 'Gratuidade da Justiça'),
    movement(123, '2026-09-24T14:54:32.000Z', 'Remessa', [['motivo_da_remessa', 'outros motivos']]),
    movement(85, '2026-09-30T20:43:59.000Z', 'Petição', [['tipo_de_peticao', 'Petição (outras)']]),
    // No retorno real, estes vêm no fim da lista, fora da ordem cronológica
    movement(14736, '2026-03-10T10:51:54.000Z', 'Inclusão no Juízo 100% Digital'),
    movement(466, '2026-09-24T13:28:29.000Z', 'Homologação de Transação'),
    movement(11384, '2026-09-24T14:54:43.000Z', 'Liquidação iniciada'),
    // Movimento sem nome: nunca pode ser tratado como ruído
    movement(15238, '2026-09-28T14:25:56.000Z')
  ]
}

// Processo em recurso de revista: o último movimento do TRT-15 é a remessa ao TST (mar/2025)
export const appealNumber = '0010818-59.2022.5.15.0046'

export const appealRecord: RawLawsuitRecord = {
  grau: 'G2',
  numeroProcesso: '00108185920225150046',
  dataHoraUltimaAtualizacao: '2026-08-17T00:22:27.456000Z',
  movimentos: [
    movement(85, '2024-08-12T11:43:16.000Z', 'Petição', [['tipo_de_peticao', 'Recurso de Revista']]),
    movement(431, '2025-02-18T21:36:22.000Z', 'Recurso de revista'),
    movement(1051, '2025-03-08T00:04:17.000Z', 'Decurso de Prazo'),
    movement(123, '2025-03-10T15:16:29.000Z', 'Remessa', [['motivo_da_remessa', 'em grau de recurso']])
  ]
}
