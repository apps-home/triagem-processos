'use client'

import { Alert, AlertDescription, AlertTitle } from '@lib/ui/components/alert'
import { Button } from '@lib/ui/components/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle
} from '@lib/ui/components/card'
import { Send } from 'lucide-react'

import { formatDate } from '@/shared/utils/format-date'

import type { TriageSubmission } from '../../types/triage.types'

interface SubmissionPreviewCardProps {
  submission: TriageSubmission
  onSubmit: () => void
  isSubmitting: boolean
  disabled?: boolean
}

export function SubmissionPreviewCard({
  submission,
  onSubmit,
  isSubmitting,
  disabled
}: SubmissionPreviewCardProps) {
  const { sinceDate, numbers, invalidNumbers } = submission

  return (
    <Card data-print="hide">
      <CardHeader>
        <CardTitle>2. O que será enviado</CardTitle>
        <CardDescription>
          Só isto sai do seu computador: a data-base e os números de processo
          (dados públicos). Nomes, valores e demais colunas ficam aqui.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <dl className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-md border p-3">
            <dt className="text-muted-foreground">Data-base (movimentos a partir de)</dt>
            <dd className="mt-1 font-semibold text-base">{formatDate(sinceDate)}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-muted-foreground">Números de processo</dt>
            <dd className="mt-1 font-semibold text-base">{numbers.length}</dd>
          </div>
        </dl>

        <details className="rounded-md border p-3 text-xs">
          <summary className="cursor-pointer font-medium">
            Ver a lista exata que será enviada
          </summary>
          <ul className="mt-3 grid gap-1 sm:grid-cols-2">
            {numbers.map((number) => (
              <li key={number} className="tabular-nums">
                {number}
              </li>
            ))}
          </ul>
        </details>

        {invalidNumbers.length > 0 && (
          <Alert variant="warning">
            <AlertTitle>
              {invalidNumbers.length} número(s) com formato ou dígito verificador
              inválido
            </AlertTitle>
            <AlertDescription>
              Não serão consultados. Confira na planilha: {invalidNumbers.join(', ')}
            </AlertDescription>
          </Alert>
        )}
      </CardContent>

      <CardFooter className="justify-end">
        <Button
          size="lg"
          onClick={onSubmit}
          disabled={disabled || isSubmitting || numbers.length === 0}
          className="w-full sm:w-auto"
        >
          <Send data-icon="inline-start" />
          {isSubmitting ? 'Enviando...' : 'Consultar DataJud'}
        </Button>
      </CardFooter>
    </Card>
  )
}
