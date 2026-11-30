# Lingo Data specs site: design

Design written on 2026-11-06 by the coordinator (the Claude agent of the specs review session), based on the decisions of the author, Gustavo Gondim. Intended for the agent that will plan (`superpowers:writing-plans`) and build this repository.

## 1. Intent and rationale

The **Lingo Data** family is a set of open specifications for data interoperability ("any source, any client, the same language"): **ECSON** (type serialization over JSON), **UnQuery** (filters) and **CRUD API** (Base, extensions and HTTP and MCP protocols). The specs were just reviewed and rewritten in a new format, **Markdown + YAML**, one file per section, with the normative rules in YAML blocks.

Up to version 0.1, the canonical source was a Starlight site with the rules in a hand-edited SQLite database. Now the source is the text files in each family's repositories, and the SQLite becomes **generated**. This repository (`lingodata/site`) is the place that gathers the specs from several repositories and generates all publishable outputs.

The "generator" is the build program of this repository: it reads the spec files, validates them, and produces the site, the SQLite, the plain markdown per spec and `llms.txt`. An analogy: the family repositories are the manuscripts, and the generator is the print shop that assembles the book, the index and the digital version.

## 2. Goals, non-goals and anti-goals

### Goals

1. Gather the 10 specs (section 4) from the source repositories, by **partial clone (sparse checkout) per spec and per ref** (tag or branch).
2. Validate the content of the specs and **fail the build** when there is an error (section 6).
3. Generate:
   - a **Starlight site**, with one area per spec, with the rules rendered and navigable;
   - a **SQLite** with specs, sections and rules;
   - **plain markdown per spec** (one file per spec, readable without the site);
   - **`llms.txt`** in the [llmstxt.org](https://llmstxt.org/) format.
4. **Resolve internal links**: references between sections and between specs, including the old links from the 0.1 site that are still in the text, with no broken link in the generated site.

### Non-goals (of this first version)

- Deploy, hosting and domain.
- Multiple versions per spec on the site (comes after the first published tag).
- Conformance suite coverage report.
- Own visual theme, logo, brand identity (the name Lingo Data is provisional).
- Editing specs: the site only reads; changes to the specs happen in the source repositories.

### Anti-goals

- **Do not** reuse the stack, code or structure of the 0.1 site (`scaleblocks/crud`, `spec/` folder). It serves only to understand what existed. The author explicitly asked: "don't get attached to any previous stack".
- **Do not** copy the content of the specs into this repository as a source. The specs stay in the source repositories; here only what is generated (and, if necessary, a local cache ignored by git).
- **Do not** change the normative text of the specs to "make the build pass". If the content has an error, the build fails and the error is reported to the coordinator.

## 3. Constraints

- **Astro and Starlight at the latest stable version** at build time. Checked on 2026-11-06 on npm: `astro` 7.4.7 and `@astrojs/starlight` 0.42.10 (peer `astro ^7.2.10`). Check again at the start and use the most recent.
- **TypeScript** for the generator and the site, runtime independent when possible (the author decided on TypeScript without a fixed runtime for the family's libs). **Bun** as a development tool. Local environment: Node 24.19, Bun 1.2.19.
- The source repositories are **private** on GitHub (`scaleblocks/ecson`, `scaleblocks/unquery`, `scaleblocks/crud`). The clone uses the authentication already configured (`gh`/SSH). For local development and tests, it must be possible to point each spec to a **local path** instead of a clone (the repositories are in `~/repos/scaleblocks/{ecson,unquery,crud}`).
- License of this repository: Apache 2.0 (already in `LICENSE`), the same as the specs text.
- Always work in **git worktrees**; commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **The builder agent does not push** or create anything on GitHub: the coordinator integrates and publishes.
- The specs texts are in English; internal documentation of this repository may be in Portuguese.

## 4. The source specs

| Spec | Repository | Path | Current version |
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

No spec has a tag yet. The list of specs lives in a configuration of this repository, with the repository, path and **ref** of each spec; until the first publication, the ref is `main`.

The `async` extension will leave CRUD in the future (it will be merged with events and batch into a separate spec). The generator must not assume that the list of specs is fixed.

## 5. Source format (what the generator reads)

Each spec is a folder with:

- `spec.yaml`: `name`, `title`, `version` (SemVer `0.x.0`, no suffix; the draft is indicated by `status: draft`), `status`, `license`, `family` (`lingodata`) and, in the CRUD specs, `base` (node-semver range of the required Base, e.g. `^0.2.0`), `extensions` (name → range map) and, in MCP, `mcp` (MCP revision).
- `LICENSE`.
- `sections/NN-slug.md`: one file per section, in numeric order.

Each section:

- **YAML frontmatter**: `spec`, `section` (number, as a string), `title`, `reviewed` (date or `partial`).
- **Markdown prose** (headings `#`, `##`, `###` with numbering in the text itself, such as `## 3.1 Paths`).
- **Normative rules** in ` ```yaml rule ` code blocks, with the fields `code` (uppercase identifier, unique in the spec), `requirement` (`MUST`, `MUST NOT`, `SHOULD`, `SHOULD NOT`, `MAY`), `text` (Markdown) and, optionally, `since` (SemVer version). Extra fields are allowed (e.g. `implements`). (Updated on 2026-11-12: `since` is no longer required by decision of the author; see decision 30 in `docs/decisions.md`.)
- **References to rules in other sections** in ` ```yaml rule-ref ` blocks with `code`.
- **Informative blocks** in the style of Starlight directives: `:::note`, `:::tip`, `:::caution`, with an optional title in brackets (`:::note[Rationale]`, `:::tip[Example]`, `:::caution[Requires the Views extension]`). Current count: 111 `note`, 68 `tip`, 18 `caution`.
- **Textual references**, which today are only text and should become links when possible:
  - to rules of the same spec: `` `CODE` `` (e.g. `` `VIEW_PARAMS` ``);
  - to rules of another spec: `` Base `REPR_PLAIN_JSON` ``, `` Schema `SCHEMA_NULL` ``, `` (Views `VIEW_COMBO_QUERY`) ``, `` ECSON `PLAIN_FORM_READ` ``;
  - to sections: `section 1.4`, `Base section 3.3.1`, `ECSON section 5.3`.
- **Old links from the 0.1 site**, still in the text, that need to be resolved to the new paths: `/base/terminology/#slug`, `/base/general/#313-resource-ids`, `/base/general/#321-definition-and-representation`, `/base/general/#341-content-negotiation`.

Today there are 405 rules in total (ECSON 58, UnQuery 40, CRUD 307) and 29 `rule-ref`, all inside Base. There are also code blocks of `mermaid` (2), `abnf` (2), `http` (13), `json` (14), `json5` (1) and Markdown tables. An existing quick validation, in Ruby, only checks the 4 fields and duplicate codes; the generator replaces it.

## 6. Validation (the build fails when)

- One of the required fields of a rule is missing, or `requirement` is not one of the 5 values, or `since`, when present, is not SemVer.
- There is a duplicate `code` within a spec.
- A `rule-ref` points to a code that does not exist in the spec.
- The frontmatter of a section does not match the folder (`spec`) or `title`/`section` is missing.
- `spec.yaml` is incomplete or invalid (e.g. invalid node-semver range).
- The site has broken internal links.
- A recognized textual reference (`` Spec `CODE` ``) points to a nonexistent rule: **warning** (does not fail), listed in the build report. The builder may propose making this an error after seeing how many cases there are.

Error messages cite the file, line and rule code.

## 7. Outputs

### 7.1 Starlight site

- One area per spec, with the sections in order; navigation grouped by family (ECSON, UnQuery, CRUD API: Base, extensions, protocols).
- Each rule rendered prominently, with the code as a **stable anchor** (direct link to the rule), the requirement level visible (badge or equivalent) and the `since`, when present.
- `rule-ref` rendered as a reference to the original rule (with a link), not as a silent copy.
- Informative blocks as Starlight's aside components.
- A simple home page with the list of specs, version and status.
- Starlight's own search.

### 7.2 SQLite

A generated database with, at a minimum: specs (name, title, version, status, dependencies), sections (spec, number, title, slug, order), rules (spec, code, requirement, text, `since`, section, extra fields) and references (from where to where). The exact schema is up to the builder; document it.

### 7.3 Plain markdown per spec

One `.md` file per spec, readable without the site: sections in order, rules rendered as text (code, requirement, `since`, text), informative blocks marked as non-normative, links resolved to anchors of the file itself or site URLs.

### 7.4 `llms.txt`

In the llmstxt.org format: H1 with the name, blockquote with the summary, and sections with lists of links to the markdown of each spec. Also consider an `llms-full.txt` with all the specs concatenated.

## 8. What has already been decided (by the author)

- Source in Markdown + YAML, one file per section, prose and rules together; SQLite generated at build time, only for the site to query.
- Outputs: Starlight site, plain markdown per spec and `llms.txt`. Internet-Draft format is left for later.
- Normative and informative together and marked in the same file; the site shows the informative ones, and the markdown keeps them as non-normative.
- Repositories per family; the site in its own repository, gathering the specs by partial clone by tag (by ref, until tags exist).
- Apache 2.0 license for the specs text.
- Own version per spec in `0.x`; 1.0 comes with the reference server and the conformance suite.
- Scope of the first version as in section 2.
- Astro and Starlight at the latest version; no previous stack is mandatory.

## 9. What is left to the builder

- Architecture of the generator (stages, modules, how it feeds Astro: content collections, own loader, generated files), format of the specs configuration file, command names.
- How to resolve old links and textual references (explicit map, heuristic or both), as long as the result has zero broken links.
- Visual components of the rules, as long as they fulfill section 7.1.
- SQLite schema.
- Parsing libraries (Markdown, YAML, SemVer) and testing libraries.
- Testing strategy: the author wants the superpowers flow (TDD); use small spec fixtures for the generator tests and an end-to-end test with the 10 real specs (through the local paths).
- Calls made by the coordinator in this document, which the builder may question: Apache 2.0 license of the repository; broken textual references as a warning, not an error; optional `llms-full.txt`.

## 9.1 Answers to the builder's check (coordinator's calls)

The builder's check (superpowers) raised the questions below; all were answered by the coordinator, based on the records, and may be questioned.

1. **URLs and old links.** Each section is a page at `/<spec>/<slug>/`, with the slug from the file name without the numeric prefix (e.g. `/base/general-rules/`). Heading anchors follow the heading slug (e.g. `### 3.1.3 Resource IDs` becomes `#313-resource-ids`). The old links from the 0.1 site are resolved by an **explicit map in the configuration** of this repository (e.g. `/base/general/` to `/base/general-rules/`, `/base/terminology/#slug` to Base section 2.6, `#26-general-terminology`), without changing the specs text. The coordinator will fix the links at the source later; the map must accept being empty.
2. **SQLite.** It is a build artifact, "only for the site to query" (author's decision). It may be published in the output directory for download, with the schema documented, but it is **not a stable contract** in this version. The site may read the SQLite or the files directly: builder's choice.
3. **References between specs.** `rule-ref` gains an optional `spec` field to point to another spec, validated like the others (none uses it today). Recognized textual references are only those that cite a spec from the configuration by the name used in the text (`Base`, `ECSON`, `UnQuery`, `Schema`, `Views`, `Metadata`, `Relationships`, `Async`, `HTTP`, `MCP`) followed by `` `CODE` `` or by `section N`; `` `CODE` `` alone and `section N` alone apply to the current spec. Anything else (e.g. "ECSON 0.1.0-draft", "JSON Schema 2020-12") is silently ignored. Only the recognized and broken ones generate a warning.
4. **Version compatibility.** The generator checks `base`, `extensions` and the ranges against the real versions of the specs in the configuration and **warns** (does not fail). Versions have no `-draft` suffix (author's decision on 2026-11-06: draft is `status: draft`), so `^0.2.0` matches `0.2.0` in node-semver. The `mcp` field is only displayed.
5. **Reproducibility.** The generator records the resolved SHA of each spec in a build manifest, in the SQLite and in the footer or page of each spec. Local cache outside git, invalidated by the SHA. Without authentication to clone, it fails with a clear message pointing to the local path mode.
6. **Absolute URLs.** Astro's `site` is configurable, with no real domain by default (relative links where possible; `llms.txt` uses the configured base). The per-spec `.md` files and `llms.txt` are served by the site itself (e.g. `/<spec>.md`, `/llms.txt`) and also stay in the output directory.
7. **Code blocks.** Mermaid renders as a diagram if there is a maintained integration compatible with the current Astro version; otherwise it stays as code. `abnf`, `http`, `json` and `json5` stay as code, with highlighting when the highlighter supports it.
8. **Operation.** Commit trailer: follow the attribution instruction of your environment, if any; otherwise, the one in section 3. The generator must run with `node` (24, with type stripping) and with `bun`; the test runner is the builder's choice. The end-to-end test with the real specs is skipped, with a message, when the local paths do not exist.

## 10. How to work with the coordinator

- The coordinator follows through Paseo and evaluates **results**, not each line of code.
- When the plan is finished (`docs/superpowers/plans/`), go straight to execution, without waiting for approval, unless you find a decision that changes what will be built.
- Stop and ask the coordinator only when a decision changes what will be built and is not in this document. Smaller doubts: decide, record the decision in the plan or in a decisions file, and move on.
- When done, leave the work on a branch, with a summary: what works, how to run it (commands), the build result with the 10 specs, warnings found in the specs content and pending items.

## 11. References

- Author's decisions (grill me): `~/repos/scaleblocks/archive/_research/2026-11-04-ressurreicao-crud-spec/06-grill-me-respostas.md` (block 3: source and outputs; block 5: repositories and site).
- Handoff and backlog: same folder, `14-handoff-backlog.md`.
- Specs review records: same folder, `07` to `19`.
- Old 0.1 site (reference only, not a base): `~/repos/scaleblocks/crud/spec/`.
- Starlight: https://starlight.astro.build/ ; Astro: https://docs.astro.build/ ; llms.txt: https://llmstxt.org/
