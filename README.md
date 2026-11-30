# LingoData: site das specs

Site, gerador e saídas (site Starlight, SQLite, markdown por spec e `llms.txt`) das specs da família LingoData: ECSON, ESType, UnQuery e CRUD API (Base, extensões e protocolos).

As specs vivem nos repositórios de cada família; este repositório as reúne por clone parcial, por spec e por ref. O gerador lê as specs, valida o conteúdo, resolve as referências entre regras e seções e escreve os arquivos que o Astro (Starlight) transforma em site. Design: `docs/superpowers/specs/`.

## Requisitos

- Node 24 ou Bun 1.3.3 ou mais recente. Tudo roda nos dois, inclusive numa máquina só com Bun: os scripts chamam `node`, e o `bun run` aponta `node` para o próprio Bun quando não há Node instalado. O Bun 1.2 roda o gerador, mas não o `astro build` (falta `DecompressionStream`, que chegou no Bun 1.3.3).
- git. No modo remoto, o git precisa ter acesso aos repositórios das specs (`lingodata/ecson`, `lingodata/estype`, `lingodata/unquery`, `lingodata/crud`); os três primeiros são privados até as bibliotecas saírem no npm.

## Instalação

```bash
bun install
```

## Comandos

Modo local (lê a árvore de trabalho de checkouts locais, em `<dir>/<owner>/<name>`):

```bash
LINGODATA_SOURCE_ROOT=~/repos bun run build
```

O `build` encadeia vários comandos, então a variável de ambiente é a forma de escolher o modo local nele. A opção `--source-root` serve para o gerador chamado direto (`bun run generate --source-root ~/repos`).

Modo remoto (sem `LINGODATA_SOURCE_ROOT`): um clone raso, parcial e esparso por repositório e commit, com os diretórios de todas as specs daquele repositório, guardado em `.cache/sources/<repo>/<sha>` (`lingodata/crud` vira `lingodata_crud`) e reaproveitado enquanto o sha da ref não muda e o clone cobre os diretórios pedidos. As 11 specs atuais fazem 4 clones (`lingodata/ecson`, `lingodata/estype`, `lingodata/unquery` e `lingodata/crud`).

```bash
bun run build
```

Os demais comandos:

- `bun run dev`: gera e abre o servidor de desenvolvimento do Astro (aceita `LINGODATA_SOURCE_ROOT`).
- `bun run preview`: serve o `dist/` já construído.
- `bun run generate`: só a etapa do gerador, sem o Astro.
- `bun run check-links`: confere os links internos de `dist/`.
- `bun run test`: testes unitários (`test/run.ts` roda `test/*.test.ts` com `node --test` no Node e com `bun test` no Bun).
- `bun run test:e2e`: teste de ponta a ponta com as specs reais (precisa dos checkouts locais; também confere a execução sob Bun) e, em seguida, os testes de navegador com Playwright (`test/browser/*.spec.ts`): seletor de specs no desktop e no celular, redirecionamentos, título e home. Ver "Testes de navegador".
- `bun run typecheck`: verificação de tipos (`tsc --noEmit`).
- `bun src/generator/cli.ts generate`: o mesmo gerador executado pelo Bun, com saída idêntica à do Node.

`bun run build` encadeia `generate`, `astro build` e `check-links dist`. Um erro de validação ou um link quebrado interrompe o build.

### Opções do gerador

`cli.ts generate [--root <dir>] [--config <arquivo>] [--source-root <dir>] [--site-url <url>]`

- `--root`: raiz do repositório do site, onde as saídas são escritas (padrão: diretório atual).
- `--config`: arquivo de configuração (padrão: `<root>/specs.config.yaml`).
- `--source-root`: lê as specs de checkouts locais (variável `LINGODATA_SOURCE_ROOT`); sem ela, usa clones esparsos.
- `--site-url`: sobrepõe `site.url` da configuração (variável `LINGODATA_SITE_URL`).

`cli.ts check-links [dist]` confere os links internos do site construído (padrão: `dist`).

### URL do site

