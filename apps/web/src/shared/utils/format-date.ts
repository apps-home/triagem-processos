/** AAAA-MM-DD (ou ISO) -> dd/mm/aaaa, sem converter fuso: o DataJud manda horário local com "Z" */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '-'

  const [year, month, day] = value.slice(0, 10).split('-')

  return year && month && day ? `${day}/${month}/${year}` : value
}
