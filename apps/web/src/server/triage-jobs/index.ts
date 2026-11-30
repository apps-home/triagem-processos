import 'server-only'

import { TriageJobStore } from './triage-job.store'

/** Uma instância por processo do servidor (sobrevive ao hot reload em desenvolvimento) */
export const triageJobStore: TriageJobStore = ((globalThis as any).__triagemJobStore ??=
  new TriageJobStore())

export { runTriageJob } from './run-triage-job'
export { TriageJobBusyError } from './triage-job.store'
export { createTriageJobSchema } from './create-triage-job.schema'
