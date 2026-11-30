# Build a partir da RAIZ do repositório: docker build -f apps/web/Dockerfile -t triagem-web .
FROM node:22-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.1 --activate

# 1. Dependências
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/core/package.json ./packages/core/
COPY packages/lib-ui/package.json ./packages/lib-ui/
COPY apps/web/package.json ./apps/web/
RUN pnpm install --frozen-lockfile --filter web...

# 2. Build
FROM base AS builder
COPY --from=deps /app ./
COPY packages/core ./packages/core
COPY packages/lib-ui ./packages/lib-ui
COPY apps/web ./apps/web
ENV NEXT_TELEMETRY_DISABLED=1
RUN cd apps/web && pnpm build

# 3. Execução
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static

USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Variáveis obrigatórias em tempo de execução: DATAJUD_API_KEY, APP_PASSWORD, SESSION_SECRET
CMD ["node", "apps/web/server.js"]
