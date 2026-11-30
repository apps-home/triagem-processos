'use client'

import { Alert, AlertDescription, AlertTitle } from '@lib/ui/components/alert'
import { Button } from '@lib/ui/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@lib/ui/components/card'
import { RotateCcw } from 'lucide-react'

import { ProgressBar } from '@/shared/components/ProgressBar'

import {
  TriageJobStage,
  TriageJobStatus,
  type TriageJobView
} from '../../types/triage.types'

const STAGE_LABEL: Record<TriageJobStage, string> = {
  [TriageJobStage.REGIONAL]: 'TRT (1º e 2º grau)',
  [TriageJobStage.SUPERIOR]: 'TST (processos em recurso)'
}

interface TriageProgressCardProps {
  job: TriageJobView
  onRetry: () => void
  canRetry: boolean
  isRetrying: boolean
}

export function TriageProgressCard({
  job,
  onRetry,
  canRetry,
  isRetrying
}: TriageProgressCardProps) {
  if (job.status === TriageJobStatus.FAILED) {
    return (
      <Alert variant="destructive" data-print="hide">
        <AlertTitle>A consulta não terminou e nenhum resultado foi gerado</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{job.error}</p>
          <p>
            Resultado parcial nunca é mostrado, para não parecer "sem novidade".
            Ao tentar de novo, os lotes que já voltaram não são consultados outra vez.
          </p>
          {canRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry} disabled={isRetrying}>
              <RotateCcw data-icon="inline-start" />
              {isRetrying ? 'Enviando...' : 'Tentar de novo'}
            </Button>
          ) : (
            <p>Escolha o arquivo de novo para tentar outra vez.</p>
          )}
        </AlertDescription>
      </Alert>
    )
  }

  const { stage, done, total } = job.progress
  const percent = total > 0 ? Math.round((done / total) * 100) : null

  return (
    <Card data-print="hide">
      <CardHeader>
        <CardTitle>Consultando o DataJud</CardTitle>
        <CardDescription>
          {job.lawsuitCount} processos. O DataJud é lento e limita o volume de
          consultas: costuma levar de 5 a 20 minutos. Pode deixar esta página
          aberta; recarregar não perde a consulta.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3">
        <ProgressBar value={percent} label="Andamento da consulta" />

        <p className="text-muted-foreground text-xs">
          {stage
            ? `${STAGE_LABEL[stage]}: ${done} de ${total} lotes`
            : 'Preparando a consulta...'}
        </p>

        {job.notice && (
          <Alert variant="warning">
            <AlertDescription>{job.notice}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  )
}
