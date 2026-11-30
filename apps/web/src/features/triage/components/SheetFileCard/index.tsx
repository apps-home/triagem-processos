'use client'

import { Alert, AlertDescription } from '@lib/ui/components/alert'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@lib/ui/components/card'
import { Input } from '@lib/ui/components/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@lib/ui/components/select'
import { Skeleton } from '@lib/ui/components/skeleton'
import { LockKeyhole } from 'lucide-react'

import { FormField } from '@/shared/components/FormField'
import { formatDate } from '@/shared/utils/format-date'
import { getErrorMessage } from '@/shared/utils/api-error'

import type { LoadedSheet } from '../../types/triage.types'

interface SheetFileCardProps {
  file: File | null
  onFileChange: (file: File | null) => void
  sheetNames: string[]
  isLoadingNames: boolean
  namesError: unknown
  sheetName: string | null
  onSheetNameChange: (name: string) => void
  sheet: LoadedSheet | undefined
  isLoadingSheet: boolean
  sheetError: unknown
  disabled?: boolean
}

export function SheetFileCard({
  file,
  onFileChange,
  sheetNames,
  isLoadingNames,
  namesError,
  sheetName,
  onSheetNameChange,
  sheet,
  isLoadingSheet,
  sheetError,
  disabled
}: SheetFileCardProps) {
  const error = namesError ?? sheetError

  return (
    <Card data-print="hide">
      <CardHeader>
        <CardTitle>1. Relatório</CardTitle>
        <CardDescription>
          Escolha o arquivo do relatório mensal (.xlsx) e a aba a conferir.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <Alert variant="info">
          <LockKeyhole />
          <AlertDescription>
            O arquivo é lido aqui, neste navegador, e não é enviado. Só os
            números de processo e a data-base vão ao servidor, e você confere
            a lista antes do envio.
          </AlertDescription>
        </Alert>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField id="sheet-file" label="Arquivo do relatório">
            <Input
              id="sheet-file"
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={disabled}
              onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
            />
          </FormField>

          <FormField id="sheet-name" label="Aba">
            {isLoadingNames ? (
              <Skeleton className="h-8 w-full" />
            ) : (
              <Select
                value={sheetName ?? ''}
                onValueChange={(value) => value && onSheetNameChange(value)}
                disabled={!file || sheetNames.length === 0 || disabled}
              >
                <SelectTrigger id="sheet-name" className="w-full">
                  <SelectValue>
                    {sheetName ?? 'Escolha o arquivo primeiro'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {sheetNames.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
        </div>

        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{getErrorMessage(error)}</AlertDescription>
          </Alert>
        ) : null}

        {isLoadingSheet && <Skeleton className="h-5 w-64" />}

        {sheet && (
          <p className="text-muted-foreground text-xs">
            Aba <span className="font-medium text-foreground">{sheet.sheetName}</span>:{' '}
            {sheet.lawsuits.length} processos, data-base{' '}
            <span className="font-medium text-foreground">
              {formatDate(sheet.baseDate)}
            </span>
            {file ? ` · ${file.name}` : ''}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
