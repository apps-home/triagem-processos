'use client'

import { parseAsString, useQueryState } from 'nuqs'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { SheetFileCard } from '@/features/triage/components/SheetFileCard'
import { SubmissionPreviewCard } from '@/features/triage/components/SubmissionPreviewCard'
import { TriageProgressCard } from '@/features/triage/components/TriageProgressCard'
import { TriageResults } from '@/features/triage/components/TriageResults'
import { useLoadedSheet, useSheetNames } from '@/features/triage/hooks/use-sheet-file'
import {
  useActiveTriageJob,
  useCreateTriageJob,
  useTriageJob
} from '@/features/triage/hooks/use-triage-jobs'
import { TriageJobStatus } from '@/features/triage/types/triage.types'
import {
  buildResultRows,
  buildSubmission,
  pickDefaultSheet
} from '@/features/triage/utils/triage.utils'
import { PageHeader } from '@/shared/components/PageHeader'
import { getErrorMessage } from '@/shared/utils/api-error'

export default function TriagemClient() {
  const [file, setFile] = useState<File | null>(null)
  const [sheetName, setSheetName] = useState<string | null>(null)

  // A consulta fica na URL: recarregar a página continua acompanhando a mesma consulta
  const [jobId, setJobId] = useQueryState('consulta', parseAsString)

  const sheetNamesQuery = useSheetNames(file)
  const sheetQuery = useLoadedSheet(file, sheetName)
  const activeJobQuery = useActiveTriageJob(!jobId)
  const jobQuery = useTriageJob(jobId)
  const createJob = useCreateTriageJob()

  const sheetNames = sheetNamesQuery.data ?? []
  const sheet = sheetQuery.data
  const job = jobQuery.data?.data

  const isJobActive =
    job?.status === TriageJobStatus.QUEUED || job?.status === TriageJobStatus.RUNNING

  useEffect(() => {
    if (sheetNames.length > 0 && !sheetName) setSheetName(pickDefaultSheet(sheetNames))
  }, [sheetNames, sheetName])

  useEffect(() => {
    const active = activeJobQuery.data?.data

    if (active && !jobId) setJobId(active.id)
  }, [activeJobQuery.data, jobId, setJobId])

  useEffect(() => {
    if (jobQuery.error) {
      toast.error(getErrorMessage(jobQuery.error))
      setJobId(null)
    }
  }, [jobQuery.error, setJobId])

  const submission = useMemo(() => (sheet ? buildSubmission(sheet) : null), [sheet])

  const rows = useMemo(
    () => (job?.report ? buildResultRows(job.report, sheet ?? null) : []),
    [job?.report, sheet]
  )

  function handleFileChange(next: File | null) {
    setFile(next)
    setSheetName(null)
  }

  async function handleSubmit() {
    if (!submission) return

    try {
      const { data } = await createJob.mutateAsync({
        numbers: submission.numbers,
        sinceDate: submission.sinceDate
      })

      setJobId(data.id)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Triagem mensal"
        description="Aponta quais processos mudaram no DataJud desde a data-base da aba e quais colunas revisar."
      />

      <SheetFileCard
        file={file}
        onFileChange={handleFileChange}
        sheetNames={sheetNames}
        isLoadingNames={sheetNamesQuery.isLoading}
        namesError={sheetNamesQuery.error}
        sheetName={sheetName}
        onSheetNameChange={setSheetName}
        sheet={sheet}
        isLoadingSheet={sheetQuery.isLoading}
        sheetError={sheetQuery.error}
        disabled={isJobActive}
      />

      {submission && (
        <SubmissionPreviewCard
          submission={submission}
          onSubmit={handleSubmit}
          isSubmitting={createJob.isPending}
          disabled={isJobActive}
        />
      )}

      {job && job.status !== TriageJobStatus.DONE && (
        <TriageProgressCard
          job={job}
          onRetry={handleSubmit}
          canRetry={!!submission}
          isRetrying={createJob.isPending}
        />
      )}

      {job?.status === TriageJobStatus.DONE && job.report && (
        <TriageResults
          rows={rows}
          sheetName={sheet?.sheetName ?? null}
          sinceDate={job.sinceDate}
          finishedAt={job.finishedAt}
          invalidNumbers={[
            ...(submission?.invalidNumbers ?? []),
            ...job.report.invalidNumbers
          ]}
        />
      )}
    </div>
  )
}
