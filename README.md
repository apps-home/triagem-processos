# Triagem de processos trabalhistas (fase 1)

Núcleo somente leitura: recebe números de processo + data da última atualização da cliente,
consulta o DataJud (TRT) e devolve, por processo, **o que mudou** e **quais colunas da planilha revisar**.
Não lê nem escreve Excel. Não decide valores, fase nem resultado.

## Rodar

```bash
npm install
npm test
npm run typecheck

# contra a API real (chave pública da wiki do DataJud, em variável de ambiente)
DATAJUD_API_KEY=... npm run triage -- 0010393-90.2026.5.15.0046:2026-10-01
```

## Status da triagem

| Status | Significado |
|---|---|
| `ACTION` | Há movimento relevante desde a data de corte; ver `checklist` |
| `REVIEW` | Só movimentos menores ou não classificados (ex.: "Petição (outras)"): conferir no PJe |
| `NO_NEWS` | Só rotina no DataJud. Não é garantia: mostrar `lastDataJudUpdate` |
| `NOT_FOUND` | O DataJud não achou (sigilo, número errado ou fora da base). Nunca é "sem novidade" |

## Decisões de projeto

- Falha ou resultado parcial da API (`timed_out`, shards com falha) vira erro; o relatório nunca sai incompleto.
- Movimento fora da tabela de regras aparece como não classificado; só a rotina conhecida fica oculta (e contada).
- Datas não são convertidas de fuso (o "Z" do DataJud parece ser só rótulo; confirmar no backtest).
- A vara vem do movimento de Distribuição do 1º grau, não do `orgaoJulgador` do topo do registro.
- A data de corte é inclusiva (falso positivo é melhor que falso negativo).

## A verificar com a API real (não foi possível testar daqui)

1. A consulta `terms` com vários números por requisição (se falhar, trocar por `match` por número).
2. TST: processos com registro de 2º grau também são consultados em `api_publica_tst` (registros voltam com grau `TST`).
   Verificar se a API devolve dados do TST; se não, o alerta `possiblyAtHigherCourt` cobre o buraco.
3. Backtest: processos marcados em vermelho em outubro devem aparecer como `ACTION`/`REVIEW`.
4. Calibrar `src/domain/movement-rules.ts` com os códigos que aparecerem; ainda faltam as regras de arquivamento.

## Próximas fases

Leitura do .xlsx original (só leitura) para extrair números e datas; endpoint NestJS com job em segundo plano;
tela web com o relatório; depois, rascunho da aba nova no mesmo layout.
