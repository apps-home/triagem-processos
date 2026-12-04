import { useMutation } from '@tanstack/react-query'

import { downloadFile } from '@/shared/utils/download-file'

import type { TriageResultRow } from '../types/triage.types'
import {
  buildTriageWorkbook,
  type TriageExportMeta,
  triageExportFileName
} from '../utils/triage-export'

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

export function useExportTriage() {
  return useMutation({
    mutationFn: async ({ rows, meta }: { rows: TriageResultRow[]; meta: TriageExportMeta }) => {
      const workbook = await buildTriageWorkbook(rows, meta)
      const buffer = await workbook.xlsx.writeBuffer()

      downloadFile(buffer, triageExportFileName(meta), XLSX_TYPE)
    }
  })
}
