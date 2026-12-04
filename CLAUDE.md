# Triagem de processos trabalhistas (projeto do Lucas)

Contexto de handoff: este arquivo resume as conversas que originaram o projeto. Leia inteiro antes de mexer no código.

## Objetivo

Uma cliente do Lucas (setor trabalhista do escritório Martinelli, Campinas, representando a **reclamada**, empresa Tenneco) mantém um relatório mensal em Excel com ~30–40 processos trabalhistas. Todo mês ela duplica a aba do mês anterior e confere processo por processo nos sites dos tribunais. Isso é lento e **não pode ter erro**, porque envolve valores de condenação e provisão.

O Excel continua obrigatório. A ferramenta **não substitui a planilha**: ela é um "estagiário" que lê o relatório, consulta o DataJud (CNJ) e diz **quais processos mudaram e quais colunas revisar**. Quem decide valores, fase e resultado é sempre a cliente.

## Regras inegociáveis

1. **Nunca alterar o arquivo original.** Só leitura. Qualquer saída vai para arquivo novo.
2. **Nunca dizer "sem novidade" como garantia.** `NO_NEWS` significa só "sem novidade no DataJud". Mostrar sempre `lastDataJudUpdate`.
3. **Resultado parcial é erro.** `timed_out`, shards com falha ou erro HTTP viram `left`, nunca um relatório incompleto. O cache serve para retomar, não para montar relatório com o que voltou.
4. **Movimento desconhecido sempre aparece** (UNKNOWN). Só a rotina conhecida (NOISE) fica oculta, e é contada.
5. **`NOT_FOUND` nunca vira "sem novidade".**
6. **Valores, provisão, avaliação de perda e resultado de decisão são sempre revisão humana.** A ferramenta só aponta onde olhar.
7. **Processo que subiu ao TST sem dados do TST nunca fica `NO_NEWS`** (`possiblyAtHigherCourt` vira `REVIEW`).
8. Não commitar a chave do DataJud. Ela vai em `DATAJUD_API_KEY` (chave pública do CNJ, pode ser trocada a qualquer momento).

## Privacidade (decisão de arquitetura, já implementada na web)

A planilha tem dados de processos de um cliente do escritório (sem coluna de CPF, mas com nomes). A versão web **foi autorizada pelo escritório** com este desenho:

- O `.xlsx` é lido **no navegador** (exceljs carregado sob demanda) e nunca sobe. Só números de processo (públicos) e a data-base vão ao servidor.
- A tela mostra a lista exata que será enviada antes do envio. A rota `/api/triage-jobs` valida com zod que só chegam números no formato CNJ e uma data.
- Acesso por **senha única compartilhada** (`APP_PASSWORD`), sem login de terceiros. Cookie de sessão assinado (HMAC, 12 h), limite de 5 tentativas erradas por IP em 15 min.
- Sem banco e sem disco: consultas e cache de respostas do DataJud ficam **só em memória** (resultado por 1 h, cache por 6 h). Os números não vão para log.

## Estrutura da planilha (relatório da cliente)

- Um arquivo, **uma aba por mês** (`Dezembro - 2025` … `Outubro - 2026`) mais `Arquivados`. Todo mês ela duplica a aba anterior.
- **Cada processo é um bloco de várias linhas** (uma por pedido) com **células mescladas** (número, autor, réu, vara, datas, fase, resumo...), linha `TOTAL` e uma linha cinza separando blocos.
- Cabeçalho em 2 linhas mescladas (`B1:B2`). Grupos na linha 1 (ex.: "Principais eventos") têm subcolunas na linha 2; o leitor nomeia como `Principais eventos / Órgão`. `A1:A2` está mesclada **e vazia**: o `cell.text` do exceljs quebra ali, por isso o leitor usa `safeContent`.
- Mudança do mês = texto **vermelho** (`FFFF0000`, às vezes só num trecho de rich text). Processo novo = bloco inteiro em vermelho.
- Coluna **J "Data de Atualização"** é texto `dd/mm/aaaa` e **alimenta os juros**: `Q = DAYS360(J, $S$2)/30/100` (1% ao mês). **A ferramenta nunca deve escrever em J.**
- **Data-base do relatório** = data digitada na linha 2 sob o cabeçalho "Juros" (`Q2`). `S2 = SUM(Q2)` (formato mês-ano) e `T2` é o mês anterior.
- `N` (atualizado do pedido) e `R` (atualizado do risco) = `valor × índice × (1 + juros)`.
- `S` (provisão) = fórmula `IF(L="Provável", R, "0,00")`: provisão só existe para PROVÁVEL.
- **`T` "Valor da Provisão Anterior" é valor digitado** (candidato à automação futura: copiar `S` do mês anterior).
- Colunas V–AA: despesas e depósitos. AB: fase (`CONHECIMENTO`, `RECURSAL`, `EXECUÇÃO`, `ACORDO`). AC–AF: principais eventos (órgão, evento, resultado, data). AI: resumo, um **log cumulativo** escrito pela cliente.
- Números de processo vistos terminam em `.5.15.0046` (Justiça do Trabalho, TRT-15, Araras).

