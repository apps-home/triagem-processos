import { NextResponse } from 'next/server'

import { errorResponse, unauthorized } from '@/server/http'
import { hasValidSession } from '@/server/session'
import {
  TriageJobBusyError,
  createTriageJobSchema,
  runTriageJob,
  triageJobStore
} from '@/server/triage-jobs'

/** Recebe SÓ números de processo e a data-base. Nada da planilha chega aqui. */
export async function POST(request: Request) {
  if (!(await hasValidSession())) return unauthorized()

  const parsed = createTriageJobSchema.safeParse(await request.json().catch(() => null))

  if (!parsed.success) {
    return errorResponse(400, 'Bad Request', parsed.error.issues[0]?.message ?? 'Dados inválidos')
  }

  try {
    const job = triageJobStore.create({
      lawsuitCount: parsed.data.numbers.length,
      sinceDate: parsed.data.sinceDate
    })

    // Sem await: a consulta leva minutos e continua depois da resposta (servidor Node próprio)
    void runTriageJob(triageJobStore, job.id, parsed.data)

    return NextResponse.json({ data: job }, { status: 202 })
  } catch (error) {
    if (error instanceof TriageJobBusyError) return errorResponse(409, 'Conflict', error.message)

    throw error
  }
}

/** Consulta em andamento (para a tela retomar o acompanhamento depois de recarregar) */
export async function GET() {
  if (!(await hasValidSession())) return unauthorized()

  return NextResponse.json({ data: triageJobStore.activeJob() })
}
