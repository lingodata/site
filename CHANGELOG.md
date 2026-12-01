# Changelog

## 2026-11-30: repository in English and the CRUD API under /crud

Details in [docs/changelog/2026-11-30-english-crud-root.md](docs/changelog/2026-11-30-english-crud-root.md).

- README, CHANGELOG and `docs/` translated to English.
- `urlPrefix` on `nav` items; the CRUD API specs live under `/crud` (`/crud/base/overview/`), and `/crud` redirects to the first page of Base.
- Old URLs (`/base/...` and the other CRUD API specs, inner pages included) redirect to the new ones and keep the `#hash`.
- Links, selector, home, per-spec Markdown (`/crud/base.md`), `llms.txt`, SQLite and manifest follow the new URLs.

## 2026-11-30: top bar selector, new home page, and GitHub Pages

Details in [docs/changelog/2026-11-30-navbar-home-pages.md](docs/changelog/2026-11-30-navbar-home-pages.md).

- Spec selector in the top bar, next to the title (on mobile, at the top of the menu), with keyboard and aria support; the sidebar only lists the sections of the chosen spec.
- LingoData title; URL `https://lingodata.3gr.am`, `CNAME`, and redirect from `/<spec>` to the first section.
- New home page in MDX (diagram, cards with version and status, examples from the specs, reference implementations, license).
- GitHub Pages publishing workflow; CRUD in `lingodata/crud`; Apache 2.0 license in the footer and in `NOTICE`.
- Astro 7.4.13, Starlight 0.43.2; browser tests with Playwright.

## 2026-11-13: ESType

Details in [docs/changelog/2026-11-13-estype.md](docs/changelog/2026-11-13-estype.md).

- ESType spec (`lingodata/estype`) as its own topic, after ECSON; CRUD references to ESType become links.

## 2026-11-13: links to error and Warning codes

Details in [docs/changelog/2026-11-13-code-links.md](docs/changelog/2026-11-13-code-links.md).

- Each error or Warning code defined in the `Code` tables (or in prose) gets an anchor, and every `` `CODE` `` mention becomes a link to the definition, in any spec and inside rules.
- Rules cited without qualification that exist in only one other spec become a link; in more than one, an ambiguity warning.
- `codes` table and `kind = 'code'` references in SQLite.

## 2026-11-12: optional `since`

Details in [docs/changelog/2026-11-12-optional-since.md](docs/changelog/2026-11-12-optional-since.md).

- `since` is no longer required in rules; when present, it is still validated as SemVer.
- Rules without `since` appear without a version on the site, in plain Markdown, in `llms-full.txt`, and with a null `since` in SQLite.

## 2026-11-11: review version, search, and per-topic home page

Details in [docs/changelog/2026-11-11-review-search-home.md](docs/changelog/2026-11-11-review-search-home.md).

- Review version with Hypothesis annotations in a private group (`LINGODATA_REVIEW=1` and `LINGODATA_HYPOTHESIS_GROUP`); without the variable, no third-party script.
- Tab title and search results with the spec name (`Base · 1. Overview`), without changing the H1.
- Home page grouped by topic and `nav` group.

## 2026-11-06: sidebar topics

Details in [docs/changelog/2026-11-06-sidebar-topics.md](docs/changelog/2026-11-06-sidebar-topics.md).

- Each family (ECSON, UnQuery, CRUD API) is a `starlight-sidebar-topics` topic, with its own sidebar, built from `nav` in `specs.config.yaml`, chosen in a dropdown selector (`starlight-sidebar-topics-dropdown`). The home page still lists all the specs.
- Favicon served from `static/`, copied to `public/` on every generation.
- `--site-url` and `LINGODATA_SITE_URL` reach Astro's `site` through the same path (`src/generated/astro.json`).
- Build and tests on a machine with only Bun (>= 1.3.3).
- Remote mode with one clone per repository and commit (3 clones instead of 10).

## 2026-11-06

Site v1. Details in [docs/changelog/2026-11-06-site-v1.md](docs/changelog/2026-11-06-site-v1.md).

- Specs generator (ECSON, UnQuery, and CRUD API) with validation, reference resolution, and a legacy link map, in local mode or through sparse clones.
- Outputs: Starlight site (48 pages, 0 broken links), per-spec Markdown, `llms.txt`, `llms-full.txt`, `lingodata.sqlite`, and `manifest.json`.
- Real build with 10 specs, 405 rules, and 337 references; 2 content warnings in Views.
- Documentation: README, `docs/decisions.md`, and `docs/sqlite-schema.md`.
- 2026-11-30: deploy with read-only deploy keys for the private spec repos (instead of the token)
- 2026-12-01: home "For implementers" updated: packages on npm, UnQuery without data-source translators, CRUD implementation in progress.