## O que o DataJud entrega (aprendido com chamadas reais)

- API pública, uma consulta `terms` com vários `numeroProcesso` (20 dígitos) por requisição funciona. Índices: `api_publica_trt15` e `api_publica_tst`.
- Cada processo volta em **um registro por grau** (`G1`, `G2`). O TST vem do índice `api_publica_tst` (o gateway marca esses registros com `grau = 'TST'`).
- **Não traz conteúdo de petições nem valores.** Petições vêm como "Petição (outras)". Ele detecta *que* algo aconteceu, não *o que*. No backtest, "Petição (outras)" foi o movimento mais comum (24 ocorrências).
- Movimentos vêm **fora de ordem** e com muito ruído duplicado. Datas têm sufixo `Z`, mas parecem horário local: **não converter fuso**.
- O `orgaoJulgador` do topo do registro nem sempre é a vara (veio "CCP Limeira" num processo de Araras). A vara vem do movimento de **Distribuição** do G1.
- `assuntos` não servem para montar a lista de pedidos da planilha (poucos, duplicados).
- Lento (10–40 s por consulta), dá **HTTP 429** e às vezes 504 ou `timed_out` (o TST, principalmente). **Insistir prolonga o bloqueio**: em 27/11/2026 uma rodada de ~10 min seguidos deixou a chave/IP em 429 por horas. Por isso: lotes pequenos (3), concorrência 1, pausa entre lotes e cache para retomar. O TST devolve `timed_out` com lotes de 3 (teste real de 04/12/2026, nos dois envios): lá a consulta vai um processo por vez.
- Defasagem medida: para processos ativos é de dias. Processos parados mostram `dataHoraUltimaAtualizacao` antiga, o que não indica perda de dados.
- Processos em recurso de revista têm meses de atividade **só no TST**, que o TRT-15 não mostra.

## Código (TypeScript, pnpm workspace, vitest)

Estilo do Lucas (DDD): casos de uso, repositórios/gateways como classes abstratas, `Either`/`left`/`right` para erros, código em **inglês camelCase**, mensagens ao usuário em **português**, linhas em branco entre blocos lógicos (nunca tudo colado). Biome configurado na raiz (ainda não rodado no código todo).