- O gerador resolve a URL nesta ordem: `--site-url`, `LINGODATA_SITE_URL`, `site.url`. Ela precisa ser vazia ou uma URL `http(s)` absoluta.
- A URL resolvida vai para o `llms.txt` e para `src/generated/astro.json`, de onde o `astro.config.mjs` tira o `site` do Astro. Assim `--site-url` e a variável têm o mesmo efeito.
- No `bun run build`, use a variável (`LINGODATA_SITE_URL=https://... bun run build`), porque o comando encadeia vários passos. Com o gerador chamado direto, vale `bun run generate --site-url https://...` seguido de `astro build`.
- Se `LINGODATA_SITE_URL` estiver definida no `astro build` com valor diferente do usado pelo gerador, o build para com uma mensagem pedindo para gerar de novo.
- Sem URL, o `llms.txt` usa caminhos a partir da raiz e o Astro pula o sitemap.
- A URL publicada é `https://lingodata.3gr.am` (em `site.url`), sem caminho base. O domínio vai em `static/CNAME`, copiado para `public/CNAME` e daí para `dist/CNAME`; na publicação por GitHub Actions o GitHub ignora esse arquivo e usa o domínio das configurações do Pages (ver "Publicação").

### Testes de navegador

- `playwright.config.ts` define dois projetos, `desktop` (1280×800) e `mobile` (Pixel 7, com toque), ambos no Chromium. Instale o navegador uma vez com `bunx playwright install chromium`.
- `test/browser/serve.ts` serve o `dist/` com `astro preview --ignore-lock` na porta 4391 (ou `LINGODATA_E2E_PORT`), o que deixa cada worktree rodar a própria instância. Sem `dist/`, ele gera o site antes (respeitando `LINGODATA_SOURCE_ROOT`). O `--ignore-lock` mantém o servidor em primeiro plano: sem ele, o Astro 7 manda o `preview` para segundo plano quando detecta um agente de IA, e o Playwright perde o controle do processo.
- Os testes leem `src/generated/astro.json` e `src/generated/specs.json` do último build, então rode `bun run build` antes quando as specs ou a configuração mudarem.
- Prints para revisão: `LINGODATA_SCREENSHOTS=/tmp/ld-home npx playwright test screenshots` grava a home nos temas claro e escuro e o seletor aberto, no desktop e no celular.

### Versão de revisão (Hypothesis)

```bash
LINGODATA_REVIEW=1 LINGODATA_HYPOTHESIS_GROUP=myRNybBr LINGODATA_SITE_URL=https://<host-publicado>/ bun run build
```

