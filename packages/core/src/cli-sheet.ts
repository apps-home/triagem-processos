import './load-env'

import { writeFileSync } from 'node:fs'
import { ExcelLawsuitSheetReader } from './infra/excel-lawsuit-sheet-reader'
import { DataJudGateway } from './infra/datajud.gateway'
import { FileLawsuitRecordCache } from './infra/file-lawsuit-record.cache'
import { formatTriageItem } from './print-report'
import {
  BacktestCategory,
  BacktestItem,
  BacktestMonthUseCase
} from './use-cases/BacktestMonth.useCase'
import { TriageLawsuitsUseCase } from './use-cases/TriageLawsuits.useCase'

// Uso (o .xlsx é só lido; nada é gravado nele):
//   npm run triage:sheet -- relatorio.xlsx --sheet "Outubro - 2026"
//   npm run backtest -- relatorio.xlsx --previous "Setembro - 2026" --current "Outubro - 2026" [--json saida.json]
// --cache <pasta> guarda as respostas do DataJud para retomar após 429/504 (validade: DATAJUD_CACHE_MAX_AGE_HOURS, padrão 24)

const CATEGORY_TITLES: Record<BacktestCategory, string> = {
  [BacktestCategory.UPDATED_WITHOUT_SIGNAL]:
    'ATUALIZADOS SEM SINAL (a cliente mexeu e a ferramenta não sinalizou: calibrar)',
  [BacktestCategory.UPDATED_WITH_SIGNAL]: 'ATUALIZADOS COM SINAL',
  [BacktestCategory.SIGNAL_WITHOUT_UPDATE]:
    'SINAL SEM ATUALIZAÇÃO (a ferramenta sinalizou e a cliente não mexeu)',
  [BacktestCategory.UPDATE_DATE_ONLY]:
    'SÓ A DATA DE ATUALIZAÇÃO (J) MUDOU (conferido pela cliente; ver status do DataJud)',
  [BacktestCategory.NEW_LAWSUIT]: 'PROCESSOS NOVOS NA ABA',
  [BacktestCategory.QUIET]: 'SEM ATUALIZAÇÃO E SEM SINAL'
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name)

  return index >= 0 ? args[index + 1] : undefined
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

const DEFAULT_CACHE_MAX_AGE_HOURS = 24

function buildGateway(args: string[]): DataJudGateway {
  const apiKey = process.env.DATAJUD_API_KEY

  if (!apiKey) fail('Defina DATAJUD_API_KEY (chave pública da wiki do DataJud).')

  const cacheDirectory = option(args, '--cache')
  const cacheMaxAgeHours =
    Number(process.env.DATAJUD_CACHE_MAX_AGE_HOURS) || DEFAULT_CACHE_MAX_AGE_HOURS

  const cache = cacheDirectory
    ? new FileLawsuitRecordCache({
        directory: cacheDirectory,
        maxAgeMs: cacheMaxAgeHours * 60 * 60 * 1000
      })
    : undefined

  return new DataJudGateway({
    apiKey,
    batchSize: Number(process.env.DATAJUD_BATCH_SIZE) || undefined,
    superiorCourtBatchSize: Number(process.env.DATAJUD_TST_BATCH_SIZE) || undefined,
    concurrency: Number(process.env.DATAJUD_CONCURRENCY) || undefined,
    maxAttempts: Number(process.env.DATAJUD_MAX_ATTEMPTS) || undefined,
    pauseBetweenBatchesMs: Number(process.env.DATAJUD_PAUSE_MS) || undefined,
    cache,
    onCacheHit: ({ index, count }) =>
      console.error(`  ${index}: ${count} processo(s) do cache (consultados há menos de ${cacheMaxAgeHours} h)`),
    onRetry: ({ index, attempt, reason, waitMs }) =>
      console.error(
        `  ${index}: ${reason} (tentativa ${attempt}); nova tentativa em ${Math.round(waitMs / 1000)} s...`
      )
  })
}

