# Esquema do SQLite

O gerador escreve `public/lingodata.sqlite`, publicado junto com o site. O arquivo reúne, em tabelas, o que está nas especificações: specs, seções, títulos, regras e as referências entre elas. Serve para consultas que o texto não responde bem, como "quais regras MUST existem nesta spec" ou "quem cita esta regra".

**Não é contrato estável nesta versão.** Tabelas, colunas e valores podem mudar entre versões do gerador sem aviso. Quem depender do arquivo deve conferir a linha `generator` da tabela `build`.

O arquivo é gerado do zero a cada execução, com `sql.js`. Valores ausentes ficam como `NULL`. Todas as URLs são absolutas a partir da raiz do site (`/alpha/rules/#ALPHA_TWO`), sem o endereço do site.

## Tabelas

### specs

Uma linha por spec configurada.

- `name`: nome da spec (chave primária), igual ao `name` do `spec.yaml`.
- `title`, `version`, `status`, `license`, `family`: campos do `spec.yaml`.
- `base_range`: faixa SemVer da spec base que esta spec exige (`base` do `spec.yaml`); `NULL` na própria spec base.
- `mcp`: valor de `mcp` do `spec.yaml`, quando existe.
- `repo`, `path`, `ref`: origem configurada (repositório, diretório dentro dele e ref pedida).
- `sha`: commit exato de onde o texto foi lido.
- `source_mode`: `local` (diretório do disco) ou `remote` (clone em cache).
- `dirty`: 1 se a origem local tinha alterações não commitadas.
- `position`: ordem de configuração, começando em 0.

### spec_dependencies

Dependências declaradas entre specs. Uma linha por dependência.

- `spec`: spec que declara a dependência.
- `depends_on`: spec da qual depende. Para `base`, é a spec base configurada (`baseSpec`); para `extension`, o nome da extensão.
- `kind`: `base` ou `extension`.
- `range`: faixa SemVer exigida.
- `satisfied`: 1 se a versão da spec alvo satisfaz a faixa, 0 se não satisfaz, `NULL` se a spec alvo não está configurada neste site.

### sections

Uma linha por arquivo de seção. Chave primária `(spec, number)`.

- `spec`, `number`: spec e número da seção (do frontmatter).
- `title`: título da seção.
- `slug`: nome da página, o arquivo sem prefixo numérico e sem `.md`.
- `file`: caminho do arquivo no repositório de origem.
- `reviewed`: data (ou valor) de `reviewed` do frontmatter, como texto.
- `position`: ordem da seção na spec, começando em 0.
- `url`: página da seção (`/alpha/rules/`).

### headings

Todos os títulos de cada seção, do H1 em diante.

- `spec`, `section`: seção que contém o título.
- `number`: número do título (`2.1`); vazio quando o título não é numerado.
- `title`: texto do título como escrito, inclusive o número.
- `anchor`: âncora gerada na página (`21-ids`).
- `depth`: nível do título (1 para H1, 2 para H2, etc.).

### rules

Uma linha por definição de regra (bloco `yaml rule`). Chave primária `(spec, code)`.

- `spec`, `code`: spec e código da regra.
- `requirement`: `MUST`, `MUST NOT`, `SHOULD`, `SHOULD NOT` ou `MAY`.
- `text`: texto da regra.
- `since`: versão em que a regra apareceu; nula quando a regra não tem `since` (campo opcional).
- `section`: número da seção que define a regra.
- `heading`: número do título numerado mais próximo (`1.1`).
- `position`: ordem da regra dentro da spec, começando em 0.
- `extra`: demais campos do bloco, em JSON (`{}` quando não há).
- `file`, `line`: arquivo de origem e linha do bloco.
- `url`: página e âncora da regra (`/alpha/rules/#ALPHA_TWO`).

Índice: `rules(spec, section)`.

### codes

Uma linha por código de erro ou de Warning definido numa spec: a primeira célula de uma tabela com cabeçalho `Code`, ou o código que abre uma frase "`X` is a Warning code of this specification".

- `spec`, `code`: spec que define e o código (chave primária).
- `section`: número da seção que define o código.
- `heading`: número do título numerado mais próximo (`3.4.4`).
- `position`: ordem de definição em todo o banco, a partir de 0.
- `file`, `line`: arquivo (relativo ao repositório de origem) e linha da definição.
- `url`: página e âncora da definição (`/base/general-rules/#NOT_FOUND`).

### refs

Uma linha por referência resolvida, na ordem em que o gerador as encontrou.

- `id`: sequência a partir de 1 (chave primária).
- `from_spec`, `from_section`: onde a referência está escrita.
- `from_rule`: código da regra cujo texto contém a referência; `NULL` para prosa e blocos `rule-ref`.
- `kind`: `rule` (código de regra), `code` (código de erro ou de Warning), `section` (citação de seção), `link` (link interno) ou `rule-ref` (bloco `yaml rule-ref`).
- `raw`: o texto como foi escrito.
- `to_spec`: spec de destino.
- `to_code`: código da regra (`rule` e `rule-ref`) ou do código de erro/Warning (`code`) de destino.
- `to_section`: número da seção ou título de destino mais específico.
- `to_url`: URL de destino.

Índice: `refs(to_spec, to_code)`.

### build

Pares chave e valor sobre a geração.

- `generated_at`: data e hora da geração (ISO 8601, UTC).
- `generator`: nome e versão do gerador (`lingodata-site 0.0.0`).

## Exemplos de consulta

Regras de uma spec, das mais fortes para as mais fracas:

```sql
select code, requirement, section, url
from rules
where spec = 'alpha'
order by case requirement
  when 'MUST' then 1 when 'MUST NOT' then 2
  when 'SHOULD' then 3 when 'SHOULD NOT' then 4 else 5 end,
  position;
```

Apenas as obrigações (`MUST` e `MUST NOT`) de uma spec:

```sql
select code, text from rules
where spec = 'alpha' and requirement in ('MUST', 'MUST NOT')
order by position;
```

Quem referencia uma regra:

```sql
select from_spec, from_section, from_rule, kind, raw
from refs
where to_spec = 'alpha' and to_code = 'ALPHA_ONE'
order by id;
```

Specs cujas dependências não são satisfeitas:

```sql
select spec, depends_on, range from spec_dependencies where satisfied = 0;
```
