# SQLite schema

The generator writes `public/lingodata.sqlite`, published together with the site. The file gathers, in tables, what is in the specifications: specs, sections, headings, rules, and the references between them. It serves queries that the text does not answer well, such as "which MUST rules exist in this spec" or "who cites this rule".

**It is not a stable contract in this version.** Tables, columns, and values may change between generator versions without notice. Anyone who depends on the file should check the `generator` row of the `build` table.

The file is generated from scratch on every run, with `sql.js`. Missing values are `NULL`. All URLs are absolute from the site root (`/alpha/rules/#ALPHA_TWO`, `/crud/base/general-rules/#NOT_FOUND`), without the site address. They follow the URL path of each spec, which includes the `urlPrefix` of its `nav` groups (`/crud/base` for Base).

## Tables

### specs

One row per configured spec.

- `name`: name of the spec (primary key), equal to the `name` in `spec.yaml`.
- `title`, `version`, `status`, `license`, `family`: fields from `spec.yaml`.
- `base_range`: SemVer range of the base spec that this spec requires (`base` in `spec.yaml`); `NULL` on the base spec itself.
- `mcp`: value of `mcp` in `spec.yaml`, when it exists.
- `repo`, `path`, `ref`: configured origin (repository, directory inside it, and requested ref).
- `sha`: exact commit from which the text was read.
- `source_mode`: `local` (directory on disk) or `remote` (cached clone).
- `dirty`: 1 if the local origin had uncommitted changes.
- `position`: configuration order, starting at 0.
- `url`: URL path of the spec, which redirects to its first page (`/ecson/`, `/crud/base/`).
- `markdown`: the spec as one Markdown file (`/ecson.md`, `/crud/base.md`).

### spec_dependencies

Declared dependencies between specs. One row per dependency.

- `spec`: spec that declares the dependency.
- `depends_on`: spec it depends on. For `base`, it is the configured base spec (`baseSpec`); for `extension`, the name of the extension.
- `kind`: `base` or `extension`.
- `range`: required SemVer range.
- `satisfied`: 1 if the target spec's version satisfies the range, 0 if it does not, `NULL` if the target spec is not configured in this site.

### sections

One row per section file. Primary key `(spec, number)`.

- `spec`, `number`: spec and section number (from the frontmatter).
- `title`: section title.
- `slug`: page name, the file without the numeric prefix and without `.md`.
- `file`: path of the file in the origin repository.
- `reviewed`: date (or value) of `reviewed` from the frontmatter, as text.
- `position`: order of the section in the spec, starting at 0.
- `url`: section page (`/alpha/rules/`).

### headings

All the headings of each section, from H1 onward.

- `spec`, `section`: section that contains the heading.
- `number`: heading number (`2.1`); empty when the heading is not numbered.
- `title`: heading text as written, including the number.
- `anchor`: anchor generated on the page (`21-ids`).
- `depth`: heading level (1 for H1, 2 for H2, etc.).

### rules

One row per rule definition (`yaml rule` block). Primary key `(spec, code)`.

- `spec`, `code`: spec and rule code.
- `requirement`: `MUST`, `MUST NOT`, `SHOULD`, `SHOULD NOT`, or `MAY`.
- `text`: rule text.
- `since`: version in which the rule appeared; null when the rule has no `since` (optional field).
- `section`: number of the section that defines the rule.
- `heading`: number of the nearest numbered heading (`1.1`).
- `position`: order of the rule within the spec, starting at 0.
- `extra`: other fields of the block, in JSON (`{}` when there are none).
- `file`, `line`: source file and line of the block.
- `url`: page and anchor of the rule (`/alpha/rules/#ALPHA_TWO`).

Index: `rules(spec, section)`.

### codes

One row per error or Warning code defined in a spec: the first cell of a table with a `Code` header, or the code that opens a sentence "`X` is a Warning code of this specification".

- `spec`, `code`: defining spec and the code (primary key).
- `section`: number of the section that defines the code.
- `heading`: number of the nearest numbered heading (`3.4.4`).
- `position`: order of definition across the whole database, starting at 0.
- `file`, `line`: file (relative to the origin repository) and line of the definition.
- `url`: page and anchor of the definition (`/crud/base/general-rules/#NOT_FOUND`).

### refs

One row per resolved reference, in the order in which the generator found them.

- `id`: sequence starting at 1 (primary key).
- `from_spec`, `from_section`: where the reference is written.
- `from_rule`: code of the rule whose text contains the reference; `NULL` for prose and `rule-ref` blocks.
- `kind`: `rule` (rule code), `code` (error or Warning code), `section` (section citation), `link` (internal link), or `rule-ref` (`yaml rule-ref` block).
- `raw`: the text as written.
- `to_spec`: target spec.
- `to_code`: code of the target rule (`rule` and `rule-ref`) or of the target error/Warning code (`code`).
- `to_section`: number of the target section or most specific heading.
- `to_url`: target URL.

Index: `refs(to_spec, to_code)`.

### build

Key and value pairs about the generation.

- `generated_at`: date and time of generation (ISO 8601, UTC).
- `generator`: name and version of the generator (`lingodata-site 0.0.0`).

## Query examples

Rules of a spec, from strongest to weakest:

```sql
select code, requirement, section, url
from rules
where spec = 'alpha'
order by case requirement
  when 'MUST' then 1 when 'MUST NOT' then 2
  when 'SHOULD' then 3 when 'SHOULD NOT' then 4 else 5 end,
  position;
```

Only the obligations (`MUST` and `MUST NOT`) of a spec:

```sql
select code, text from rules
where spec = 'alpha' and requirement in ('MUST', 'MUST NOT')
order by position;
```

Who references a rule:

```sql
select from_spec, from_section, from_rule, kind, raw
from refs
where to_spec = 'alpha' and to_code = 'ALPHA_ONE'
order by id;
```

Specs whose dependencies are not satisfied:

```sql
select spec, depends_on, range from spec_dependencies where satisfied = 0;
```
