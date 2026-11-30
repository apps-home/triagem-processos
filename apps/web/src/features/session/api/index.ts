import { apiClient } from '@/infrastructure/services/api-client'

export async function signIn(password: string): Promise<{ message: string }> {
  const { data } = await apiClient.post('/api/session', { password })

  return data
}

export async function signOut(): Promise<{ message: string }> {
  const { data } = await apiClient.delete('/api/session')

  return data
}
