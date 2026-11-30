export class LawsuitSourceUnavailableError extends Error {
  constructor(reason: string) {
    super(`Fonte de dados indisponível: ${reason}`)
    this.name = 'LawsuitSourceUnavailableError'
  }
}

export class UnsupportedCourtError extends Error {
  constructor(lawsuitNumber: string) {
    super(`Tribunal não suportado (somente Justiça do Trabalho): ${lawsuitNumber}`)
    this.name = 'UnsupportedCourtError'
  }
}

export class InvalidSinceDateError extends Error {
  constructor(value: string) {
    super(`Data de corte inválida (use AAAA-MM-DD): ${value}`)
    this.name = 'InvalidSinceDateError'
  }
}
