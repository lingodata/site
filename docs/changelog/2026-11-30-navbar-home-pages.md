# Seletor na barra superior, home nova e publicação no GitHub Pages

Data: 2026-11-30. Branch: `feat/navbar-home-pages` (worktree `~/repos/lingodata/.worktrees/site-home`). Base: `a63ed30` (`origin/main`).

## Objetivos

1. Mover o seletor de specs da barra lateral para a barra superior, no desktop e no celular, com teclado e aria.
2. Título "LingoData", sem espaço, em todo lugar.
3. Publicar no GitHub Pages em `lingodata.3gr.am`, com redirecionamento das raízes das specs.
4. Uma home melhor.

Pedidos que chegaram durante a sessão: licença Apache 2.0 com copyright 2026 Gustavo Gondim; CRUD em `lingodata/crud` (no lugar de `scaleblocks/crud`); secret obrigatório enquanto as libs forem privadas.

## O que mudou

- Dependências: Astro 7.4.7 para 7.4.13, Starlight 0.42.10 para 0.43.2, astro-mermaid 2.2.0 para 2.2.1, mermaid 12.3.0 para 12.4.0; `starlight-sidebar-topics` 0.9.0 já era a última. Novo: `@playwright/test` 1.65.1. Saiu: `starlight-sidebar-topics-dropdown`. Changelogs conferidos: o Starlight 0.43 passou a respeitar o `scopedStyleStrategy` do Astro (padrão `attribute`), o que exige repassar atributos quando um componente passa `class` para um filho (feito no `TopicsMenu`); as versões de patch do Astro e do mermaid não têm mudança que afete o site.
- Seletor de specs: `TopicsMenu.astro`, `Header.astro` e `Sidebar.astro` (decisão 35). A barra lateral só lista as seções da spec escolhida.
- Título `LingoData` em `specs.config.yaml`, no `astro.config.mjs`, no README e no CSS. O texto das specs é de cada repositório e não mudou aqui (as specs já usam "LingoData").
- URL `https://lingodata.3gr.am` em `site.url`, `static/CNAME`, redirecionamentos gerados (decisão 36): `/ecson`, `/estype` e `/unquery` vão para `introduction/`; `/base`, `/http` e `/mcp` para `overview/`; `/async`, `/metadata`, `/relationships`, `/schema` e `/views` para a seção única de cada uma.
- CRUD em `lingodata/crud` (8 specs). O modo local espera `~/repos/lingodata/crud`; até ele ter commits, o build usa um diretório com links simbólicos (`/tmp/ld-sources`, ver README).
- Home: `src/home/index.mdx` com hero, diagrama (`SpecDiagram.astro`), cartões com versão e status (`SpecCard.astro`), exemplos em abas (valor ECSON, schema ESType, filtro UnQuery, requisição CRUD por HTTP e por MCP, todos copiados das specs), implementações de referência, saídas para ferramentas (`llms.txt`, `llms-full.txt`, SQLite, `manifest.json`), tabelas de todas as specs e licença (decisão 37). `<title>` da home: "LingoData: open specifications for data interoperability" (antes saía "LingoData | LingoData").
- Rodapé com a licença em toda página; `NOTICE` (decisão 40).
- Workflow `.github/workflows/deploy.yml` (decisão 38), validado com `actionlint`.
- Testes de navegador (decisão 39) e script `test:e2e` com gerador e navegador.

## Resultado

- Build final com `LINGODATA_SOURCE_ROOT=/tmp/ld-sources LINGODATA_SITE_URL=https://lingodata.3gr.am`: 11 specs, 52 seções, 528 regras, 29 rule-refs, 634 referências; 0 erros, 0 avisos (nenhum exemplo da home divergente); 54 páginas mais 11 redirecionamentos; 0 links quebrados.
- Com `LINGODATA_SOURCE_ROOT=~/repos`, o build falha só porque `~/repos/lingodata/crud` ainda não tem commits (o autor está criando o repositório).
- Modo remoto do gerador conferido com a CRUD ainda em `scaleblocks/crud` (config temporária): 4 clones, mesmos números.
- Testes: 206 unitários; 2 de ponta a ponta do gerador; 42 de navegador (desktop e mobile), mais 6 de prints.
- Prints em `/tmp/ld-home/`: `home-desktop-light.png`, `home-desktop-dark.png`, `home-mobile-light.png`, `home-mobile-dark.png`, `selector-desktop.png`, `selector-mobile.png`.

## Aprendizados

- Astro 7 detecta agentes de IA e manda `astro preview` para segundo plano (com saída JSON); `--ignore-lock` mantém o servidor em primeiro plano e permite várias instâncias.
- Na publicação por GitHub Actions o arquivo `CNAME` é ignorado; o domínio é configurado em Settings > Pages, antes do DNS.
- O Header do Starlight corta o título com `overflow: clip`: qualquer coisa com lista flutuante precisa ficar fora desse contêiner.
- Em MDX, blocos de código cercados podem ter recuo (dentro de `<TabItem>`), porque o MDX desliga o código por recuo.

## Pendências e próximos passos

- Autor: publicar `lingodata/crud`, ativar o Pages, DNS no Cloudflare e secret (passo a passo no README, seção "Publicação").
- Quando `~/repos/lingodata/crud` tiver commits, rodar `LINGODATA_SOURCE_ROOT=~/repos bun run build` e apagar `/tmp/ld-sources`.
- Os links das implementações de referência na home dão 404 para visitantes enquanto os repositórios das libs forem privados; a home diz isso.
- Workflow nos repositórios das specs para disparar `repository_dispatch` (`specs-updated`).
