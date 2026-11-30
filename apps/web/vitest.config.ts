import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Os testes são só do servidor: não precisa do PostCSS/Tailwind do app
  css: { postcss: {} },
  resolve: {
    alias: { '@': resolve(import.meta.dirname, 'src'), 'server-only': resolve(import.meta.dirname, 'tests/server-only.ts') }
  },
  test: { include: ['tests/**/*.test.ts'] }
})
