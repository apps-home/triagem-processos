import { Alert, AlertDescription } from '@lib/ui/components/alert'
import { Badge } from '@lib/ui/components/badge'
import { Card, CardContent, CardHeader } from '@lib/ui/components/card'
import { cn } from '@lib/ui/lib/utils'
import { TriangleAlert } from 'lucide-react'

import { formatDate } from '@/shared/utils/format-date'

import type { TriageResultRow } from '../../types/triage.types'
import {
  isUnclassified,
  STATUS_BADGE_VARIANT,
  STATUS_LABEL
} from '../../utils/triage.utils'

export function LawsuitResultCard({ row }: { row: TriageResultRow }) {
  const { item, sheetLawsuit, movements } = row

  return (
    <Card size="sm" className="break-inside-avoid">
      <CardHeader className="gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-sm tabular-nums">{item.number}</span>
          <Badge variant={STATUS_BADGE_VARIANT[item.status]}>
            {STATUS_LABEL[item.status]}
          </Badge>
        </div>

        <p className="text-muted-foreground text-xs">
          {sheetLawsuit
            ? `Fase na planilha: ${sheetLawsuit.phase ?? '-'} · linhas ${sheetLawsuit.firstRow} a ${sheetLawsuit.lastRow}`
            : 'Planilha não carregada nesta página'}
          {item.courtName ? ` · ${item.courtName}` : ''}
          {item.degrees.length > 0 ? ` · graus: ${item.degrees.join(', ')}` : ''}
        </p>
      </CardHeader>

      <CardContent className="space-y-3 text-xs">
        {item.possiblyAtHigherCourt && (
          <Alert variant="warning">
            <TriangleAlert />
            <AlertDescription>
              O último movimento do TRT é a remessa ao TST e o DataJud não trouxe
              dados do TST. Conferir direto no TST/PJe.
            </AlertDescription>
          </Alert>
        )}

        {item.checklist.length > 0 && (
          <div>
            <p className="font-medium">Colunas a revisar</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {item.checklist.map((field) => (
                <Badge key={field} variant="secondary">
                  {field}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {movements.length > 0 && (
          <ul className="space-y-1">
            {movements.map((movement) => (
              <li key={movement.key} className="flex gap-2">
                <span className="w-20 shrink-0 text-muted-foreground tabular-nums">
                  {formatDate(movement.date)}
                </span>
                <span className="w-10 shrink-0 text-muted-foreground">
                  {movement.degree}
                </span>
                <span className={cn(isUnclassified(movement) && 'font-medium')}>
                  {movement.label}
                  {movement.occurrences > 1 ? ` x${movement.occurrences}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="text-muted-foreground">
          Último movimento no DataJud: {formatDate(item.lastMovementDate)} ·
          registro do DataJud atualizado em {formatDate(item.lastDataJudUpdate)}
          {item.hiddenRoutineCount > 0
            ? ` · ${item.hiddenRoutineCount} movimento(s) de rotina ocultos`
            : ''}
        </p>
      </CardContent>
    </Card>
  )
}
