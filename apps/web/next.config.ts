import { resolve } from 'node:path'
import type { NextConfig } from 'next'

// Raiz do monorepo: o standalone precisa levar packages/core e packages/lib-ui junto,
// e sai sempre como .next/standalone/apps/web/server.js (local e no Docker)
const monorepoRoot = resolve(import.meta.dirname, '../..')

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: monorepoRoot,
  turbopack: { root: monorepoRoot },
  typedRoutes: true,
  transpilePackages: ['@lib/ui', '@triagem/core'],
  // exceljs no servidor não é usado (a planilha só é lida no navegador)
  serverExternalPackages: ['exceljs'],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }
        ]
      }
    ]
  }
}

export default nextConfig