function formatBacktestItem(item: BacktestItem): string[] {
  const { change } = item
  const lines: string[] = []

  const sheetSummary = change.isNew
    ? 'processo NOVO na aba'
    : [
        change.changedColumns.length > 0
          ? `colunas alteradas: ${change.changedColumns.join(', ')}`
          : 'nenhuma coluna de conteúdo alterada',
        change.updateDateChanged ? 'data de atualização (J) mudou' : null
      ]
        .filter(Boolean)
        .join(' | ')

  lines.push(`● ${item.rawNumber}  fase: ${item.phase ?? '-'}`)
  lines.push(`  planilha: ${sheetSummary}`)

  if (item.onlyUpdateDateChanged) {
    lines.push('  (só a coluna J mudou: não prova que o processo mudou)')
  }

  if (change.redColumns.length > 0) {
    lines.push(`  em vermelho: ${change.redColumns.join(', ')}`)
  }

  if (item.triage) {
    lines.push(...formatTriageItem(item.triage, '  '))
  } else {
    lines.push('  INVÁLIDO (formato ou dígito verificador): não consultado')
  }

  return lines
}

async function runTriage(file: string, args: string[]) {
  const sheetName = option(args, '--sheet') ?? fail('Informe --sheet "Nome da aba"')
  const reader = new ExcelLawsuitSheetReader(file)
  const sheetResult = await reader.read(sheetName)

  if (sheetResult.isLeft()) fail(`ERRO: ${sheetResult.value.message}`)

  const sheet = sheetResult.value

  console.log(`Aba "${sheet.sheetName}": ${sheet.lawsuits.length} processos, data-base ${sheet.baseDate}\n`)

  const useCase = new TriageLawsuitsUseCase(buildGateway(args))
  const result = await useCase.execute({
    lawsuits: sheet.lawsuits.map((lawsuit) => ({
      number: lawsuit.rawNumber,
      sinceDate: sheet.baseDate
    }))
  })

  if (result.isLeft()) fail(`ERRO: ${result.value.message}`)

  for (const number of result.value.invalidNumbers) {
    console.log(`INVÁLIDO  ${number} (formato ou dígito verificador)\n`)
  }

  for (const item of result.value.items) {
    console.log([...formatTriageItem(item), ''].join('\n'))
  }
}

async function runBacktest(file: string, args: string[]) {
  const previousSheet = option(args, '--previous') ?? fail('Informe --previous "Aba anterior"')
  const currentSheet = option(args, '--current') ?? fail('Informe --current "Aba atual"')
  const jsonPath = option(args, '--json')

  const useCase = new BacktestMonthUseCase(new ExcelLawsuitSheetReader(file), buildGateway(args))

  console.error('Consultando o DataJud (pode levar alguns minutos)...')

  const result = await useCase.execute({ previousSheet, currentSheet })

  if (result.isLeft()) fail(`ERRO: ${result.value.message}`)

  const report = result.value

  if (jsonPath) writeFileSync(jsonPath, JSON.stringify(report, null, 2))

  console.log(`Backtest "${report.previousSheet}" × "${report.currentSheet}"`)
  console.log(`Janela de movimentos: ${report.sinceDate} a ${report.untilDate} (datas-base das abas)\n`)

  for (const category of Object.keys(CATEGORY_TITLES) as BacktestCategory[]) {
    const items = report.items.filter((item) => item.category === category)

    console.log(`=== ${CATEGORY_TITLES[category]}: ${items.length}\n`)

    for (const item of items) {
      console.log([...formatBacktestItem(item), ''].join('\n'))
    }
  }

  if (report.removedNumbers.length > 0) {
    console.log(`=== SAÍRAM DA ABA (arquivados?): ${report.removedNumbers.join(', ')}\n`)
  }

  if (report.invalidNumbers.length > 0) {
    console.log(`=== NÚMEROS INVÁLIDOS: ${report.invalidNumbers.join(', ')}\n`)
  }
}

async function main() {
  const [command, file, ...args] = process.argv.slice(2)

  if (!file) fail('Uso: cli-sheet.ts <triage|backtest> arquivo.xlsx [opções]')

  if (command === 'triage') return runTriage(file, args)

  if (command === 'backtest') return runBacktest(file, args)

  fail(`Comando desconhecido: ${command}`)
}

main()
