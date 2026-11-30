# Tópicos na barra lateral e pendências do site v1

Data: 2026-11-06. Branch: `feat/sidebar-topics` (worktree `~/repos/scaleblocks/.worktrees/sidebar-topics`). Base: `0638c40`. Plano: `docs/superpowers/plans/2026-11-06-sidebar-topics.md`.

## Objetivo

O autor não quer tudo concentrado no mesmo site: cada família (ECSON, UnQuery, CRUD API) passa a ser um tópico com barra lateral própria, via `starlight-sidebar-topics`, com tópicos e grupos vindos do `specs.config.yaml`. Junto, quatro pendências do site v1: favicon com 404, scripts sob Bun, `--site-url` fora do Astro e um clone por spec no modo remoto.

## O que mudou

- **Tópicos.** Cada item de primeiro nível de `nav` vira um tópico: ECSON, UnQuery e CRUD API (grupos Base, Extensions e Protocols). O gerador escreve `src/generated/astro.json` (título, URL e tópicos) no lugar de `sidebar.json`; o `astro.config.mjs` passa os tópicos ao plugin 0.9.0. O link de cada tópico é a primeira página dele. `collapsed` num tópico e tópico sem spec viraram erro de configuração.
- **Página inicial.** Continua listando as 10 specs, sem tópico: o modelo `splash` não tem barra lateral e o plugin ignora essas páginas, então a opção `exclude` não foi necessária.
- **Favicon.** Novo diretório versionado `static/`, copiado para `public/` a cada geração; `static/favicon.svg` é o favicon padrão do Starlight (o mesmo do site 0.1). Arquivo de `static/` que colide com um gerado é erro.
- **URL do site.** O gerador resolve `--site-url`, `LINGODATA_SITE_URL` e `site.url`, valida e grava em `astro.json`; o Astro usa esse valor. Variável divergente no `astro build` interrompe o build. `site.url` inválida também é erro.
- **Bun.** Requisito passou a Bun >= 1.3.3. `test` e `test:e2e` usam `test/run.ts` (`node --test` no Node, `bun test` no Bun). `~` em `--source-root` lê `HOME` primeiro.
- **Modo remoto.** Um clone esparso por repositório e sha, com os diretórios de todas as specs dele, em `.cache/sources/<repo>/<sha>`. 3 clones em vez de 10.

## Ajuste: seletor em dropdown (2026-11-07)

A pedido do autor, a lista de tópicos virou um dropdown com `starlight-sidebar-topics-dropdown` 0.7.1, conforme o getting started oficial (decisão 25). Build local: 48 páginas, 0 links quebrados; 178 testes unitários e 2 de ponta a ponta passando; `typecheck` limpo. Navegador (Playwright, desktop 1400x900 e celular 390x844, servidor estático na porta 4332): 55 conferências passando. O botão mostra o tópico atual em cada família; o menu abre fechado, lista os 3 tópicos com o atual marcado e troca de tópico; a lista antiga do plugin sumiu; a home segue sem barra lateral; um link entre tópicos atualiza o dropdown; clique fora fecha o menu. Esc não fecha (o componente não trata a tecla).

Aprendizado: o `astro preview` do Astro 7 registra um servidor por projeto; com um preview já aberto desta worktree, `astro preview --port` só informa o existente. Para conferir sem tocar no preview de outra pessoa, usar um servidor estático sobre `dist/`.

## Decisões

Itens 19 a 24 de `docs/decisions.md` (o 16 foi substituído pelo 23). Principais:

- Tópicos saem de `nav`, sem chave nova na configuração.
- Home fora dos tópicos pelo modelo `splash`, sem `exclude`.
- `astro.json` como fonte única de título, URL e tópicos para o Astro.
- `static/` para arquivos estáticos escritos à mão; `public/` segue inteiramente gerado.
- Scripts continuam chamando `node`; o `bun run` resolve `node` para o Bun quando não há Node.

## Resultado

- Build local (`LINGODATA_SOURCE_ROOT=~/repos bun run build`): 10 specs, 46 seções, 405 regras, 29 `rule-ref`, 337 referências, 0 erros e 0 avisos do gerador (os 2 avisos de Views do v1 sumiram com a mudança do texto na origem). Astro: 48 páginas. `check-links`: 0 links quebrados.
- Build remoto a frio (`bun run build` sem variável): 26 s no total, gerador 23 s a frio e 6 s com cache, 3 clones. `dist/` idêntico ao do modo local, exceto `manifest.json` (horário e `mode`) e `lingodata.sqlite`.
- Só com Bun no PATH: build, testes e ponta a ponta passam no Bun 1.3.3 e 1.4.4. No Bun 1.2.19 o `astro build` falha (`DecompressionStream`).
- `--site-url https://specs.example.org/` chega ao sitemap e ao `llms.txt`; `LINGODATA_SITE_URL` divergente no `astro build` para com mensagem.
- Testes: 178 unitários e 2 de ponta a ponta passando no Node e no Bun; `typecheck` limpo.
- Navegador (Playwright, Chromium headless, preview na porta 4331): 27 conferências passando. Home sem barra lateral e com as 10 specs; favicon 200; em cada tópico, lista ECSON, UnQuery e CRUD API com o atual destacado e barra só com as páginas dele; CRUD API com Base, Extensions (Async, Metadata, Relationships, Schema, Views) e Protocols (HTTP, MCP); paginação para na fronteira do tópico; links Base para ECSON e HTTP para UnQuery mudam o tópico e a âncora existe; a busca encontra páginas de outros tópicos e o resultado abre no tópico certo; no celular os 3 tópicos aparecem no menu.

## Aprendizados

- O `starlight-sidebar-topics` só procura o tópico de páginas com barra lateral; página sem tópico e sem `exclude` derruba o build com erro.
- O plugin marca o tópico atual com a classe `starlight-sidebar-topics-current`, sem `aria-current`; o dropdown usa `starlight-sidebar-topics-dropdown-current-item`.
- O `bun run` cria um `node` apontando para o Bun quando o Node não está no PATH; a falha "só com Bun" era do runtime (Bun 1.2 sem `DecompressionStream`), não dos scripts.
- O `homedir()` do Bun não acompanha `HOME` alterado em tempo de execução.
- O Astro 7 roda o `astro preview` destacado do terminal (com `astro preview stop`); para não derrubar o preview de outra pessoa, encerrar pelo pid.

## Pendências

- Os títulos das páginas repetem entre specs ("1. Overview", "2. References"), e os resultados da busca não dizem de qual spec vem a página. Dá para incluir o nome da spec no título ou nos metadados do Pagefind.
- A home é uma tabela única; agrupar por tópico ficaria coerente com a barra lateral.
- No dropdown, Esc não fecha o menu e o item do tópico atual quase não se destaca no menu aberto (o botão já mostra o tópico atual).
- Tópicos sem ícone ou selo (a configuração poderia aceitar `icon` e `badge` do plugin).
- Os 3 `ls-remote` e os clones do modo remoto rodam em sequência; dá para paralelizar.
- Pendências do v1 que seguem: ABNF sem destaque, âncoras duplicadas no `llms-full.txt`, avisos do Astro (coleção `i18n` vazia, bundle do mermaid acima de 500 kB).

## Próximos passos

- Integrar o branch `feat/sidebar-topics` (coordenador).
- Quando a extensão `async` sair da CRUD, mover a spec em `nav` e `specs`; nenhuma mudança de código é necessária.
