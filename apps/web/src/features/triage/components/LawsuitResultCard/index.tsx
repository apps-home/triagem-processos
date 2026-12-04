import { Alert, AlertDescription } from '@lib/ui/components/alert'
import { Badge } from '@lib/ui/components/badge'
import { Card, CardContent, CardFooter, CardHeader } from '@lib/ui/components/card'
import { cn } from '@lib/ui/lib/utils'
import { MovementRelevance } from '@triagem/core/domain/movement-rules'
import { SquareCheck, TriangleAlert } from 'lucide-react'

import { formatDate } from '@/shared/utils/format-date'

import { type TriageResultRow, TriageStatus } from '../../types/triage.types'
import { STATUS_BADGE_VARIANT, STATUS_LABEL } from '../../utils/triage.utils'

/** Faixa à esquerda: o olho acha primeiro o que exige ação */
const STATUS_ACCENT: Record<TriageStatus, string> = {
  [TriageStatus.ACTION]: 'border-l-primary',
  [TriageStatus.REVIEW]: 'border-l-muted-foreground/40',
  [TriageStatus.NOT_FOUND]: 'border-l-destructive',
  [TriageStatus.NO_NEWS]: 'border-l-border'
}

export function LawsuitResultCard({ row }: { row: TriageResultRow }) {
  const { item, sheetLawsuit } = row

  // Mais recente primeiro: é o que a cliente vai procurar no PJe
  const movements = [...row.movements].reverse()

  const context = [
    sheetLawsuit?.phase,
    sheetLawsuit && `linhas ${sheetLawsuit.firstRow} a ${sheetLawsuit.lastRow}`,
    item.degrees.length > 0 && item.degrees.join(', ')
  ].filter(Boolean)

  return (
    <Card
      size="sm"
      className={cn('break-inside-avoid border-l-4', STATUS_ACCENT[item.status])}
    >
      <CardHeader className="gap-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-sm tabular-nums">{item.number}</span>
          <Badge variant={STATUS_BADGE_VARIANT[item.status]}>
            {STATUS_LABEL[item.status]}
          </Badge>
        </div>

        <p className="text-muted-foreground text-xs">
          {context.length > 0 ? context.join(' · ') : 'Planilha não carregada nesta página'}
        </p>
      </CardHeader>

      <CardContent className="space-y-3">
        {item.possiblyAtHigherCourt && (
          <Alert variant="warning">
            <TriangleAlert />
            <AlertDescription>
              O último movimento do TRT é a remessa ao TST e o DataJud não trouxe
              dados do TST. Conferir direto no TST/PJe.
            </AlertDescription>
          </Alert>
        )}

        {item.status === TriageStatus.NOT_FOUND && (
          <p className="text-xs">
            O DataJud não achou este processo. Conferir no PJe se o número está
            certo ou se o processo está em sigilo.
          </p>
        )}

        {(movements.length > 0 || item.checklist.length > 0) && (
          <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
            <section>
              <h3 className="mb-1.5 font-medium text-muted-foreground text-xs">
                O que aconteceu
              </h3>

              {movements.length > 0 ? (
                <ol className="space-y-1.5">
                  {movements.map((movement) => (
                    <li key={movement.key} className="flex gap-3 text-xs">
                      <span className="w-[4.5rem] shrink-0 text-muted-foreground tabular-nums">
                        {formatDate(movement.date)}
                      </span>
                      <span
                        className={cn(
                          'flex-1',
                          movement.relevance === MovementRelevance.RELEVANT
                            ? 'font-medium'
                            : 'text-muted-foreground',
                          movement.relevance === MovementRelevance.UNKNOWN &&
                            'font-medium text-foreground'
                        )}
                      >
                        {movement.label}
                        {movement.occurrences > 1 ? ` x${movement.occurrences}` : ''}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {movement.degree}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-muted-foreground text-xs">
                  Nenhum movimento além de rotina.
                </p>
              )}
            </section>

            {item.checklist.length > 0 && (
              <section className="rounded-md bg-muted/50 p-3">
                <h3 className="mb-1.5 font-medium text-xs">Revisar na planilha</h3>
                <ul className="space-y-1">
                  {item.checklist.map((field) => (
                    <li key={field} className="flex items-center gap-1.5 text-xs">
                      <SquareCheck className="size-3.5 text-muted-foreground" />
                      {field}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </CardContent>

      <CardFooter className="border-t pt-2 text-[11px] text-muted-foreground">
        DataJud atualizado em {formatDate(item.lastDataJudUpdate)}
        {item.hiddenRoutineCount > 0
          ? ` · ${item.hiddenRoutineCount} movimento(s) de rotina ocultos`
          : ''}
      </CardFooter>
    </Card>
  )
}
