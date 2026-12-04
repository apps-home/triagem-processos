'use client'

import { Alert, AlertDescription } from '@lib/ui/components/alert'
import { Button } from '@lib/ui/components/button'
import { cn } from '@lib/ui/lib/utils'
import { FileSpreadsheet, Inbox, Printer } from 'lucide-react'
import { parseAsStringEnum, useQueryState } from 'nuqs'
import { toast } from 'sonner'

import { EmptyState } from '@/shared/components/EmptyState'
import { getErrorMessage } from '@/shared/utils/api-error'
import { formatDate } from '@/shared/utils/format-date'

import { useExportTriage } from '../../hooks/use-export-triage'
import { type TriageResultRow, TriageStatus } from '../../types/triage.types'
import {
  countByStatus,
  STATUS_DESCRIPTION,
  STATUS_LABEL,
  STATUS_ORDER
} from '../../utils/triage.utils'
import { LawsuitResultCard } from '../LawsuitResultCard'
import { NoNewsList } from '../NoNewsList'

const ALL = 'ALL'

interface TriageResultsProps {
  rows: TriageResultRow[]
  sheetName: string | null
  sinceDate: string
  finishedAt: string | null
  invalidNumbers: string[]
}

export function TriageResults({
  rows,
  sheetName,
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

  const exportTriage = useExportTriage()
  const counts = countByStatus(rows)
  const visibleStatuses = status === ALL ? STATUS_ORDER : [status]

  async function handleExport() {
    try {
      await exportTriage.mutateAsync({
        rows,
        meta: { sheetName, sinceDate, finishedAt, invalidNumbers }
      })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-semibold text-lg">3. Resultado</h2>
          <p className="text-muted-foreground text-xs">
            Movimentos a partir de {formatDate(sinceDate)} · consulta concluída em{' '}
            {finishedAt ? new Date(finishedAt).toLocaleString('pt-BR') : '-'}
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row" data-print="hide">
          <Button onClick={handleExport} disabled={exportTriage.isPending}>
            <FileSpreadsheet data-icon="inline-start" />
            {exportTriage.isPending ? 'Gerando...' : 'Baixar planilha'}
          </Button>
          <Button variant="outline" onClick={() => window.print()}>
            <Printer data-icon="inline-start" />
            Imprimir
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-print="hide">
        {STATUS_ORDER.map((value) => {
          const active = status === value

          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => setStatus(active ? ALL : value)}
              className={cn(
                'rounded-lg p-3 text-left ring-1 ring-foreground/10 transition-colors hover:bg-muted/50',
                active && 'bg-muted ring-2 ring-primary'
              )}
            >
              <span className="block text-muted-foreground text-xs">
                {STATUS_LABEL[value]}
              </span>
              <span className="font-semibold text-2xl tabular-nums">{counts[value]}</span>
            </button>
          )
        })}
      </div>

      <Alert>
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
        <div className="flex items-center justify-between gap-2" data-print="hide">
          <p className="text-muted-foreground text-xs">
            Mostrando só "{STATUS_LABEL[status]}".
          </p>
          <Button variant="ghost" size="sm" onClick={() => setStatus(ALL)}>
            Mostrar todos
          </Button>
        </div>
      )}

      {visibleStatuses.map((value) => {
        const group = rows.filter((row) => row.item.status === value)

        if (group.length === 0 && status === ALL) return null

        return (
          <section key={value} className="space-y-3">
            <div>
              <h3 className="font-semibold text-sm">
                {STATUS_LABEL[value]} ({group.length})
              </h3>
              <p className="text-muted-foreground text-xs">{STATUS_DESCRIPTION[value]}</p>
            </div>

            {group.length === 0 ? (
              <EmptyState icon={Inbox} title="Nenhum processo com este status" />
            ) : value === TriageStatus.NO_NEWS ? (
              <NoNewsList rows={group} />
            ) : (
              <div className="grid gap-3">
                {group.map((row) => (
                  <LawsuitResultCard key={row.item.number} row={row} />
                ))}
              </div>
            )}
          </section>
        )
      })}
    </section>
  )
}
