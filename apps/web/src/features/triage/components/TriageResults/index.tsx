'use client'

import { Alert, AlertDescription } from '@lib/ui/components/alert'
import { Button } from '@lib/ui/components/button'
import { FilterSelect } from '@lib/ui/components/FilterSelect'
import { Inbox, Printer } from 'lucide-react'
import { parseAsStringEnum, useQueryState } from 'nuqs'

import { EmptyState } from '@/shared/components/EmptyState'
import { formatDate } from '@/shared/utils/format-date'

import { type TriageResultRow, TriageStatus } from '../../types/triage.types'
import {
  countByStatus,
  STATUS_DESCRIPTION,
  STATUS_LABEL,
  STATUS_ORDER
} from '../../utils/triage.utils'
import { LawsuitResultCard } from '../LawsuitResultCard'

const ALL = 'ALL'

interface TriageResultsProps {
  rows: TriageResultRow[]
  sinceDate: string
  finishedAt: string | null
  invalidNumbers: string[]
}

export function TriageResults({
  rows,
  sinceDate,
  finishedAt,
  invalidNumbers
}: TriageResultsProps) {
  const [status, setStatus] = useQueryState(
    'status',
    parseAsStringEnum<TriageStatus | typeof ALL>([
      ALL,
      ...Object.values(TriageStatus)
    ]).withDefault(ALL)
  )

  const counts = countByStatus(rows)
  const visible = status === ALL ? rows : rows.filter((row) => row.item.status === status)

  const options = [
    { value: ALL, label: `Todos (${rows.length})` },
    ...STATUS_ORDER.map((value) => ({
      value,
      label: `${STATUS_LABEL[value]} (${counts[value]})`
    }))
  ]

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold text-lg">3. Resultado</h2>
          <p className="text-muted-foreground text-xs">
            Movimentos a partir de {formatDate(sinceDate)} · consulta concluída em{' '}
            {finishedAt ? new Date(finishedAt).toLocaleString('pt-BR') : '-'}
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row" data-print="hide">
          <FilterSelect
            value={status}
            onChange={(value) => setStatus(value as TriageStatus | typeof ALL)}
            options={options}
          />
          <Button variant="outline" onClick={() => window.print()}>
            <Printer data-icon="inline-start" />
            Imprimir
          </Button>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STATUS_ORDER.map((value) => (
          <div key={value} className="rounded-md border p-3">
            <dt className="text-muted-foreground text-xs">{STATUS_LABEL[value]}</dt>
            <dd className="font-semibold text-xl tabular-nums">{counts[value]}</dd>
          </div>
        ))}
      </dl>

      <Alert variant="default">
        <AlertDescription>
          A ferramenta só aponta onde olhar. Valores, provisão, avaliação de perda,
          fase e resultado são sempre conferidos e decididos por você.
        </AlertDescription>
      </Alert>

      {invalidNumbers.length > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            Não consultados (formato ou dígito verificador inválido):{' '}
            {invalidNumbers.join(', ')}
          </AlertDescription>
        </Alert>
      )}

      {status !== ALL && (
        <p className="text-muted-foreground text-xs">{STATUS_DESCRIPTION[status]}</p>
      )}

      {visible.length === 0 ? (
        <EmptyState icon={Inbox} title="Nenhum processo neste filtro" />
      ) : (
        <div className="grid gap-3">
          {visible.map((row) => (
            <LawsuitResultCard key={row.item.number} row={row} />
          ))}
        </div>
      )}
    </section>
  )
}
