import type { AxiosError } from 'axios'

/** Formato de erro das rotas /api */
export interface ApiErrorResponse {
  statusCode: number
  error: string
  message: string
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export function parseApiError(error: AxiosError<ApiErrorResponse>): ApiError {
  if (!error.response) {
    return new ApiError('Sem conexão com o servidor. Verifique sua internet.', 0)
  }

  const { status, data } = error.response

  return new ApiError(data?.message || 'Ocorreu um erro inesperado.', status)
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message

  return 'Ocorreu um erro inesperado.'
}
