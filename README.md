# Triagem de processos trabalhistas

Lê o relatório mensal de processos (.xlsx), consulta o DataJud (CNJ) e aponta **quais processos mudaram** e **quais colunas da planilha revisar**.
Somente leitura: nunca altera o arquivo e não decide valores, provisão, fase nem resultado. Quem decide é sempre quem mantém o relatório.

## Estrutura

Monorepo pnpm:

| Pacote | O que é |
|---|---|
| `apps/web` | Versão web (Next.js 16). A planilha é lida no navegador; só números de processo e a data-base vão ao servidor |
| `packages/core` | Núcleo (`@triagem/core`): domínio, casos de uso, gateway do DataJud, leitor do .xlsx e CLIs |
| `packages/lib-ui` | Design system (submódulo `apps-home/lib-ui`) |

## Rodar

```bash
git submodule update --init
pnpm install
pnpm test
pnpm typecheck
```

### Web

```bash
cp apps/web/.env.example apps/web/.env.local   # preencher as variáveis
pnpm dev                                       # http://localhost:3000
```

| Variável | Obrigatória | Para quê |
|---|---|---|
| `DATAJUD_API_KEY` | sim | Chave pública do DataJud (wiki do CNJ; pode ser trocada pelo CNJ a qualquer momento) |
| `APP_PASSWORD` | sim | Senha única de acesso à página (mínimo 8 caracteres) |
| `SESSION_SECRET` | sim | Segredo do cookie de sessão, mínimo 32 caracteres (`openssl rand -base64 48`) |
| `DATAJUD_BATCH_SIZE`, `DATAJUD_TST_BATCH_SIZE`, `DATAJUD_CONCURRENCY`, `DATAJUD_MAX_ATTEMPTS`, `DATAJUD_PAUSE_MS` | não | Ajuste fino da consulta (padrões: 3, 1, 1, 8, 4000). O TST vai um processo por vez porque estoura o tempo com lotes maiores |
| `DATAJUD_BASE_URL` | não | Só para testes locais com um DataJud falso |

Produção: um processo Node que fique de pé. A consulta leva minutos e roda em segundo plano, com o estado só em memória, então **não funciona em serverless** e reiniciar o servidor (ou fazer deploy) apaga as consultas em andamento.

Sem Docker (testado):

```bash
pnpm build:web
cp -r apps/web/.next/static apps/web/.next/standalone/apps/web/.next/static
node apps/web/.next/standalone/apps/web/server.js
```

### Deploy na VM da Oracle

Mesmo fluxo dos sistemas pessoais: o workflow [`.github/workflows/deploy-web.yml`](.github/workflows/deploy-web.yml) roda testes e typecheck, gera a imagem `linux/arm64` com [`apps/web/Dockerfile`](apps/web/Dockerfile), publica em `ghcr.io/apps-home/triagem-processos-web` e sobe o container `triagem-processos-web` na rede `public_network` da VM por SSH. Dispara com push na `main` que tenha a palavra `deploy` na mensagem do commit, ou pelo "Run workflow". Em PR só valida o build.

A imagem ainda **não foi testada com `docker build`**: o primeiro deploy pelo CI é o teste dela (o `next build` e o servidor standalone foram testados localmente).

Antes do primeiro deploy (configuração manual):

1. **Token dos submódulos:** incluir o repositório `triagem-processos` no token fine-grained `SUBMODULES_TOKEN` (Contents: Read-only, junto com `lib-ui`) e salvar como secret do repositório: `gh secret set SUBMODULES_TOKEN --repo apps-home/triagem-processos`.
2. **Secrets da organização:** `GHCR_PASSWORD`, `ORACLE_IP` e `ORACLE_SSH_KEY` não chegam a repositório privado no plano Free. Este repositório é privado (e deve continuar: o `CLAUDE.md` e os fixtures têm dados da cliente), então cadastre os três como secrets do repositório.
3. **Secrets da triagem:** `DATAJUD_API_KEY`, `APP_PASSWORD` e `SESSION_SECRET` (`gh secret set <NOME> --repo apps-home/triagem-processos`).
4. **Domínio:** no Nginx Proxy Manager, um Proxy Host apontando para `triagem-processos-web:3000` (mesma rede `public_network`), com SSL. Se usar o Cloudflare na frente, o cabeçalho `X-Forwarded-For` precisa chegar à aplicação: é ele que limita as tentativas de senha por IP.
5. **Timeout do proxy:** não precisa aumentar. A consulta roda em segundo plano e a tela só faz requisições curtas de andamento.


### Linha de comando (núcleo)

O `.env` com `DATAJUD_API_KEY` fica na raiz do repositório.

```bash
# um ou mais processos, cada um com a sua data de corte
pnpm triage -- 0010393-90.2026.5.15.0046:2026-10-01

# todos os processos de uma aba (data de corte = data-base da aba)
pnpm triage:sheet -- relatorio.xlsx --sheet "Outubro - 2026" --cache .cache-datajud

# backtest: compara duas abas e mostra o que a cliente mudou e o que a ferramenta sinalizou
pnpm backtest -- relatorio.xlsx --previous "Setembro - 2026" --current "Outubro - 2026" --cache .cache-datajud --json saida.json
```

`--cache <pasta>` guarda as respostas completas do DataJud por 24 h (`DATAJUD_CACHE_MAX_AGE_HOURS`), para retomar depois de um 429 sem refazer os lotes que já voltaram.

## Status da triagem

| Status | Na tela | Significado |
|---|---|---|
| `ACTION` | Revisar planilha | Há movimento relevante desde a data-base; ver as colunas a revisar |
| `REVIEW` | Conferir no PJe | Só movimentos menores ou não classificados (ex.: "Petição (outras)"), ou processo possivelmente no TST sem dados do TST |
| `NO_NEWS` | Sem novidade no DataJud | Só rotina no DataJud. Não é garantia: a tela mostra sempre quando o DataJud atualizou o registro |
| `NOT_FOUND` | Não encontrado | O DataJud não achou (sigilo, número errado ou fora da base). Nunca é "sem novidade" |

## Decisões de projeto

- Falha ou resultado parcial da API (`timed_out`, shards com falha, erro HTTP depois das tentativas) vira erro; o relatório nunca sai incompleto. O cache só serve para retomar.
- Movimento fora da tabela de regras aparece como não classificado; só a rotina conhecida fica oculta (e contada).
- Datas não são convertidas de fuso (o "Z" do DataJud é só rótulo).
- A vara vem do movimento de Distribuição do 1º grau, não do `orgaoJulgador` do topo do registro.
- A data de corte é a data-base da aba, igual para todos os processos, e é inclusiva (falso positivo é melhor que falso negativo).
- O DataJud bloqueia com 429 quem consulta muito: lotes pequenos, uma consulta por vez, pausa entre lotes. Na web, só uma consulta roda por vez.
- Privacidade na web: o .xlsx não sai do navegador; a tela mostra a lista exata que será enviada; acesso por senha única; nada em banco, disco ou log.

## Calibração

As regras de movimento (`packages/core/src/domain/movement-rules.ts`) foram calibradas com o backtest Setembro × Outubro/2026 do relatório real: nenhum movimento lançado pela cliente passou sem sinal, e o código 221 (procedência em parte) passou a ser relevante. Ainda falta confirmar o código 434 e testar as regras de arquivamento (246, 22) com um retorno real de processo arquivado.