```
apps/web/                        Next.js 16 (App Router), servidor Node próprio (VPS)
  src/proxy.ts                   exige o cookie de sessão em tudo, menos /entrar e /api/session
  src/app/(auth)/entrar          tela de senha
  src/app/(application)/         página da triagem (TriagemClient.tsx)
  src/app/api/session            POST entra / DELETE sai
  src/app/api/triage-jobs        POST cria consulta (202) / GET consulta ativa; [id] GET andamento e resultado
  src/server/                    env (zod), cookie assinado, limite de tentativas, fila de consultas em memória
  src/features/triage/           leitura do .xlsx no navegador, prévia do envio, progresso, resultado
  src/features/session/          login/logout
  src/shared/                    componentes e utils do app (o resto vem de @lib/ui)
  tests/                         8 testes (sessão, fila, validação do envio)
packages/core/                   @triagem/core: o núcleo, usado pela web e pelos CLIs
  src/cli.ts                     triagem por NUMERO:AAAA-MM-DD
  src/cli-sheet.ts               triagem e backtest a partir do .xlsx (--cache <pasta> para retomar)
  src/print-report.ts
  src/domain/
    lawsuit-number.ts            valida CNJ (dígito verificador) e escolhe o índice do DataJud
    movement.ts                  normaliza, ordena, junta duplicados
    movement-rules.ts            código do movimento -> relevância + colunas a revisar
    triage.ts                    status por processo (sinceDate e untilDate opcional)
    sheet-lawsuit.ts             processo da planilha + comparação entre abas
    lawsuit-sheet.reader.ts, lawsuit-source.gateway.ts, errors/
  src/infra/
    datajud.gateway.ts           terms em lote, retry/429, pausa entre lotes, TST, cache, progresso
    excel-lawsuit-sheet-reader.ts  aceita caminho (CLI) ou ArrayBuffer (navegador)
    lawsuit-record.cache.ts      interface + cache em memória (web)
    file-lawsuit-record.cache.ts cache em disco (CLI); separado para node:fs não ir ao navegador
  src/use-cases/
    TriageLawsuits.useCase.ts
    BacktestMonth.useCase.ts
  tests/                         53 testes (fixtures com retorno real do DataJud)
packages/lib-ui/                 submódulo apps-home/lib-ui (design system próprio do Lucas)
```

Status da triagem: `ACTION` (movimento relevante), `REVIEW` (só menores/desconhecidos, ou possivelmente no TST), `NO_NEWS`, `NOT_FOUND`. Na tela: "Revisar planilha", "Conferir no PJe", "Não encontrado", "Sem novidade no DataJud".

Regras de movimento (`movement-rules.ts`): 22 baixa definitiva (no G2/TST = retorno à origem); 26 distribuição; 36 redistribuição; 85 petição (por `tipo_de_peticao`); 106/985 mandado; 123 remessa (recurso é relevante); 132 recebimento (menor); 219 procedência (ainda não visto nos dados); 220 improcedência; **221 procedência em parte**; 239 não-provimento; 246 arquivamento definitivo; 431/434 recurso de revista (**434 a confirmar**); 466 homologação de transação (acordo); 787 gratuidade; 848 trânsito em julgado; 11384 liquidação iniciada; 12747/12749 audiências. Ruído: 51, 60, 92, 1051, 1061, 11010, 14736, 15101. O código 15238 vem **sem nome** e deve aparecer como não classificado.

Janela de corte = **data-base da aba** (igual para todos os processos), **não** a coluna J de cada processo (processos sem mudança têm datas antigas e reabririam movimentos já conferidos). No backtest, o fim da janela é a data-base da aba atual (`untilDate`); movimentos posteriores aparecem à parte e não contam no status.

Comandos (na raiz; o `.env` também fica na raiz):

```bash
pnpm install
pnpm test && pnpm typecheck
pnpm dev                                    # web em http://localhost:3000 (usa apps/web/.env.local)
pnpm build:web
pnpm triage -- 0010393-90.2026.5.15.0046:2026-10-01
pnpm triage:sheet -- relatorio.xlsx --sheet "Outubro - 2026" --cache .cache-datajud
pnpm backtest -- relatorio.xlsx --previous "Setembro - 2026" --current "Outubro - 2026" --cache .cache-datajud --json saida.json
```

Ajustes da consulta por variável de ambiente: `DATAJUD_BATCH_SIZE` (TRT, padrão 3), `DATAJUD_TST_BATCH_SIZE` (TST, padrão 1), `DATAJUD_CONCURRENCY`, `DATAJUD_MAX_ATTEMPTS`, `DATAJUD_PAUSE_MS`. Na web também `DATAJUD_BASE_URL` (só para testar com um DataJud falso local).

