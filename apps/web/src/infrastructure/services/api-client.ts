import axios, { type AxiosError } from 'axios'

import { type ApiErrorResponse, parseApiError } from '@/shared/utils/api-error'

/** Mesma origem: as rotas /api ficam no próprio Next */
export const apiClient = axios.create({
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' }
})

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorResponse>) => {
    const apiError = parseApiError(error)

    // Sessão vencida (12 h): volta para a tela de senha
    if (
      apiError.statusCode === 401 &&
      typeof window !== 'undefined' &&
      !window.location.pathname.startsWith('/entrar') &&
      !error.config?.url?.startsWith('/api/session')
    ) {
      window.location.assign('/entrar')
    }

    return Promise.reject(apiError)
  }
)
