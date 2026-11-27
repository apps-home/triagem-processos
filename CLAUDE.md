# Triagem de processos trabalhistas (projeto do Lucas)

Contexto de handoff: este arquivo resume a conversa que originou o projeto. Leia inteiro antes de mexer no código.

## Objetivo

Uma cliente do Lucas (setor trabalhista do escritório Martinelli, Campinas, representando a **reclamada**, empresa Tenneco) mantém um relatório mensal em Excel com ~30–40 processos trabalhistas. Todo mês ela duplica a aba do mês anterior e confere processo por processo nos sites dos tribunais. Isso é lento e **não pode ter erro**, porque envolve valores de condenação e provisão.

O Excel continua obrigatório. A ferramenta **não substitui a planilha**: ela é um "estagiário" que lê o relatório, consulta o DataJud (CNJ) e diz **quais processos mudaram e quais colunas revisar**. Quem decide valores, fase e resultado é sempre a cliente.

## Regras inegociáveis

1. **Nunca alterar o arquivo original.** Só leitura. Qualquer saída vai para arquivo novo.
2. **Nunca dizer "sem novidade" como garantia.** `NO_NEWS` significa só "sem novidade no DataJud". Mostrar sempre `lastDataJudUpdate`.
3. **Resultado parcial é erro.** `timed_out`, shards com falha ou erro HTTP viram `left`, nunca um relatório incompleto.
4. **Movimento desconhecido sempre aparece** (UNKNOWN). Só a rotina conhecida (NOISE) fica oculta, e é contada.
5. **`NOT_FOUND` nunca vira "sem novidade".**
6. **Valores, provisão, avaliação de perda e resultado de decisão são sempre revisão humana.** A ferramenta só aponta onde olhar.
7. **Processo que subiu ao TST sem dados do TST nunca fica `NO_NEWS`** (`possiblyAtHigherCourt` vira `REVIEW`).
8. Não commitar a chave do DataJud. Ela vai em `DATAJUD_API_KEY` (chave pública do CNJ, pode ser trocada a qualquer momento).

## Privacidade (decisão de arquitetura)

A planilha tem dados de processos de um cliente do escritório (sem coluna de CPF, mas com nomes). O Lucas tem receio de a cliente subir o arquivo num site sem o escritório saber. Desenho escolhido para a versão web:

- O `.xlsx` é lido **no navegador** e nunca sobe. Só números de processo (públicos) e uma data vão ao servidor.
- A tela mostra o que será enviado antes de enviar. Sem login de terceiros, sem armazenamento, sem log dos números.
- Antes de usar com o arquivo real, a cliente/escritório precisa autorizar. Falta redigir uma nota técnica de uma página para a TI do escritório.
- Plano B se não aprovarem: Power Query no próprio Excel chamando a API do CNJ.

## Estrutura da planilha (relatório da cliente)

- Um arquivo, **uma aba por mês** (`Dezembro - 2025` … `Outubro - 2026`) mais `Arquivados`. Todo mês ela duplica a aba anterior.
- **Cada processo é um bloco de várias linhas** (uma por pedido) com **células mescladas** (número, autor, réu, vara, datas, fase, resumo...), linha `TOTAL` e uma linha cinza separando blocos.
- Cabeçalho em 2 linhas mescladas (`B1:B2`). `A1:A2` está mesclada **e vazia** (isso derrubou o exceljs: ver `safeText`).
- Mudança do mês = texto **vermelho**. Processo novo = bloco inteiro em vermelho.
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
- **Não traz conteúdo de petições nem valores.** Petições vêm como "Petição (outras)". Ele detecta *que* algo aconteceu, não *o que*.
- Movimentos vêm **fora de ordem** e com muito ruído duplicado. Datas têm sufixo `Z`, mas parecem horário local: **não converter fuso**.
- O `orgaoJulgador` do topo do registro nem sempre é a vara (veio "CCP Limeira" num processo de Araras). A vara vem do movimento de **Distribuição** do G1.
- `assuntos` não servem para montar a lista de pedidos da planilha (poucos, duplicados).
- Lento (10–20 s por consulta) e dá **HTTP 429**. O gateway respeita `Retry-After` e faz backoff (5 tentativas).
- Defasagem medida: para processos ativos é de dias. Processos parados mostram `dataHoraUltimaAtualizacao` antiga, o que não indica perda de dados.
- Processos em recurso de revista têm meses de atividade **só no TST**, que o TRT-15 não mostra.

## Código (TypeScript, Node 22, vitest)