- Com `LINGODATA_REVIEW=1` e um grupo em `LINGODATA_HYPOTHESIS_GROUP`, toda página carrega o cliente do [Hypothesis](https://web.hypothes.is/) (`https://hypothes.is/embed.js`) com a barra aberta, os destaques sempre visíveis e o grupo como único grupo da barra (opções `group` e `groupsAllowlist`).
- Sem `LINGODATA_REVIEW`, ou com o grupo vazio, nenhuma página carrega script de terceiros. `LINGODATA_REVIEW=1` sem grupo avisa no build e segue sem Hypothesis.
- O grupo é privado: quem revisa precisa entrar na conta do Hypothesis e ser membro do grupo. Nenhum token vai para o repositório nem para o site.
- As anotações se prendem à URL da página. O Hypothesis usa o `<link rel="canonical">`, que o Starlight escreve a partir do `site` (a URL do site, ver acima). Com `LINGODATA_SITE_URL` definida, as anotações sobrevivem à troca de host (um preview local, outro domínio); sem ela, se prendem ao endereço de quem serve as páginas, e o build avisa. Mudar o caminho de uma página (o `slug` da seção) separa a página das anotações antigas.

## Saídas

Em `dist/` (publicação):

- `/<spec>/<slug>/`: uma página por seção (`03-general-rules.md` vira `/base/general-rules/`). O título da aba e o título nos resultados da busca levam o `refName` da spec (`Base · 1. Overview`); o título da página (H1) fica como na origem.
- `/`: a página inicial (ver "Página inicial").
- `/<spec>/`: redireciona para a primeira página da spec (`/ecson/` vai para `/ecson/introduction/`, `/base/` para `/base/overview/`). São páginas estáticas do `redirects` do Astro, com `meta refresh`, `link rel="canonical"` na URL do site e um link para o destino. O gerador monta a lista a partir de `specs` (a primeira seção de cada spec) e a grava em `src/generated/astro.json`; nada fica escrito à mão. Funciona com e sem barra final (o GitHub Pages leva `/ecson` para `/ecson/`).
- `/<spec>.md`: a spec inteira em Markdown simples.
- `/llms.txt` e `/llms-full.txt`: índice e conteúdo completo para modelos de linguagem.
- `/lingodata.sqlite`: banco com specs, seções, títulos, regras e referências (esquema em `docs/sqlite-schema.md`).
- `/manifest.json`: origem de cada spec (repositório, ref, sha, modo, flag `dirty`) e horário da geração.

O gerador escreve em `src/content/docs/` (páginas), `src/generated/` (`astro.json`, com título, URL, tópicos da barra lateral e redirecionamentos; `specs.json`, com versão, status e primeira página de cada spec, lido pela home; e `report.json`) e `public/` (os arquivos acima). Esses caminhos, mais `.cache/`, `dist/` e `.astro/`, são ignorados pelo git. O gerador nunca escreve nos diretórios das specs.

`public/` é apagado e refeito a cada geração. Arquivos estáticos escritos à mão, como o `favicon.svg` e o `CNAME`, ficam em `static/` (versionado) e são copiados para `public/` a cada geração, com o mesmo caminho relativo. Um arquivo de `static/` com o caminho de um arquivo gerado (por exemplo `static/llms.txt`) é erro.

`src/generated/report.json` traz os erros, os avisos e as estatísticas da última execução. Se houver erro, nada é gravado além dele.

## Configuração (`specs.config.yaml`)

- `site`: `title`, `description` e `url` (pode ser vazio).
- `nav`: árvore da navegação lateral. Cada item tem `label` e `specs` (lista de nomes) ou `groups` (itens aninhados). Toda spec configurada deve aparecer exatamente uma vez.
  - Cada item de primeiro nível é um **tópico** do [`starlight-sidebar-topics`](https://starlight-sidebar-topics.netlify.app/): a família aparece no seletor de specs da barra superior, ao lado do título (ver "Seletor de specs"), e tem barra lateral própria, só com as próprias páginas. O link do tópico leva à primeira página dele, na ordem de `nav`. Um tópico não aceita `collapsed` e precisa ter ao menos uma spec.
  - Dentro de um tópico, `groups` viram grupos da barra lateral (com `collapsed` opcional). Um item com uma só spec e sem subgrupos lista as seções direto; com várias specs, cada spec vira um grupo com o `refName`.
  - A página inicial não pertence a nenhum tópico: ela usa o modelo `splash` do Starlight, sem barra lateral, e lista todas as specs, agrupadas pela mesma árvore `nav` (ver "Página inicial").
  - Para mudar a divisão (por exemplo, tirar `async` da CRUD API), basta editar `nav` e `specs`; nada de tópico está fixo no código.
- `specs`: lista com, para cada spec, `name` (usado na URL e igual ao `name` do `spec.yaml`), `refName` (nome usado nas referências textuais, como `Base`), `repo` (`owner/nome`), `path` (diretório da spec dentro do repositório) e `ref` (branch ou tag).
- `baseSpec`: nome da spec que faz o papel de Base na checagem do campo `base` das demais (padrão: `base`).
- `gitBase`: prefixo dos endereços de clone (padrão: `https://github.com/`).
- `legacyLinks`: mapa de links antigos (site 0.1) para os caminhos novos, lista de `{ from, to }`. A correspondência é exata primeiro; depois vale o prefixo de caminho mais longo, mantendo o restante e o hash. O mapa pode ficar vazio.

Exemplo do mapa em uso:

```yaml
legacyLinks:
  - from: /base/terminology/#slug
    to: /base/terminology/#26-general-terminology
  - from: /base/general/
    to: /base/general-rules/
```

Com ele, `/base/general/#313-resource-ids` vira `/base/general-rules/#313-resource-ids`.

## Seletor de specs

O seletor de specs (os tópicos de `nav`: ECSON, ESType, UnQuery, CRUD API) fica na barra superior, ao lado do título. O componente é próprio (`src/components/TopicsMenu.astro`) e lê os dados do `starlight-sidebar-topics` (`Astro.locals.starlightSidebarTopics`); o `starlight-sidebar-topics-dropdown` saiu, porque só funciona dentro da barra lateral e não trata Esc nem setas.

- `src/components/Header.astro` substitui o Header do Starlight: o mesmo conteúdo e a mesma grade, com o seletor depois do título. O título fica num contêiner com `overflow: clip` (para não cobrir a busca em telas estreitas), por isso o seletor fica fora dele, senão a lista seria cortada.
- `src/components/Sidebar.astro` repete o seletor no alto da barra lateral só em telas pequenas (`md:sl-hidden`), onde a barra lateral é o menu do celular. No desktop, a barra lateral só lista as seções do tópico atual.
- Em telas pequenas, o seletor do Header só aparece em páginas sem barra lateral (a home); nas demais, ele está no menu.
- Na home, que não tem tópico, o botão diz "Specs" e nenhum item fica marcado.
- Acessibilidade (padrão "disclosure" de navegação do WAI-ARIA): `nav` com `aria-label="Specifications"`, botão com `aria-expanded` e `aria-controls`, nome acessível "Specification: <tópico>", item atual com `aria-current="true"`. Teclado: Enter ou Espaço abrem e fecham; seta para baixo ou para cima abrem e levam ao item atual (ou ao último); setas, Home e End andam pela lista; Esc fecha e devolve o foco ao botão (no celular, sem fechar o menu inteiro); o foco saindo da lista ou um clique fora fecham. A rotação da seta respeita `prefers-reduced-motion`.

## Página inicial

A home é escrita à mão em MDX, em `src/home/index.mdx` (fora de `src/content/docs/`, que é gerado). O gerador a copia para `src/content/docs/index.mdx` e:

- troca o marcador `{/* lingodata:specs */}` pelas tabelas de todas as specs (versão, status, origem e Markdown), agrupadas como `nav`, um nível abaixo do `##` do modelo;
- escreve `src/generated/specs.json` (nome, `refName`, título, versão, status, revisão MCP, primeira página e Markdown de cada spec), lido pelos componentes `src/components/home/SpecCard.astro` (cartão com uma linha escrita à mão, versão e status do `spec.yaml` e link para a introdução) e `SpecDiagram.astro` (diagrama de como as specs se encaixam, em HTML e CSS);
- confere cada bloco de código do modelo: todo exemplo da home é copiado de uma spec, e um que nenhuma seção contém mais (ignorando espaços e quebras de linha) vira aviso no relatório (`home example not found in any spec`). O teste de ponta a ponta exige zero avisos desse tipo.

Sem `src/home/index.mdx`, o gerador volta à home antiga, em Markdown (`index.md`), só com as tabelas. A home usa componentes do Starlight (`Card`, `CardGrid`, `LinkCard`, `Tabs`) e cores das variáveis do Starlight, legíveis nos temas claro e escuro.

## Publicação (GitHub Pages)

O workflow `.github/workflows/deploy.yml` gera o site no modo remoto (clones esparsos), com `LINGODATA_SITE_URL=https://lingodata.3gr.am`, e publica o `dist/` com `actions/upload-pages-artifact` e `actions/deploy-pages`. Gatilhos: push no `main`, `workflow_dispatch` (botão "Run workflow") e `repository_dispatch` do tipo `specs-updated`.

Repositórios privados: enquanto `lingodata/ecson`, `lingodata/estype` e `lingodata/unquery` forem privados, cada um tem uma deploy key só de leitura (título "lingodata/site build (read-only)"), cuja chave privada fica no secret `LINGODATA_DEPLOY_KEY_<REPO>` deste repositório (o GitHub exige uma chave por repositório). O workflow grava cada chave, cria um host SSH por repositório e reescreve `https://github.com/lingodata/<repo>` para ele com `git config url.<...>.insteadOf`, sem mudar o gerador. Repositório sem chave é clonado por HTTPS (só os públicos; com `GIT_TERMINAL_PROMPT=0` um privado falha na hora). As deploy keys exigem a opção da org `lingodata` que as permite (ligada em 2026-11-30). Quando as libs ficarem públicas, as chaves e os secrets podem sair.

O que fazer uma vez, no GitHub e no Cloudflare, nesta ordem (o GitHub pede o domínio nas configurações antes do DNS, para ninguém publicar outro site no subdomínio):

1. Em `lingodata/site`, Settings > Pages > Build and deployment > Source: **GitHub Actions**.
2. Em Settings > Pages > Custom domain: `lingodata.3gr.am`, e salve. Na publicação por Actions, o GitHub ignora o arquivo `CNAME` do build: o domínio vale pelo que está nas configurações. O `static/CNAME` fica como registro do domínio e para outros hospedeiros.
3. No Cloudflare (zona `3gr.am`): registro `CNAME` com nome `lingodata` e destino `lingodata.github.io`, em modo **DNS only** (nuvem cinza, sem proxy), para o GitHub emitir o certificado HTTPS. Confira com `dig lingodata.3gr.am +noall +answer`.
4. Quando o certificado sair, marque **Enforce HTTPS** em Settings > Pages. Opcional: verifique o domínio `3gr.am` na organização (Settings > Pages da org `lingodata`) para impedir que outro repositório o use.
5. Para cada repositório privado das specs: gere um par `ed25519`, adicione a chave pública como deploy key só de leitura (`gh repo deploy-key add <pub> -R lingodata/<repo>`) e grave a privada como `LINGODATA_DEPLOY_KEY_<REPO>` (`gh secret set ... -R lingodata/site < <chave>`). Feito em 2026-11-30 para `ecson`, `unquery` e `estype`.
6. Rode o workflow uma vez (Actions > Deploy > Run workflow) ou faça push no `main`.
7. Para os repositórios das specs dispararem a publicação: num workflow de cada um, `gh api repos/lingodata/site/dispatches -f event_type=specs-updated`, com um token que tenha escrita em **Contents** de `lingodata/site`.

## Licença

As specs, as implementações de referência e este site são Apache License 2.0, copyright 2026 Gustavo Gondim (`LICENSE` e `NOTICE`). O rodapé de toda página e a home trazem a mesma informação.

## Validação

Erros falham o build; avisos aparecem no relatório e não falham. Toda mensagem traz arquivo, linha e, quando cabe, o código da regra.

Erros:

- configuração inválida (campos ausentes, spec repetida, spec fora da navegação ou navegação com spec desconhecida, `collapsed` num tópico, tópico sem spec, `site.url` que não é vazio nem URL `http(s)` absoluta);
- URL de `--site-url` ou `LINGODATA_SITE_URL` que não é vazia nem `http(s)` absoluta;
- arquivo de `static/` com o caminho de um arquivo gerado em `public/`;
- fonte inacessível (diretório ausente, ref inexistente, clone com falha);
- `spec.yaml` ausente, com YAML inválido ou com campos obrigatórios ausentes; `name` diferente do configurado; `version` que não é SemVer; `base` ou `extensions` com intervalo SemVer inválido;
- frontmatter da seção ausente, sem `section` ou `title`, ou com `spec` diferente da spec;
- regra sem `code`, `requirement` ou `text` (os campos obrigatórios; `since` é opcional); `requirement` fora de `MUST`, `MUST NOT`, `SHOULD`, `SHOULD NOT`, `MAY`; `since` presente que não é SemVer; `code` fora de `A-Z`, `0-9` e `_`; código duplicado na spec;
- `rule-ref` sem `code`, para spec desconhecida ou para regra inexistente;
- link interno quebrado (inclusive `#hash` inexistente na mesma página) que o mapa `legacyLinks` não resolve;
- link relativo que não seja `NN-slug.md` ou `./NN-slug.md` (com `#âncora` opcional) de uma seção da spec atual, como `../rules/` ou `./outro.md`;
- bloco de código `yaml`/`yml` com info string começando por `rule` que não seja exatamente `yaml rule` ou `yaml rule-ref` (por exemplo ```` ```yml rule ```` ou ```` ```yaml rule title="x" ````), que de outra forma sumiria do conjunto de regras;
- código de erro/Warning definido duas vezes na mesma spec, ou igual ao código de uma regra da mesma spec (as duas usariam a âncora `#CODE`).

Avisos:

- referência textual reconhecida que não resolve, seja de regra ou código (por exemplo ``Base `NOPE` ``) ou de seção (`Base section 9.9`);
- `` `CODE` `` sem qualificação que é código de erro/Warning ou regra de mais de uma outra spec (ambíguo: qualifique com o `refName`);
- intervalo `base` ou `extensions` que a versão da spec alvo não satisfaz; extensão que não é uma spec configurada;
- número do título H1 diferente do `section` do frontmatter;
- arquivo em `sections/` fora do padrão `NN-slug.md` (ignorado).

## Formato das regras

Cada regra é um bloco ```` ```yaml rule ```` com `code`, `requirement` e `text`, obrigatórios. `since` (versão SemVer em que a regra apareceu) é opcional: quando ausente, a regra sai sem versão no site, no Markdown simples, no `llms-full.txt` e no SQLite (coluna `since` nula). Outros campos (como `implements`) aparecem como extras.

## Como as referências viram links

- `` `CODE` `` sozinho vira link, nesta ordem: regra da spec atual; código de erro ou de Warning definido na spec atual; código definido em exatamente uma outra spec (um código da Base citado numa extensão aponta para a Base); regra de exatamente uma outra spec. Código ou regra de mais de uma outra spec não vira link e gera aviso de ambiguidade. Qualquer outra coisa (palavras-chave, nomes de campo) fica como texto, sem aviso. Vale no texto corrido, nas tabelas e dentro das regras.
- `` Spec `CODE` `` (com o `refName` de uma spec configurada, como ``Base `REPR_PLAIN_JSON` ``) vira link para a regra daquela spec ou, se não houver regra, para o código de erro/Warning que ela define; se não existe nenhum dos dois, gera aviso.
- Códigos de erro e de Warning são definidos de duas formas, e cada definição ganha a âncora `#CODE` na página da seção:
  - a primeira célula de cada linha de uma tabela cujo cabeçalho da primeira coluna é exatamente `Code`, quando a célula é só o código entre crases (Base 3.4.4 e 3.4.5, tabelas das extensões);
  - um parágrafo que começa com `` `CODE` is a Warning code of this specification `` (ou `an error code`), como o `CONDITION_IGNORED` do HTTP.
  
  A definição em si não vira link. Tabelas com outro cabeçalho (como a `Error code | Status` do HTTP, que mapeia códigos da Base) só citam os códigos, que viram link para a definição.
- `section N` (singular) vira link para a seção da spec atual; `Spec section N` aponta para outra spec. Listas no plural (`sections 3 and 4`) ficam como texto.
- Nada é transformado dentro de links já existentes, de blocos de código, nem logo depois de `RFC <n>,` (citação de outro documento).
- Links internos do texto (`/base/terminology/#slug`, `#anchor`) são conferidos contra o índice; os antigos passam pelo mapa `legacyLinks`.
- Links relativos só valem para arquivos de seção da própria spec (`02-rules.md#21-ids`): viram o link da página da seção no site e a âncora no Markdown simples. Entre specs, use `/<spec>/<page>/#âncora`.
- O `mcp` do `spec.yaml` (revisão do MCP) aparece no rodapé das páginas e na coluna de versão da home, e no cabeçalho do Markdown simples.

## Mais documentação

- `docs/decisions.md`: decisões do construtor.
- `docs/sqlite-schema.md`: esquema do `lingodata.sqlite`.
- `docs/changelog/2026-11-06-site-v1.md`: resumo da sessão que construiu o site v1.
- `CHANGELOG.md`: histórico de mudanças.

> Todas as specs vivem na org `lingodata`: `lingodata/ecson`, `lingodata/estype`, `lingodata/unquery` e, desde 2026-11-30, `lingodata/crud` (antes `scaleblocks/crud`, mesma estrutura `specs/<nome>/`). No modo local, `LINGODATA_SOURCE_ROOT=~/repos` espera `~/repos/lingodata/{ecson,estype,unquery,crud}`.
>
> Enquanto `~/repos/lingodata/crud` não existir, aponte `LINGODATA_SOURCE_ROOT` para um diretório com esse layout feito de links simbólicos, fora do repositório:
>
> ```bash
> mkdir -p /tmp/ld-sources/lingodata
> for r in ecson estype unquery; do ln -sfn ~/repos/lingodata/$r /tmp/ld-sources/lingodata/$r; done
> ln -sfn ~/repos/scaleblocks/crud /tmp/ld-sources/lingodata/crud
> LINGODATA_SOURCE_ROOT=/tmp/ld-sources bun run build
> ```
