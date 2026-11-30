# `since` opcional nas regras

Data: 2026-11-12. Branch: `feat/optional-since` (worktree `~/repos/scaleblocks/.worktrees/optional-since`). Base: `5212f9d`.

## Objetivo

O autor decidiu, na revisão, que o campo `since` das regras é desnecessário em toda a família, por enquanto. O coordenador já tirou o `since` das 405 regras nas worktrees das specs (`ecson-rev`, `unquery-rev`, `crud-rev`, ainda não integradas). O site precisa aceitar regras sem `since`.

## O que mudou

- Validação: obrigatórios agora são `code`, `requirement` e `text`. `since` presente continua validado (texto e SemVer).
- Sem `since`, nada de "since" no site, no Markdown simples, no `llms-full.txt`; no SQLite, a coluna fica nula. Cálculo único em `ruleSince()` (`parse.ts`).
- Fixture: a regra `BETA_ONE` ficou sem `since`; testes novos para o site, o Markdown simples, o `llms-full.txt`, o SQLite e a validação.
- O teste de ponta a ponta aceita `LINGODATA_SOURCE_ROOT` (padrão `~/repos`).
- README (nova seção "Formato das regras"), esquema do SQLite, design e decisão 30.

## Resultado

- Build com as specs sem `since` (`LINGODATA_SOURCE_ROOT=/tmp/lingodata-src`, symlinks `scaleblocks/{ecson,unquery,crud}` para as worktrees `*-rev`): 10 specs, 46 seções, 405 regras, 29 `rule-ref`, 335 referências, 0 erros e 0 avisos; 48 páginas; 0 links quebrados. Nenhum `since <versão>` no `dist/` (as ocorrências de "since" que restam são prosa das specs e a regra CSS `.ld-since`); SQLite com 405 regras e 0 `since` preenchidos.
- Geração contra `~/repos` (specs ainda com `since`): 0 erros e 0 avisos; as regras mostram `since` como antes.
- Testes: 187 unitários; 2 de ponta a ponta contra as worktrees e contra `~/repos`; `typecheck` limpo.

## Pendências

- Quando as worktrees das specs forem integradas, o build normal (`LINGODATA_SOURCE_ROOT=~/repos`) passa a sair sem `since` sem nenhuma mudança no site.
- Se o `since` não voltar, dá para tirar a classe `.ld-since` e o campo do SQLite numa limpeza futura.
