# Site das specs Lingo Data: design

Design escrito em 2026-11-06 pelo coordenador (agente Claude da sessão de revisão das specs), a partir das decisões do autor, Gustavo Gondim. Destinado ao agente que vai planejar (`superpowers:writing-plans`) e construir este repositório.

## 1. Intenção e porquê

A família **Lingo Data** é um conjunto de especificações abertas para interoperabilidade de dados ("qualquer fonte, qualquer cliente, a mesma linguagem"): **ECSON** (serialização de tipos sobre JSON), **UnQuery** (filtros) e **CRUD API** (Base, extensões e protocolos HTTP e MCP). As specs acabaram de ser revisadas e reescritas num formato novo, **Markdown + YAML**, um arquivo por seção, com as regras normativas em blocos YAML.

Até a versão 0.1, a fonte canônica era um site Starlight com as regras num SQLite editado à mão. Agora a fonte são os arquivos de texto nos repositórios de cada família, e o SQLite passa a ser **gerado**. Este repositório (`lingodata/site`) é o lugar que junta as specs de vários repositórios e gera todas as saídas publicáveis.

O "gerador" é o programa de build deste repositório: lê os arquivos das specs, valida, e produz o site, o SQLite, o markdown puro por spec e o `llms.txt`. Uma analogia: os repositórios das famílias são os manuscritos, e o gerador é a gráfica que monta o livro, o índice e a versão digital.

## 2. Objetivos, não objetivos e anti-objetivos

### Objetivos

