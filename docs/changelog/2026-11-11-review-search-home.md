# Versão de revisão, nome da spec na busca e home por tópico

Data: 2026-11-11. Branch: `feat/review-search-home` (worktree `~/repos/scaleblocks/.worktrees/review-search-home`). Base: `5af50e1`.

## Objetivo

Três pedidos do coordenador: uma versão do site para revisão com anotações do Hypothesis num grupo privado; o nome da spec no título das páginas e nos resultados da busca, porque títulos como "1. Overview" se repetem; e a página inicial agrupada por tópico.

## O que mudou

- **Revisão com Hypothesis.** Com `LINGODATA_REVIEW=1` e `LINGODATA_HYPOTHESIS_GROUP`, todas as páginas carregam o cliente do Hypothesis com a barra aberta, destaques sempre visíveis e o grupo como único grupo (`group` e `groupsAllowlist`). Sem a variável, nenhum script de terceiros. Lógica em `src/site/review.ts`, ligada no `head` do Starlight pelo `astro.config.mjs`.
- **Canonical.** O Starlight já escreve `<link rel="canonical">` a partir do `site`; documentado que as anotações se prendem à URL da página e que um build de revisão deve ter `LINGODATA_SITE_URL`.
- **Título e busca.** `<title>` e `og:title` viram `Base · 1. Overview`; o Pagefind mostra o mesmo título nos resultados. O H1 não muda.
- **Home.** Uma seção por tópico e uma subseção por grupo de `nav`, cada uma com a tabela das suas specs.

## Decisões

Itens 26 a 29 de `docs/decisions.md`. Principais:

- "Grupo de foco" implementado com a opção `group` do cliente; a opção `focus` da documentação só aceita usuário.
- `LINGODATA_REVIEW` lida só pelo Astro; valores aceitos `1`, `0` ou vazio; ID de grupo validado.
- Título da busca por `data-pagefind-meta="title"` com conteúdo num elemento oculto e ignorado pelo índice.

## Resultado

- Build normal (`LINGODATA_SOURCE_ROOT=~/repos bun run build`): 10 specs, 46 seções, 405 regras, 0 erros e 0 avisos do gerador; 48 páginas; 0 links quebrados; nenhuma referência a `hypothes.is` no `dist/`.
- Build de revisão (com `LINGODATA_REVIEW=1`, grupo `myRNybBr` e URL do site): as 48 páginas carregam o Hypothesis; canonical presente; 0 links quebrados. Com `LINGODATA_REVIEW=1` e grupo vazio: aviso e nenhum script.
- Testes: 185 unitários e 2 de ponta a ponta passando; `typecheck` limpo.
- Navegador (Playwright, servidores estáticos nas portas 4333 e 4334, já encerrados): 12 conferências passando. No build de revisão, a barra do Hypothesis abre no grupo `myRNybBr` e pede login ("Group unavailable… You may need to log in"), o esperado para um grupo privado sem sessão; no build normal, nenhuma requisição a outro host. Título `Base · 1. Overview | Lingo Data` com H1 `1. Overview`; a busca por "overview" mostra `HTTP · 1. Overview`, `MCP · 1. Overview` e `Base · 1. Overview`; a home mostra ECSON, UnQuery e CRUD API (Base, Extensions, Protocols).
- O grupo existe na API do Hypothesis: `lingodata-review`, privado (conferido com o token local, que não foi gravado).

## Aprendizados

- O cliente do Hypothesis lê `group` do JSON de configuração como grupo de link direto; `focus` filtra por usuário.
- O Starlight já emite canonical quando há `site`; o Hypothesis usa esse link para identificar o documento.
- No Pagefind, `data-pagefind-ignore` tira o texto do índice mas mantém metadados; no atributo `data-pagefind-meta="chave:valor"`, a vírgula separa metadados.

## Pendências

- Conferir logado no Hypothesis que a barra mostra só o grupo `lingodata-review` e que anotar funciona (precisa da conta do autor).
- Definir a URL publicada da versão de revisão; sem ela, as anotações ficam presas ao host que servir as páginas.
- O cliente do Hypothesis também chama `sentry.io` (relatório de erros do próprio cliente), só no build de revisão.

## Próximos passos

- Integrar `feat/review-search-home`.
- Publicar o build de revisão com `LINGODATA_SITE_URL` definitiva e convidar os revisores para o grupo.
