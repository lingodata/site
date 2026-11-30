# Links para códigos de erro, de Warning e regras de outras specs

Data: 2026-11-13. Branch: `feat/code-links` (worktree `~/repos/lingodata/.worktrees/code-links`). Base: `63e5aaf`.

## Objetivo

Pedido do autor na revisão manual: "link ref interna" em todos os códigos citados no texto, inclusive os códigos de erro. Até aqui, `` `CODE` `` sem qualificação só virava link para regra da spec atual; códigos de erro e de Warning ficavam como texto.

## O que mudou

- **Definições.** O parse detecta os códigos definidos: primeira célula das tabelas com cabeçalho `Code` e o parágrafo "`X` is a Warning code of this specification". Cada definição ganha a âncora `#CODE` (site e Markdown simples) e não vira link.
- **Menções.** `` `CODE` `` sem qualificação resolve para regra da spec atual, código da spec atual, código definido em uma única outra spec (Base, no caso comum) e regra de uma única outra spec. Vale em prosa, tabelas e texto das regras. Mais de uma outra spec: aviso de ambiguidade, sem link. `` Spec `CODE` `` tenta regra e depois código.
- **Validação.** Código definido duas vezes na mesma spec, ou igual a uma regra da mesma spec, é erro.
- **SQLite.** Tabela nova `codes`; referências com `kind = 'code'`.
- **Teste de ponta a ponta** com os repositórios lidos da configuração (ECSON e UnQuery mudaram para `lingodata/`).
- README, `docs/sqlite-schema.md`, decisões 31 a 33.

## Resultado

Build com as specs revisadas (`LINGODATA_SOURCE_ROOT` temporário com `lingodata/ecson` e `lingodata/unquery` apontando para `~/repos/lingodata/.worktrees/{ecson,unquery}-rev` e `scaleblocks/crud` para `~/repos/scaleblocks/.worktrees/crud-rev`):

- 10 specs, 46 seções, 407 regras, 29 `rule-ref`, 458 referências (antes 342); 0 erros, 0 avisos; 48 páginas; 0 links quebrados.
- 27 códigos definidos: Base 18 (11 de erro, 7 de Warning), Metadata 2, Relationships 3, Schema 3, HTTP 1 (`CONDITION_IGNORED`).
- 101 menções de códigos viraram link (74 dentro do texto de regras), cobrindo 26 dos 27 códigos; só `DEPRECATED` (Base) não é citado em lugar nenhum. Por destino: Base 82, Schema 10, Metadata 5, Relationships 3, HTTP 1.
- 15 menções sem qualificação a regras de outra spec viraram link.
- Nenhum aviso de ambiguidade.
- Conferência no HTML: as 27 definições têm âncora e nenhuma menção a código ou regra ficou sem link fora de blocos de código e títulos. No Markdown simples, as 312 âncoras de código e regra citadas existem.
- Testes: 200 unitários; 2 de ponta a ponta contra as worktrees e contra `~/repos`; `typecheck` limpo.

## Pendências

- Os títulos (`##`) continuam sem links, como antes (decisão do v1).
- A detecção depende do cabeçalho `Code` e da frase "is a ... code of this specification"; uma spec que defina códigos de outra forma não terá âncora. O README documenta as duas formas.
