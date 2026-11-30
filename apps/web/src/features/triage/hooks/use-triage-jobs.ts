import { useMutation, useQuery } from '@tanstack/react-query'

import { queryClient } from '@/shared/providers/query-client'

import { createTriageJob, getActiveTriageJob, getTriageJob } from '../api'
import { type CreateTriageJobDTO, TriageJobStatus } from '../types/triage.types'

export const TRIAGE_JOBS_QUERY_KEY = 'triage-jobs'

/** A consulta é lenta (minutos): a tela pergunta o andamento a cada 3 s */
const POLL_INTERVAL_MS = 3000

const isFinished = (status?: TriageJobStatus) =>
  status === TriageJobStatus.DONE || status === TriageJobStatus.FAILED

export function useTriageJob(id: string | null) {
  return useQuery({
    queryKey: [TRIAGE_JOBS_QUERY_KEY, id],
    queryFn: () => getTriageJob(id as string),
    enabled: !!id,
    refetchInterval: (query) =>
      isFinished(query.state.data?.data.status) || query.state.error
        ? false
        : POLL_INTERVAL_MS
  })
}

/** Ao abrir a página: há uma consulta rodando (ex.: a cliente recarregou a página)? */
export function useActiveTriageJob(enabled: boolean) {
  return useQuery({
    queryKey: [TRIAGE_JOBS_QUERY_KEY, 'active'],
    queryFn: getActiveTriageJob,
    enabled
  })
}

export function useCreateTriageJob() {
  return useMutation({
    mutationFn: (dto: CreateTriageJobDTO) => createTriageJob(dto),
    onSuccess: ({ data }) => {
      queryClient.setQueryData([TRIAGE_JOBS_QUERY_KEY, data.id], { data })
    }
  })
}
