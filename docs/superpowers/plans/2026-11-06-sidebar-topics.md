# Plano: tópicos na barra lateral e pendências do site v1

Data: 2026-11-06. Branch: `feat/sidebar-topics` (worktree `~/repos/scaleblocks/.worktrees/sidebar-topics`). Base: `0638c40`.

## Objetivo

Cada família (ECSON, UnQuery, CRUD API) vira um tópico do `starlight-sidebar-topics`, com barra lateral própria, a partir de `nav` do `specs.config.yaml`. Junto, quatro pendências do site v1: favicon, scripts sob Bun, `--site-url` no Astro e clone único por repositório no modo remoto.

## Tarefas

1. **Configuração.** Cada item de primeiro nível de `nav` é um tópico. `collapsed` no primeiro nível vira erro (um tópico não recolhe). O fixture passa `collapsed` para o subgrupo. Teste primeiro.
2. **Gerador: tópicos.** `renderSidebar` passa a devolver tópicos `{ label, link, items }`, com `link` na primeira página do tópico. O gerador escreve `src/generated/astro.json` com `title`, `site` e `topics` no lugar de `sidebar.json`. Teste primeiro.
3. **Astro.** Instalar `starlight-sidebar-topics` 0.9.0 (versão exata). `astro.config.mjs` lê `astro.json` e passa os tópicos ao plugin. Sem `astro.json` (gerador não rodou), usa o título e a URL da configuração e não liga o plugin. A home é `splash`, sem barra lateral, então fica fora dos tópicos sem `exclude`.
4. **URL do site.** O gerador resolve a URL (`--site-url`, depois `LINGODATA_SITE_URL`, depois `site.url`), valida (vazia ou `http(s)` absoluta) e grava em `astro.json`. O Astro usa esse valor. Se `LINGODATA_SITE_URL` no build do Astro diferir do valor gerado, o build falha com mensagem clara. Teste primeiro.
5. **Favicon.** Diretório versionado `static/` copiado para `public/` a cada geração, com `static/favicon.svg`. Arquivo gerado com o mesmo caminho de um estático é erro. Teste primeiro.
6. **Bun.** Reproduzido: sem Node no PATH, o `bun run` cria um `node` que aponta para o Bun, então o gerador roda; o que falha é o `astro build` no Bun 1.2.19 (`DecompressionStream is not defined`, existe a partir do Bun 1.3.3) e o `node --test`. Ajuste: requisito Bun >= 1.3.3; `test` e `test:e2e` passam por um executor que usa `bun test` no Bun e `node --test` no Node. Conferir com PATH só com Bun.
7. **Modo remoto.** Um `ls-remote` por repositório e ref, um clone esparso por repositório e sha com os caminhos de todas as specs dele, em `.cache/sources/<repo>/<sha>`. O marcador guarda os caminhos; o cache é reaproveitado quando cobre todos os caminhos pedidos. Caminho ausente é erro só da spec dele. Teste primeiro.
8. **Conferência.** Build local e remoto, testes, typecheck, navegador (troca de tópico, barras laterais, home, links entre tópicos, busca). README, `docs/decisions.md`, changelog.
