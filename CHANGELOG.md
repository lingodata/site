# Changelog

## 2026-11-30: seletor na barra superior, home nova e GitHub Pages

Detalhes em [docs/changelog/2026-11-30-navbar-home-pages.md](docs/changelog/2026-11-30-navbar-home-pages.md).

- Seletor de specs na barra superior, ao lado do título (no celular, no alto do menu), com teclado e aria; a barra lateral só lista as seções da spec escolhida.
- Título LingoData; URL `https://lingodata.3gr.am`, `CNAME` e redirecionamento de `/<spec>` para a primeira seção.
- Home nova em MDX (diagrama, cartões com versão e status, exemplos das specs, implementações de referência, licença).
- Workflow de publicação no GitHub Pages; CRUD em `lingodata/crud`; licença Apache 2.0 no rodapé e em `NOTICE`.
- Astro 7.4.13, Starlight 0.43.2; testes de navegador com Playwright.

## 2026-11-13: ESType

Detalhes em [docs/changelog/2026-11-13-estype.md](docs/changelog/2026-11-13-estype.md).

- Spec ESType (`lingodata/estype`) como tópico próprio, depois da ECSON; referências da CRUD à ESType viram link.

## 2026-11-13: links para códigos de erro e de Warning

Detalhes em [docs/changelog/2026-11-13-code-links.md](docs/changelog/2026-11-13-code-links.md).

- Cada código de erro ou de Warning definido nas tabelas `Code` (ou em prosa) ganha âncora, e toda menção `` `CODE` `` vira link para a definição, em qualquer spec e dentro das regras.
- Regras citadas sem qualificação que existem em uma única outra spec viram link; em mais de uma, aviso de ambiguidade.
- Tabela `codes` e referências `kind = 'code'` no SQLite.

## 2026-11-12: `since` opcional

Detalhes em [docs/changelog/2026-11-12-optional-since.md](docs/changelog/2026-11-12-optional-since.md).

- `since` deixou de ser obrigatório nas regras; quando presente, continua validado como SemVer.
- Regras sem `since` saem sem versão no site, no Markdown simples, no `llms-full.txt` e com `since` nulo no SQLite.

## 2026-11-11: versão de revisão, busca e home por tópico

Detalhes em [docs/changelog/2026-11-11-review-search-home.md](docs/changelog/2026-11-11-review-search-home.md).

- Versão de revisão com anotações do Hypothesis num grupo privado (`LINGODATA_REVIEW=1` e `LINGODATA_HYPOTHESIS_GROUP`); sem a variável, nenhum script de terceiros.
- Título da aba e resultados da busca com o nome da spec (`Base · 1. Overview`), sem mudar o H1.
- Página inicial agrupada por tópico e grupo de `nav`.

## 2026-11-06: tópicos na barra lateral

Detalhes em [docs/changelog/2026-11-06-sidebar-topics.md](docs/changelog/2026-11-06-sidebar-topics.md).

- Cada família (ECSON, UnQuery, CRUD API) é um tópico do `starlight-sidebar-topics`, com barra lateral própria, a partir de `nav` do `specs.config.yaml`, escolhido num seletor em dropdown (`starlight-sidebar-topics-dropdown`). A home continua listando todas as specs.
- Favicon servido a partir de `static/`, copiado para `public/` a cada geração.
- `--site-url` e `LINGODATA_SITE_URL` chegam ao `site` do Astro pelo mesmo caminho (`src/generated/astro.json`).
- Build e testes numa máquina só com Bun (>= 1.3.3).
- Modo remoto com um clone por repositório e commit (3 clones em vez de 10).

## 2026-11-06

Site v1. Detalhes em [docs/changelog/2026-11-06-site-v1.md](docs/changelog/2026-11-06-site-v1.md).

- Gerador das specs (ECSON, UnQuery e CRUD API) com validação, resolução de referências e mapa de links legados, em modo local ou por clones esparsos.
- Saídas: site Starlight (48 páginas, 0 links quebrados), Markdown por spec, `llms.txt`, `llms-full.txt`, `lingodata.sqlite` e `manifest.json`.
- Build real com 10 specs, 405 regras e 337 referências; 2 avisos de conteúdo em Views.
- Documentação: README, `docs/decisions.md` e `docs/sqlite-schema.md`.
- 2026-11-30: deploy com deploy keys só de leitura para os repos privados das specs (no lugar do token)
