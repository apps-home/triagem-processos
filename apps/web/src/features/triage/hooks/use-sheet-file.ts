import { useQuery } from '@tanstack/react-query'

import type { LoadedSheet } from '../types/triage.types'

export const SHEET_FILE_QUERY_KEY = 'sheet-file'

type Reader = import('@triagem/core/infra/excel-lawsuit-sheet-reader').ExcelLawsuitSheetReader

/** Um leitor por arquivo: o .xlsx é lido uma vez, aqui no navegador, e nunca é enviado */
const readers = new WeakMap<File, Promise<Reader>>()

function readerFor(file: File): Promise<Reader> {
  const existing = readers.get(file)

  if (existing) return existing

  const created = (async () => {
    // Carregado sob demanda: o exceljs é pesado e só serve depois que a cliente escolhe o arquivo
    const { ExcelLawsuitSheetReader } = await import(
      '@triagem/core/infra/excel-lawsuit-sheet-reader'
    )

    return new ExcelLawsuitSheetReader(await file.arrayBuffer())
  })()

  readers.set(file, created)

  return created
}

const fileKey = (file: File | null) =>
  file ? `${file.name}|${file.size}|${file.lastModified}` : null

export function useSheetNames(file: File | null) {
  return useQuery({
    queryKey: [SHEET_FILE_QUERY_KEY, fileKey(file), 'names'],
    queryFn: async () => {
      const result = await (await readerFor(file as File)).listSheetNames()

      if (result.isLeft()) throw result.value

      return result.value
    },
    enabled: !!file,
    staleTime: Number.POSITIVE_INFINITY
  })
}

export function useLoadedSheet(file: File | null, sheetName: string | null) {
  return useQuery({
    queryKey: [SHEET_FILE_QUERY_KEY, fileKey(file), 'sheet', sheetName],
    queryFn: async (): Promise<LoadedSheet> => {
      const result = await (await readerFor(file as File)).read(sheetName as string)

      if (result.isLeft()) throw result.value

      return result.value
    },
    enabled: !!file && !!sheetName,
    staleTime: Number.POSITIVE_INFINITY
  })
}
