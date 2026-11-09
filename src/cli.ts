import { DataJudGateway } from './infra/datajud.gateway'
import { TriageLawsuitsUseCase } from './use-cases/TriageLawsuits.useCase'

// Uso: DATAJUD_API_KEY=... npm run triage -- 0010393-90.2026.5.15.0046:2026-10-01 [outro:AAAA-MM-DD ...]
async function main() {
  const apiKey = process.env.DATAJUD_API_KEY

  if (!apiKey) {
    console.error('Defina DATAJUD_API_KEY (chave pública da wiki do DataJud).')
    process.exit(1)
  }

  const lawsuits = process.argv.slice(2).map((argument) => {
    const [number, sinceDate] = argument.split(':')

    return { number: number ?? '', sinceDate: sinceDate ?? '' }
  })

  if (lawsuits.length === 0) {
    console.error('Informe pelo menos um NUMERO:AAAA-MM-DD')
    process.exit(1)
  }

  const gateway = new DataJudGateway({
    apiKey,
    // Para diagnosticar: DATAJUD_BATCH_SIZE=1 DATAJUD_CONCURRENCY=1
    batchSize: Number(process.env.DATAJUD_BATCH_SIZE) || undefined,
    concurrency: Number(process.env.DATAJUD_CONCURRENCY) || undefined,
    onRetry: ({ index, attempt, reason, waitMs }) =>
      console.error(
        `  ${index}: ${reason} (tentativa ${attempt}); nova tentativa em ${Math.round(waitMs / 1000)} s...`
      )
  })

  const useCase = new TriageLawsuitsUseCase(gateway)
  const result = await useCase.execute({ lawsuits })

  if (result.isLeft()) {
    console.error(`ERRO: ${result.value.message}`)
    process.exit(1)
  }

  const { items, invalidNumbers } = result.value

  for (const number of invalidNumbers) {
    console.log(`INVÁLIDO  ${number} (formato ou dígito verificador)\n`)
  }

  for (const item of items) {
    console.log(`${item.status.padEnd(9)} ${item.number}  (desde ${item.sinceDate})`)
    console.log(`  vara: ${item.courtName ?? '-'} | graus: ${item.degrees.join(', ') || '-'}`)
    console.log(
      `  último movimento: ${item.lastMovementDate ?? '-'} | registro DataJud atualizado em: ${item.lastDataJudUpdate ?? '-'}`
    )

    if (item.possiblyAtHigherCourt) {
      console.log(
        '  ATENÇÃO: o último movimento é a remessa ao TST e o DataJud não trouxe dados do TST; conferir no TST/PJe'
      )
    }

    for (const movement of item.movements) {
      const repeated = movement.occurrences > 1 ? ` x${movement.occurrences}` : ''

      console.log(
        `  - ${movement.date} [${movement.degree}] ${movement.label}${repeated} (${movement.relevance})`
      )
    }

    if (item.checklist.length > 0) {
      console.log(`  revisar: ${item.checklist.join(', ')}`)
    }

    if (item.hiddenRoutineCount > 0) {
      console.log(`  (${item.hiddenRoutineCount} movimentos de rotina ocultos)`)
    }

    console.log()
  }
}

main()
