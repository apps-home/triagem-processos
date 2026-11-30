// NNNNNNN-DD.AAAA.J.TR.OOOO (aceita com ou sem pontuação)
const CNJ_PATTERN = /^(\d{7})-?(\d{2})\.?(\d{4})\.?(\d)\.?(\d{2})\.?(\d{4})$/

export class LawsuitNumber {
  private constructor(
    readonly sequence: string,
    readonly checkDigits: string,
    readonly year: string,
    readonly segment: string,
    readonly court: string,
    readonly origin: string
  ) {}

  /**
   * Retorna null quando o formato é inválido OU quando o dígito verificador
   * não bate (Resolução CNJ 65/2008): DD = 98 - ((NNNNNNN AAAA J TR OOOO 00) mod 97).
   * Isso pega erro de digitação antes de qualquer consulta.
   */
  static parse(raw: string): LawsuitNumber | null {
    const match = CNJ_PATTERN.exec(raw.trim())

    if (!match) return null

    const [, sequence, checkDigits, year, segment, court, origin] = match

    const base = `${sequence}${year}${segment}${court}${origin}`
    const expected = 98n - (BigInt(`${base}00`) % 97n)

    if (BigInt(checkDigits) !== expected) return null

    return new LawsuitNumber(sequence, checkDigits, year, segment, court, origin)
  }

  /** 20 dígitos, sem pontuação: é o formato do campo numeroProcesso no DataJud */
  get digits(): string {
    return `${this.sequence}${this.checkDigits}${this.year}${this.segment}${this.court}${this.origin}`
  }

  get formatted(): string {
    return `${this.sequence}-${this.checkDigits}.${this.year}.${this.segment}.${this.court}.${this.origin}`
  }

  /** Índice da API pública do DataJud. Só cobre a Justiça do Trabalho (J = 5). */
  get dataJudIndex(): string | null {
    if (this.segment !== '5') return null

    const court = Number(this.court)

    if (court === 0) return 'api_publica_tst'

    if (court >= 1 && court <= 24) return `api_publica_trt${court}`

    return null
  }
}