Web em produção: `APP_PASSWORD`, `SESSION_SECRET` (≥ 32 caracteres) e `DATAJUD_API_KEY` são obrigatórias (ver `apps/web/.env.example`). Rodar com `pnpm build:web`, copiar `apps/web/.next/static` para `apps/web/.next/standalone/apps/web/.next/static` e `node apps/web/.next/standalone/apps/web/server.js` (testado em 04/12/2026: login, redirecionamento, 401 na API e estáticos). Precisa de um processo Node que fique de pé: a consulta roda em segundo plano depois da resposta e o estado fica em memória, então **não serve em serverless** e reiniciar o servidor apaga consultas em andamento. Deploy no padrão dos sistemas pessoais: `.github/workflows/deploy-web.yml` (testes → imagem `linux/arm64` com `apps/web/Dockerfile` → `ghcr.io/apps-home/triagem-processos-web` → `docker run` por SSH na VM da Oracle, rede `public_network`), disparado por push na `main` com `deploy` na mensagem. O `next.config.ts` fixa a raiz do monorepo (`outputFileTracingRoot`) para o standalone sair sempre em `apps/web/.next/standalone/apps/web`. **A imagem nunca foi testada com `docker build`** (o Lucas não quer docker build local): o primeiro deploy pelo CI é o teste. O que falta configurar à mão (token, secrets, domínio) está no README, seção "Deploy na VM da Oracle". O repositório é privado e deve continuar assim (este arquivo e os fixtures têm dados da cliente).

## Backtest Setembro × Outubro/2026 (feito em 27/11/2026)

36 processos em outubro (4 novos, 2 saíram para "Arquivados": `0010623-40.2023` e `0010545-12.2024`). Janela 20/09 a 20/10.

- **Nenhum movimento que a cliente lançou passou batido.** Dos 11 "atualizados sem sinal": 8 tinham só a coluna J alterada (sem movimento no DataJud, inclusive no TST), 1 era processo novo e 2 tinham texto novo sem movimento algum (`0011493-51.2024`: contraminuta registrada, último movimento no DataJud em 02/06; `0011353-46.2026`: só observação sobre a provisão).
- **A pergunta em aberto foi respondida**: em `0010818-59.2022` e `0011094-90.2022` a cliente só mudou a coluna J; o DataJud (TRT e TST) não tem movimento desde 20/09.
- **A lacuna real era o código 221** (procedência em parte), que vinha como não classificado. Em `0010883-49.2025` houve sentença de procedência em parte em 20/10 que a cliente **não tinha lançado** (pode ter sido publicada depois de ela fechar o mês; avisar).
- `0010040-84.2025` volta `NOT_FOUND` mas está em fase RECURSAL na planilha: conferir número/sigilo.
- A coluna J muda sem o conteúdo mudar e o conteúdo muda sem a J mudar: J não serve para saber se a cliente mexeu.

## Pendências, em ordem de valor

1. **Primeiro deploy na VM** (a web já foi testada localmente com a API real em 04/12/2026): configurar token, secrets e domínio (README) e acompanhar o workflow, que é o primeiro teste da imagem Docker.
2. Consultar os 2 processos que saíram para "Arquivados" para ver o retorno real de arquivamento (testar a regra 246/22). Confirmar o código 434 nas Tabelas Processuais Unificadas.
3. **Regra dependente da fase da planilha**: em `ACORDO`, petição deve virar "revisar Despesas" (o leitor já lê a fase; a web já tem a fase de cada processo na tela).
4. **Gerar a aba nova** no mesmo layout, em arquivo novo: copiar provisão do mês anterior para `T`, rolar cabeçalhos de mês, marcar mudanças em vermelho; nunca tocar em `J`.
5. Trocar os números reais dos fixtures do core por fictícios; rodar `pnpm check` (Biome) quando der para revisar o diff de formatação.
6. **Íntegra do processo (PDF)** para preencher processos novos: só depois de autorização específica do escritório (os dados sairiam do notebook), sempre mostrando a página de origem de cada dado, com confirmação humana.
7. Espaider (relatório de processos novos) é opcional e ficou fora do escopo inicial.

## Cuidados

- Projeto pessoal (org `apps-home`). Componentes vêm da `@lib/ui` (submódulo `packages/lib-ui`); componente novo do shadcn entra lá pelo CLI rodado de `apps/web` e é commitado no repositório do submódulo.
- Os fixtures do core usam números de processo reais (públicos). Trocar por fictícios com dígito verificador válido antes de subir para repositório compartilhado. Os testes da web já usam números fictícios.
- Não incluir o relatório real (nomes de autores) no repositório. `.gitignore` e `.dockerignore` já ignoram `.env*` e planilhas.
- Para o Lucas: quando alterar algo, mostre só os arquivos novos/alterados, não o projeto inteiro.
