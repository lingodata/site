# Selector in the top bar, new home page and publishing on GitHub Pages

Date: 2026-11-30. Branch: `feat/navbar-home-pages` (worktree `~/repos/lingodata/.worktrees/site-home`). Base: `a63ed30` (`origin/main`).

## Goals

1. Move the spec selector from the sidebar to the top bar, on desktop and mobile, with keyboard and aria.
2. Title "LingoData", without a space, everywhere.
3. Publish on GitHub Pages at `lingodata.3gr.am`, with redirection of the spec roots.
4. A better home page.

Requests that arrived during the session: Apache 2.0 license with copyright 2026 Gustavo Gondim; CRUD in `lingodata/crud` (in place of `scaleblocks/crud`); mandatory secret while the libs are private.

## What changed

- Dependencies: Astro 7.4.7 to 7.4.13, Starlight 0.42.10 to 0.43.2, astro-mermaid 2.2.0 to 2.2.1, mermaid 12.3.0 to 12.4.0; `starlight-sidebar-topics` 0.9.0 was already the latest. New: `@playwright/test` 1.65.1. Removed: `starlight-sidebar-topics-dropdown`. Changelogs checked: Starlight 0.43 started to respect Astro's `scopedStyleStrategy` (default `attribute`), which requires passing attributes along when a component passes `class` to a child (done in `TopicsMenu`); the Astro and mermaid patch versions have no change that affects the site.
- Spec selector: `TopicsMenu.astro`, `Header.astro` and `Sidebar.astro` (decision 35). The sidebar only lists the sections of the chosen spec.
- Title `LingoData` in `specs.config.yaml`, in `astro.config.mjs`, in the README and in the CSS. The text of the specs belongs to each repository and did not change here (the specs already use "LingoData").
- URL `https://lingodata.3gr.am` in `site.url`, `static/CNAME`, generated redirects (decision 36): `/ecson`, `/estype` and `/unquery` go to `introduction/`; `/base`, `/http` and `/mcp` to `overview/`; `/async`, `/metadata`, `/relationships`, `/schema` and `/views` to the single section of each one.
- CRUD in `lingodata/crud` (8 specs). Local mode expects `~/repos/lingodata/crud`; until it has commits, the build uses a directory with symbolic links (`/tmp/ld-sources`, see README).
- Home page: `src/home/index.mdx` with hero, diagram (`SpecDiagram.astro`), cards with version and status (`SpecCard.astro`), examples in tabs (ECSON value, ESType schema, UnQuery filter, CRUD request over HTTP and over MCP, all copied from the specs), reference implementations, tool outputs (`llms.txt`, `llms-full.txt`, SQLite, `manifest.json`), tables of all the specs and license (decision 37). `<title>` of the home page: "LingoData: open specifications for data interoperability" (previously it came out as "LingoData | LingoData").
- Footer with the license on every page; `NOTICE` (decision 40).
- Workflow `.github/workflows/deploy.yml` (decision 38), validated with `actionlint`.
- Browser tests (decision 39) and `test:e2e` script with generator and browser.

## Result

- Final build with `LINGODATA_SOURCE_ROOT=/tmp/ld-sources LINGODATA_SITE_URL=https://lingodata.3gr.am`: 11 specs, 52 sections, 528 rules, 29 rule-refs, 634 references; 0 errors, 0 warnings (no diverging home page example); 54 pages plus 11 redirects; 0 broken links.
- With `LINGODATA_SOURCE_ROOT=~/repos`, the build fails only because `~/repos/lingodata/crud` still has no commits (the author is creating the repository).
- Generator remote mode checked with the CRUD still in `scaleblocks/crud` (temporary config): 4 clones, same numbers.
- Tests: 206 unit; 2 generator end-to-end; 42 browser (desktop and mobile), plus 6 screenshots.
- Screenshots in `/tmp/ld-home/`: `home-desktop-light.png`, `home-desktop-dark.png`, `home-mobile-light.png`, `home-mobile-dark.png`, `selector-desktop.png`, `selector-mobile.png`.

## Learnings

- Astro 7 detects AI agents and sends `astro preview` to the background (with JSON output); `--ignore-lock` keeps the server in the foreground and allows several instances.
- With GitHub Actions publishing, the `CNAME` file is ignored; the domain is configured in Settings > Pages, before the DNS.
- Starlight's Header clips the title with `overflow: clip`: anything with a floating list needs to stay outside that container.
- In MDX, fenced code blocks can be indented (inside `<TabItem>`), because MDX turns off indented code.

## Pending items and next steps

- Author: publish `lingodata/crud`, enable Pages, DNS in Cloudflare and secret (step by step in the README, "Publishing" section).
- When `~/repos/lingodata/crud` has commits, run `LINGODATA_SOURCE_ROOT=~/repos bun run build` and delete `/tmp/ld-sources`.
- The links to the reference implementations on the home page return 404 for visitors while the lib repositories are private; the home page says so.
- Workflow in the spec repositories to trigger `repository_dispatch` (`specs-updated`).
