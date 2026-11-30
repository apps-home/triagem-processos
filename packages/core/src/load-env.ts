import { resolve } from 'node:path'
import { config } from 'dotenv'

// O .env fica na raiz do repositório; os scripts rodam a partir de packages/core
config({ path: [resolve(process.cwd(), '.env'), resolve(import.meta.dirname, '../../../.env')], quiet: true })
