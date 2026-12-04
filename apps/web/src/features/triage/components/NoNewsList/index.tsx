import { formatDate } from '@/shared/utils/format-date'

import type { TriageResultRow } from '../../types/triage.types'

/**
 * "Sem novidade" em lista compacta: são a maioria e não pedem ação,
 * mas a data de atualização do DataJud continua visível em cada linha.
 */
export function NoNewsList({ rows }: { rows: TriageResultRow[] }) {
  return (
    <div className="overflow-hidden rounded-lg ring-1 ring-foreground/10">
      <div className="hidden grid-cols-[1fr_8rem_8rem_8rem] gap-3 bg-muted/50 px-3 py-2 font-medium text-[11px] text-muted-foreground sm:grid">
        <span>Processo</span>
        <span>Fase na planilha</span>
        <span>Último movimento</span>
        <span>DataJud atualizado</span>
      </div>

      <ul className="divide-y">
        {rows.map(({ item, sheetLawsuit }) => (
          <li
            key={item.number}
            className="grid gap-x-3 gap-y-0.5 px-3 py-2 text-xs sm:grid-cols-[1fr_8rem_8rem_8rem] sm:items-center"
          >
            <span className="font-medium tabular-nums">{item.number}</span>
            <span className="text-muted-foreground">
              <span className="sm:hidden">Fase: </span>
              {sheetLawsuit?.phase ?? '-'}
            </span>
            <span className="text-muted-foreground tabular-nums">
              <span className="sm:hidden">Último movimento: </span>
              {formatDate(item.lastMovementDate)}
            </span>
            <span className="text-muted-foreground tabular-nums">
              <span className="sm:hidden">DataJud atualizado: </span>
              {formatDate(item.lastDataJudUpdate)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
