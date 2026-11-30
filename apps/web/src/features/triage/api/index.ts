import { apiClient } from '@/infrastructure/services/api-client'

import type { CreateTriageJobDTO, TriageJobView } from '../types/triage.types'

export async function createTriageJob(
  dto: CreateTriageJobDTO
): Promise<{ data: TriageJobView }> {
  const { data } = await apiClient.post('/api/triage-jobs', dto)

  return data
}

export async function getTriageJob(id: string): Promise<{ data: TriageJobView }> {
  const { data } = await apiClient.get(`/api/triage-jobs/${id}`)

  return data
}

export async function getActiveTriageJob(): Promise<{ data: TriageJobView | null }> {
  const { data } = await apiClient.get('/api/triage-jobs')

  return data
}