1. Juntar as 10 specs (seção 4) a partir dos repositórios de origem, por **clone parcial (sparse checkout) por spec e por ref** (tag ou branch).
2. Validar o conteúdo das specs e **falhar o build** quando houver erro (seção 6).
3. Gerar:
   - um **site Starlight**, com uma área por spec, as regras renderizadas e navegáveis;
   - um **SQLite** com specs, seções e regras;
   - **markdown puro por spec** (um arquivo por spec, legível sem o site);
   - **`llms.txt`** no formato de [llmstxt.org](https://llmstxt.org/).
4. **Resolver os links internos**: referências entre seções e entre specs, inclusive os links antigos do site 0.1 que ainda estão no texto, sem nenhum link quebrado no site gerado.

### Não objetivos (desta primeira versão)

- Deploy, hospedagem e domínio.
- Várias versões por spec no site (vem depois da primeira tag publicada).
- Relatório de cobertura da suíte de conformidade.
- Tema visual próprio, logotipo, identidade da marca (o nome Lingo Data é provisório).
- Editar specs: o site só lê; mudanças nas specs acontecem nos repositórios de origem.

### Anti-objetivos

- **Não** reaproveitar a stack, o código ou a estrutura do site 0.1 (`scaleblocks/crud`, pasta `spec/`). Ele serve só para entender o que existia. O autor pediu explicitamente: "não se apegue a nenhuma stack anterior".
- **Não** copiar o conteúdo das specs para dentro deste repositório como fonte. As specs ficam nos repositórios de origem; aqui só o que for gerado (e, se necessário, cache local ignorado pelo git).
- **Não** alterar o texto normativo das specs para "fazer o build passar". Se o conteúdo tem erro, o build falha e o erro é reportado ao coordenador.

## 3. Restrições

- **Astro e Starlight na última versão estável** no momento da construção. Conferido em 2026-11-06 no npm: `astro` 7.4.7 e `@astrojs/starlight` 0.42.10 (peer `astro ^7.2.10`). Confira de novo ao começar e use a mais recente.
- **TypeScript** para o gerador e o site, independente de runtime quando possível (o autor decidiu TypeScript sem runtime fixo para as libs da família). **Bun** como ferramenta de desenvolvimento. Ambiente local: Node 24.19, Bun 1.2.19.
- Os repositórios de origem são **privados** no GitHub (`scaleblocks/ecson`, `scaleblocks/unquery`, `scaleblocks/crud`). O clone usa a autenticação já configurada (`gh`/SSH). Para desenvolvimento local e testes, deve ser possível apontar cada spec para um **caminho local** em vez de um clone (os repositórios estão em `~/repos/scaleblocks/{ecson,unquery,crud}`).
- Licença deste repositório: Apache 2.0 (já no `LICENSE`), a mesma do texto das specs.
- Trabalho sempre em **git worktrees**; commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **O agente construtor não faz push** nem cria nada no GitHub: o coordenador integra e publica.
- Textos das specs são em inglês; documentação interna deste repositório pode ser em português.

## 4. As specs de origem

| Spec | Repositório | Caminho | Versão atual |
|---|---|---|---|
| `ecson` | `scaleblocks/ecson` | `spec/` | `0.2.0` (status `draft`) |
| `unquery` | `scaleblocks/unquery` | `spec/` | `0.1.0` (status `draft`) |
| `base` | `scaleblocks/crud` | `specs/base/` | `0.2.0` (status `draft`) |
| `async` | `scaleblocks/crud` | `specs/async/` | `0.1.0` (status `draft`) |
| `metadata` | `scaleblocks/crud` | `specs/metadata/` | `0.1.0` (status `draft`) |
| `relationships` | `scaleblocks/crud` | `specs/relationships/` | `0.1.0` (status `draft`) |
| `schema` | `scaleblocks/crud` | `specs/schema/` | `0.1.0` (status `draft`) |
| `views` | `scaleblocks/crud` | `specs/views/` | `0.1.0` (status `draft`) |
| `http` | `scaleblocks/crud` | `specs/http/` | `0.2.0` (status `draft`) |
| `mcp` | `scaleblocks/crud` | `specs/mcp/` | `0.2.0` (status `draft`) |

Nenhuma spec tem tag ainda. A lista de specs fica numa configuração deste repositório, com repositório, caminho e **ref** de cada spec; até a primeira publicação, a ref é `main`.

A extensão `async` vai sair da CRUD no futuro (será juntada com events e batch numa spec separada). O gerador não deve supor que a lista de specs é fixa.

## 5. Formato de origem (o que o gerador lê)

Cada spec é uma pasta com:

- `spec.yaml`: `name`, `title`, `version` (SemVer `0.x.0`, sem sufixo; o rascunho é indicado por `status: draft`), `status`, `license`, `family` (`lingodata`) e, nas specs da CRUD, `base` (range node-semver da Base exigido, ex. `^0.2.0`), `extensions` (mapa nome → range) e, no MCP, `mcp` (revisão do MCP).
- `LICENSE`.
- `sections/NN-slug.md`: um arquivo por seção, em ordem numérica.

Cada seção:

- **Frontmatter YAML**: `spec`, `section` (número, como string), `title`, `reviewed` (data ou `partial`).
- **Prosa em Markdown** (títulos `#`, `##`, `###` com numeração no próprio texto, como `## 3.1 Paths`).
- **Regras normativas** em blocos de código ` ```yaml rule `, com os campos `code` (identificador em maiúsculas, único na spec), `requirement` (`MUST`, `MUST NOT`, `SHOULD`, `SHOULD NOT`, `MAY`), `text` (Markdown) e, opcionalmente, `since` (versão SemVer). Campos extras são permitidos (ex.: `implements`). (Atualizado em 2026-11-12: `since` deixou de ser obrigatório por decisão do autor; ver decisão 30 em `docs/decisions.md`.)
- **Referências a regras de outras seções** em blocos ` ```yaml rule-ref ` com `code`.
- **Blocos informativos** no estilo de diretivas do Starlight: `:::note`, `:::tip`, `:::caution`, com título opcional entre colchetes (`:::note[Rationale]`, `:::tip[Example]`, `:::caution[Requires the Views extension]`). Contagem atual: 111 `note`, 68 `tip`, 18 `caution`.
- **Referências textuais**, que hoje são só texto e devem virar links quando possível:
  - a regras da mesma spec: `` `CODE` `` (ex.: `` `VIEW_PARAMS` ``);
  - a regras de outra spec: `` Base `REPR_PLAIN_JSON` ``, `` Schema `SCHEMA_NULL` ``, `` (Views `VIEW_COMBO_QUERY`) ``, `` ECSON `PLAIN_FORM_READ` ``;
  - a seções: `section 1.4`, `Base section 3.3.1`, `ECSON section 5.3`.
- **Links antigos do site 0.1**, ainda no texto, que precisam ser resolvidos para os caminhos novos: `/base/terminology/#slug`, `/base/general/#313-resource-ids`, `/base/general/#321-definition-and-representation`, `/base/general/#341-content-negotiation`.

Hoje são 405 regras no total (ECSON 58, UnQuery 40, CRUD 307) e 29 `rule-ref`, todos dentro da Base. Há também blocos de código `mermaid` (2), `abnf` (2), `http` (13), `json` (14), `json5` (1) e tabelas Markdown. Uma validação rápida existente, em Ruby, só confere os 4 campos e códigos duplicados; o gerador a substitui.

## 6. Validação (o build falha quando)

- Falta um dos campos obrigatórios de uma regra, ou `requirement` não é um dos 5 valores, ou `since`, quando presente, não é SemVer.
- Há `code` duplicado dentro de uma spec.
- Um `rule-ref` aponta para um código que não existe na spec.
- O frontmatter de uma seção não bate com a pasta (`spec`) ou falta `title`/`section`.
- `spec.yaml` está incompleto ou inválido (ex.: range node-semver inválido).
- O site tem links internos quebrados.
- Uma referência textual reconhecida (`` Spec `CODE` ``) aponta para regra inexistente: **aviso** (não falha), listado no relatório do build. O construtor pode propor tornar isso erro depois de ver quantos casos existem.

As mensagens de erro citam arquivo, linha e código da regra.

## 7. Saídas

### 7.1 Site Starlight

- Uma área por spec, com as seções em ordem; navegação agrupada por família (ECSON, UnQuery, CRUD API: Base, extensões, protocolos).
- Cada regra renderizada de forma destacada, com o código como **âncora estável** (link direto para a regra), o nível de requisito visível (badge ou equivalente) e o `since`, quando houver.
- `rule-ref` renderizado como referência à regra original (com link), não como cópia silenciosa.
- Blocos informativos como os componentes de aviso do Starlight.
- Uma página inicial simples com a lista das specs, versão e status.
- Busca do próprio Starlight.

### 7.2 SQLite

Um banco gerado com, no mínimo: specs (nome, título, versão, status, dependências), seções (spec, número, título, slug, ordem), regras (spec, código, requisito, texto, `since`, seção, campos extras) e referências (de onde para onde). O esquema exato fica com o construtor; documente-o.

### 7.3 Markdown puro por spec

Um arquivo `.md` por spec, legível sem o site: seções em ordem, regras renderizadas como texto (código, requisito, `since`, texto), blocos informativos marcados como não normativos, links resolvidos para âncoras do próprio arquivo ou URLs do site.

### 7.4 `llms.txt`

No formato de llmstxt.org: H1 com o nome, blockquote com o resumo, e seções com listas de links para o markdown de cada spec. Considere também um `llms-full.txt` com todas as specs concatenadas.

## 8. O que já foi decidido (pelo autor)

- Fonte em Markdown + YAML, um arquivo por seção, prosa e regras juntas; SQLite gerado no build, só para o site consultar.
- Saídas: site Starlight, markdown puro por spec e `llms.txt`. Formato Internet-Draft fica para depois.
- Normativo e informativo juntos e marcados no mesmo arquivo; o site mostra os informativos, e o markdown os mantém como não normativos.
- Repositórios por família; o site num repositório próprio, juntando as specs por clone parcial por tag (por ref, até existirem tags).
- Licença Apache 2.0 para o texto das specs.
- Versão própria por spec em `0.x`; o 1.0 vem com o servidor de referência e a suíte de conformidade.
- Escopo da primeira versão como na seção 2.
- Astro e Starlight na última versão; nenhuma stack anterior é obrigatória.

## 9. O que fica com o construtor

- Arquitetura do gerador (etapas, módulos, como alimenta o Astro: content collections, loader próprio, arquivos gerados), formato do arquivo de configuração das specs, nomes de comandos.
- Como resolver links antigos e referências textuais (mapa explícito, heurística ou ambos), desde que o resultado tenha zero links quebrados.
- Componentes visuais das regras, desde que cumpram a seção 7.1.
- Esquema do SQLite.
- Bibliotecas de parsing (Markdown, YAML, SemVer) e de testes.
- Estratégia de testes: o autor quer o fluxo do superpowers (TDD); use fixtures pequenas de specs para os testes do gerador e um teste de ponta a ponta com as 10 specs reais (pelos caminhos locais).
- Chamadas do coordenador neste documento, que o construtor pode questionar: licença Apache 2.0 do repositório; referências textuais quebradas como aviso, não erro; `llms-full.txt` opcional.

## 9.1 Respostas da checagem do construtor (chamadas do coordenador)

A checagem do construtor (superpowers) levantou as perguntas abaixo; todas foram respondidas pelo coordenador, a partir dos registros, e podem ser questionadas.

1. **URLs e links antigos.** Cada seção é uma página em `/<spec>/<slug>/`, com o slug do nome do arquivo sem o prefixo numérico (ex.: `/base/general-rules/`). Âncoras dos títulos seguem o slug do título (ex.: `### 3.1.3 Resource IDs` vira `#313-resource-ids`). Os links antigos do site 0.1 são resolvidos por um **mapa explícito na configuração** deste repositório (ex.: `/base/general/` para `/base/general-rules/`, `/base/terminology/#slug` para a seção 2.6 da Base, `#26-general-terminology`), sem alterar o texto das specs. O coordenador vai corrigir os links na origem depois; o mapa deve aceitar ficar vazio.
2. **SQLite.** É um artefato do build, "só para o site consultar" (decisão do autor). Pode ser publicado no diretório de saída para download, com o esquema documentado, mas **não é contrato estável** nesta versão. O site pode ler o SQLite ou os arquivos diretamente: escolha do construtor.
3. **Referências entre specs.** `rule-ref` ganha um campo opcional `spec` para apontar para outra spec, validado como os demais (hoje nenhum o usa). Referências textuais reconhecidas são só as que citam uma spec da configuração pelo nome usado no texto (`Base`, `ECSON`, `UnQuery`, `Schema`, `Views`, `Metadata`, `Relationships`, `Async`, `HTTP`, `MCP`) seguido de `` `CODE` `` ou de `section N`; `` `CODE` `` sozinho e `section N` sozinho valem para a spec corrente. Qualquer outra coisa (ex.: "ECSON 0.1.0-draft", "JSON Schema 2020-12") é ignorada em silêncio. Só as reconhecidas e quebradas geram aviso.
4. **Compatibilidade de versões.** O gerador verifica `base`, `extensions` e os ranges contra as versões reais das specs na configuração e **avisa** (não falha). As versões não têm sufixo `-draft` (decisão do autor em 2026-11-06: rascunho é `status: draft`), então `^0.2.0` casa com `0.2.0` pelo node-semver. O campo `mcp` é só exibido.
5. **Reprodutibilidade.** O gerador registra o SHA resolvido de cada spec num manifesto do build, no SQLite e no rodapé ou página de cada spec. Cache local fora do git, invalidado pelo SHA. Sem autenticação para clonar, falha com mensagem clara indicando o modo de caminho local.
6. **URLs absolutas.** `site` do Astro configurável, sem domínio real por padrão (links relativos onde for possível; o `llms.txt` usa a base configurada). Os `.md` por spec e o `llms.txt` são servidos pelo próprio site (ex.: `/<spec>.md`, `/llms.txt`) e também ficam no diretório de saída.
7. **Blocos de código.** Mermaid renderiza como diagrama se houver integração mantida e compatível com a versão atual do Astro; senão, fica como código. `abnf`, `http`, `json` e `json5` ficam como código, com realce quando o realçador suportar.
8. **Operação.** Trailer de commit: siga a instrução de atribuição do seu ambiente, se houver; senão, a da seção 3. O gerador deve rodar com `node` (24, com remoção de tipos) e com `bun`; o executor de testes é escolha do construtor. O teste de ponta a ponta com as specs reais é pulado, com mensagem, quando os caminhos locais não existirem.

## 10. Como trabalhar com o coordenador

- O coordenador acompanha pelo Paseo e avalia **resultados**, não cada linha de código.
- Ao terminar o plano (`docs/superpowers/plans/`), siga direto para a execução, sem esperar aprovação, a menos que encontre uma decisão que mude o que será construído.
- Pare e pergunte ao coordenador só quando uma decisão mudar o que será construído e não estiver neste documento. Dúvidas menores: decida, registre a decisão no plano ou num arquivo de decisões, e siga.
- Ao terminar, deixe o trabalho num branch, com um resumo: o que funciona, como rodar (comandos), resultado do build com as 10 specs, avisos encontrados no conteúdo das specs e pendências.

## 11. Referências

- Decisões do autor (grill me): `~/repos/scaleblocks/archive/_research/2026-11-04-ressurreicao-crud-spec/06-grill-me-respostas.md` (bloco 3: fonte e saídas; bloco 5: repositórios e site).
- Handoff e backlog: mesma pasta, `14-handoff-backlog.md`.
- Registros de revisão das specs: mesma pasta, `07` a `19`.
- Site 0.1 antigo (só referência, não base): `~/repos/scaleblocks/crud/spec/`.
- Starlight: https://starlight.astro.build/ ; Astro: https://docs.astro.build/ ; llms.txt: https://llmstxt.org/