Estilo do Lucas (DDD): casos de uso, repositórios/gateways como classes abstratas, `Either`/`left`/`right` para erros, código em **inglês camelCase**, mensagens ao usuário em **português**, linhas em branco entre blocos lógicos (nunca tudo colado).

```
src/
  cli.ts                      triagem por NUMERO:AAAA-MM-DD
  cli-sheet.ts                triagem e backtest a partir do .xlsx
  print-report.ts
  core/either.ts
  domain/
    lawsuit-number.ts         valida CNJ (dígito verificador) e escolhe o índice do DataJud
    movement.ts               normaliza, ordena, junta duplicados
    movement-rules.ts         código do movimento -> relevância + colunas a revisar
    triage.ts                 status por processo
    sheet-lawsuit.ts
    lawsuit-source.gateway.ts
    errors/                   LawsuitErrors.error.ts, SheetErrors.error.ts
  infra/
    datajud.gateway.ts        terms em lote, retry/429, TST
    excel-lawsuit-sheet-reader.ts   colunas pelo TEXTO do cabeçalho, 1 processo por bloco mesclado
  use-cases/
    TriageLawsuits.useCase.ts
    BacktestMonth.useCase.ts
tests/                        51 testes (fixtures com retorno real do DataJud)
```

Status da triagem: `ACTION` (movimento relevante), `REVIEW` (só menores/desconhecidos, ou possivelmente no TST), `NO_NEWS`, `NOT_FOUND`.

Regras de movimento já calibradas (`movement-rules.ts`): 26 distribuição; 85 petição (por `tipo_de_peticao`); 123 remessa (recurso é relevante); 220 improcedência; 239 não-provimento; 431/434 recurso de revista (**434 a confirmar**); 466 homologação de transação (acordo); 787 gratuidade; 11384 liquidação iniciada; 12747/12749 audiências; 36 redistribuição; 106/985 mandado. Ruído: 51, 60, 92, 1051, 1061, 11010, 14736, 15101. O código 15238 vem **sem nome** e deve aparecer como não classificado.

Comandos:

```bash
npm install
npm test && npm run typecheck
DATAJUD_API_KEY=... npm run triage -- 0010393-90.2026.5.15.0046:2026-10-01
DATAJUD_API_KEY=... npm run triage:sheet -- relatorio.xlsx --sheet "Outubro - 2026"
DATAJUD_API_KEY=... npm run backtest -- relatorio.xlsx --previous "Setembro - 2026" --current "Outubro - 2026"
```

Janela de corte = **data-base do relatório** (igual para todos os processos), **não** a coluna J de cada processo (processos sem mudança têm datas antigas e reabririam movimentos já conferidos).

O `README.md` está parcialmente desatualizado: os itens 1 e 2 de "A verificar com a API real" já foram resolvidos (`terms` em lote funciona; TST é consultado).

## Pendências, em ordem de valor

1. **Backtest real Setembro × Outubro** no arquivo da cliente (precisa das duas abas no mesmo `.xlsx`; o Lucas converteu do `.ods`). Olhar a lista "atualizados sem sinal". Data de atualização mudar não prova que o processo mudou.
2. **Calibrar `movement-rules.ts`** com a saída do backtest; criar regras de **arquivamento** (falta um retorno de processo arquivado); confirmar o código 434.
3. **Regra dependente da fase da planilha**: em `ACORDO`, petição deve virar "revisar Despesas" (o leitor já lê a fase).
4. Agrupar movimentos repetidos no mesmo dia no relatório ("Petição x2").
5. **Gerar a aba nova** no mesmo layout, em arquivo novo: copiar provisão do mês anterior para `T`, rolar cabeçalhos de mês, marcar mudanças em vermelho; nunca tocar em `J`.
6. **Versão web** (Next.js): leitura do `.xlsx` no navegador, API route/job NestJS que recebe só números + data, com progresso (a consulta é lenta). Resolve também o CORS e esconde a chave.
7. **Íntegra do processo (PDF)** para preencher processos novos: só depois de autorização do escritório (os dados sairiam do notebook), sempre mostrando a página de origem de cada dado, com confirmação humana.
8. Espaider (relatório de processos novos) é opcional e ficou fora do escopo inicial.

Pergunta em aberto para a cliente: o que ela alterou em outubro nos processos `0010818-59.2022.5.15.0046` e `0011094-90.2022.5.15.0046` (ambos no TST, sem movimento recente)?

## Cuidados

- Os fixtures usam números de processo reais (públicos). Trocar por fictícios com dígito verificador válido antes de subir para repositório compartilhado.
- Não incluir o relatório real (nomes de autores) no repositório.
- Para o Lucas: quando alterar algo, mostre só os arquivos novos/alterados, não o projeto inteiro.
