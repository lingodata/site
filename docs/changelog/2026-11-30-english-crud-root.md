# Repository in English and the CRUD API under /crud

Date: 2026-11-30. Branch: `feat/english-crud-root` (worktree `~/repos/lingodata/.worktrees/site-en-crud`). Base: `94f10b8` (`origin/main`).

## Goals

1. The repository is public and must be 100% in English: README, CHANGELOG, `docs/` (decisions, session changelogs, superpowers specs and plans), code comments and messages, tests, workflows and scripts.
2. The CRUD API gets a root on the site: its 8 specs (Base, Async, Metadata, Relationships, Schema, Views, HTTP, MCP) move from `/<spec>/...` to `/crud/<spec>/...`, with `/crud` redirecting to the first page of Base. ECSON, ESType and UnQuery keep `/ecson`, `/estype`, `/unquery`. The old URLs keep working through redirects generated from the configuration. The layout comes from the configuration, not from special cases in the code.

## What changed

- Translation: README, CHANGELOG, `docs/decisions.md`, `docs/sqlite-schema.md`, the 7 session changelogs and the superpowers spec and plans, without summarizing (historical records). Code, tests, workflows and scripts were already in English; the only non-ASCII text left is the `café` anchor of a link checker test, on purpose.
- Configuration: optional `urlPrefix` on any `nav` item (decision 41); `urlPrefix: crud` on the CRUD API topic. The configuration rejects overlapping paths.
- Generator: `src/generator/hrefs.ts` computes the URL path of each spec (`specUrlPath`) and the specs a prefix moved (`movedSpecs`). Pages, sidebar, selector, links between pages (rules, codes, sections and links), `specs.json`, home tables, per-spec Markdown (`/crud/base.md`, with links relative to each file, also in `llms-full.txt`), `llms.txt`, SQLite (new `url` and `markdown` columns in `specs`) and the manifest (new `url` and `markdown` fields) follow it.
- Redirects (decision 42): Astro `redirects` for the spec roots and for `/crud`; static pages in `public/` for the old URLs (`/base`, `/base/<slug>/` and the same for the other 7 specs), which keep the `#hash`. Sources may link to a moved spec by its old or its new URL.
- Home template: hero and example links point to `/crud/...`.
- Tests: unit tests for the URL paths, relative hrefs between pages and files, config validation, references to moved specs, redirect pages, plain Markdown and SQLite under a prefix; browser tests for `/crud`, the 35 old URLs, the `#hash` and the home links; the end-to-end test checks the URL path of every real spec.

## Result

- `typecheck` clean; 220 unit tests passing.
- Build with `LINGODATA_SOURCE_ROOT=~/repos LINGODATA_SITE_URL=https://lingodata.3gr.am`: 11 specs, 52 sections, 528 rules, 29 rule-refs, 634 references; 0 errors, 0 warnings; 54 pages, 12 Astro redirects (11 spec roots and `/crud`) and 35 redirect pages of old URLs (8 spec roots and 27 section pages); 0 broken links. Sitemap with 53 pages, without redirects.
- `test:e2e`: the 2 end-to-end tests and 85 browser tests passing (port 4417).
- Checked in the browser: `/crud` goes to `/crud/base/overview/`; `/base/general-rules/#312-fields` lands on `/crud/base/general-rules/#312-fields`, on the heading; `/schema` goes to `/crud/schema/schema/`. Screenshots in `/tmp/ld-crud/`.

## Learnings

- A `meta refresh` drops the `#hash` of the URL (checked in Chromium), so Astro's redirect pages are not enough for old links to rules and headings.
- `astro preview` listens on `localhost` unless `--host 127.0.0.1` is given; `test/browser/serve.ts` already passes it.

## Gaps and next steps

- The old per-spec Markdown files (`/base.md` and the others) have no redirect: a static host cannot redirect a non-HTML file. Anyone who fetched them should use `/crud/<spec>.md` (listed in `llms.txt`).
- Hypothesis annotations bind to the page URL: annotations made on the old CRUD API URLs do not follow the move.
- The spec sources still link with the old form (`/base/overview/`), which keeps working. They may move to the new form at any time, with no change here.
