export class SheetFileUnreadableError extends Error {
  constructor(path: string, reason: string) {
    super(`Não foi possível ler a planilha ${path}: ${reason}`)
    this.name = 'SheetFileUnreadableError'
  }
}

export class SheetNotFoundError extends Error {
  constructor(sheetName: string, available: string[]) {
    super(`Aba "${sheetName}" não encontrada. Abas disponíveis: ${available.join(', ')}`)
    this.name = 'SheetNotFoundError'
  }
}

export class SheetLayoutError extends Error {
  constructor(sheetName: string, reason: string) {
    super(`Layout inesperado na aba "${sheetName}": ${reason}`)
    this.name = 'SheetLayoutError'
  }
}

export type SheetError = SheetFileUnreadableError | SheetNotFoundError | SheetLayoutError
