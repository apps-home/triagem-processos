# Build a partir da RAIZ do repositório (com o submódulo packages/lib-ui baixado):
#   docker buildx build --platform linux/arm64 -f apps/web/Dockerfile -t triagem-processos-web .
#
# As etapas de dependências e build rodam na arquitetura de quem compila ($BUILDPLATFORM):
# o resultado é JavaScript, então não precisa emular ARM para compilar. Só a imagem final
# é da plataforma alvo (linux/arm64 na VM da Oracle).

FROM --platform=$BUILDPLATFORM node:22-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.1 --activate

# 1. Dependências (cache enquanto os manifestos não mudam)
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

# Sem o submódulo, o build quebra com erros de import confusos: falha aqui com a causa
RUN test -f packages/lib-ui/package.json || \
  (echo "packages/lib-ui vazio: rode 'git submodule update --init' antes do build" && exit 1)

ENV NEXT_TELEMETRY_DISABLED=1
RUN cd apps/web && pnpm build

RUN test -f apps/web/.next/standalone/apps/web/server.js || \
  (echo "next build não gerou o standalone em apps/web/.next/standalone/apps/web" && exit 1)

# 3. Execução (plataforma alvo)
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static

USER nextjs

EXPOSE 3000

# /entrar é público (não exige sessão) e não chama o DataJud
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/entrar').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Obrigatórias em tempo de execução: DATAJUD_API_KEY, APP_PASSWORD, SESSION_SECRET
CMD ["node", "apps/web/server.js"]
