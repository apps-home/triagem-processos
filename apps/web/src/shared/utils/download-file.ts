/** Entrega um arquivo gerado no navegador para o usuário salvar (nada passa pelo servidor) */
export function downloadFile(content: BlobPart, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')

  link.href = url
  link.download = fileName
  link.click()

  // Dá tempo de o navegador começar o download antes de liberar a memória
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
