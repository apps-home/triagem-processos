import { NextResponse } from 'next/server'

import { errorResponse, unauthorized } from '@/server/http'
import { hasValidSession } from '@/server/session'
import { triageJobStore } from '@/server/triage-jobs'

export async function GET(_request: Request, context: RouteContext<'/api/triage-jobs/[id]'>) {
  if (!(await hasValidSession())) return unauthorized()

  const { id } = await context.params
  const job = triageJobStore.get(id)

  if (!job) {
    return errorResponse(404, 'Not Found', 'Consulta não encontrada (o resultado fica disponível por 1 hora).')
  }

  return NextResponse.json({ data: job })
}
