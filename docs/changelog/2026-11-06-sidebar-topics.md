# Sidebar topics and site v1 pending items

Date: 2026-11-06. Branch: `feat/sidebar-topics` (worktree `~/repos/scaleblocks/.worktrees/sidebar-topics`). Base: `0638c40`. Plan: `docs/superpowers/plans/2026-11-06-sidebar-topics.md`.

## Goal

The author does not want everything concentrated on the same site: each family (ECSON, UnQuery, CRUD API) becomes a topic with its own sidebar, via `starlight-sidebar-topics`, with topics and groups coming from `specs.config.yaml`. Along with that, four pending items from site v1: favicon returning 404, scripts under Bun, `--site-url` not reaching Astro, and one clone per spec in remote mode.

## What changed

- **Topics.** Each first-level item of `nav` becomes a topic: ECSON, UnQuery and CRUD API (groups Base, Extensions and Protocols). The generator writes `src/generated/astro.json` (title, URL and topics) in place of `sidebar.json`; `astro.config.mjs` passes the topics to plugin 0.9.0. The link of each topic is its first page. `collapsed` on a topic and a topic without a spec became configuration errors.
- **Home page.** It still lists the 10 specs, without a topic: the `splash` template has no sidebar and the plugin ignores those pages, so the `exclude` option was not needed.
- **Favicon.** New versioned `static/` directory, copied to `public/` on every generation; `static/favicon.svg` is the default Starlight favicon (the same one as site 0.1). A `static/` file that collides with a generated one is an error.
- **Site URL.** The generator resolves `--site-url`, `LINGODATA_SITE_URL` and `site.url`, validates it and writes it to `astro.json`; Astro uses that value. A diverging variable in `astro build` stops the build. An invalid `site.url` is also an error.
- **Bun.** The requirement became Bun >= 1.3.3. `test` and `test:e2e` use `test/run.ts` (`node --test` on Node, `bun test` on Bun). `~` in `--source-root` reads `HOME` first.
- **Remote mode.** One sparse clone per repository and sha, with the directories of all its specs, in `.cache/sources/<repo>/<sha>`. 3 clones instead of 10.

## Adjustment: dropdown selector (2026-11-07)

At the author's request, the topic list became a dropdown with `starlight-sidebar-topics-dropdown` 0.7.1, following the official getting started guide (decision 25). Local build: 48 pages, 0 broken links; 178 unit tests and 2 end-to-end tests passing; `typecheck` clean. Browser (Playwright, desktop 1400x900 and mobile 390x844, static server on port 4332): 55 checks passing. The button shows the current topic in each family; the menu opens closed, lists the 3 topics with the current one marked and switches topics; the plugin's old list is gone; the home page still has no sidebar; a link between topics updates the dropdown; clicking outside closes the menu. Esc does not close it (the component does not handle the key).

Learning: Astro 7's `astro preview` registers one server per project; with a preview already open for this worktree, `astro preview --port` only reports the existing one. To check without touching someone else's preview, use a static server over `dist/`.

## Decisions

Items 19 to 24 of `docs/decisions.md` (16 was superseded by 23). Main ones:

- Topics come from `nav`, with no new configuration key.
- Home page outside the topics through the `splash` template, without `exclude`.
- `astro.json` as the single source of title, URL and topics for Astro.
- `static/` for hand-written static files; `public/` remains entirely generated.
- Scripts keep calling `node`; `bun run` resolves `node` to Bun when there is no Node.

## Result

- Local build (`LINGODATA_SOURCE_ROOT=~/repos bun run build`): 10 specs, 46 sections, 405 rules, 29 `rule-ref`, 337 references, 0 errors and 0 generator warnings (the 2 Views warnings from v1 disappeared with the text change at the source). Astro: 48 pages. `check-links`: 0 broken links.
- Cold remote build (`bun run build` without the variable): 26 s in total, generator 23 s cold and 6 s with cache, 3 clones. `dist/` identical to the local mode one, except `manifest.json` (time and `mode`) and `lingodata.sqlite`.
- Bun only on PATH: build, tests and end-to-end pass on Bun 1.3.3 and 1.4.4. On Bun 1.2.19 `astro build` fails (`DecompressionStream`).
- `--site-url https://specs.example.org/` reaches the sitemap and `llms.txt`; a diverging `LINGODATA_SITE_URL` in `astro build` stops with a message.
- Tests: 178 unit and 2 end-to-end passing on Node and Bun; `typecheck` clean.
- Browser (Playwright, headless Chromium, preview on port 4331): 27 checks passing. Home page without a sidebar and with the 10 specs; favicon 200; in each topic, the list shows ECSON, UnQuery and CRUD API with the current one highlighted and a sidebar with only its pages; CRUD API with Base, Extensions (Async, Metadata, Relationships, Schema, Views) and Protocols (HTTP, MCP); pagination stops at the topic boundary; Base links to ECSON and HTTP links to UnQuery change the topic and the anchor exists; search finds pages from other topics and the result opens in the right topic; on mobile the 3 topics appear in the menu.

## Learnings

- `starlight-sidebar-topics` only looks up the topic for pages with a sidebar; a page without a topic and without `exclude` breaks the build with an error.
- The plugin marks the current topic with the class `starlight-sidebar-topics-current`, without `aria-current`; the dropdown uses `starlight-sidebar-topics-dropdown-current-item`.
- `bun run` creates a `node` pointing to Bun when Node is not on PATH; the "Bun only" failure came from the runtime (Bun 1.2 without `DecompressionStream`), not from the scripts.
- Bun's `homedir()` does not follow a `HOME` changed at runtime.
- Astro 7 runs `astro preview` detached from the terminal (with `astro preview stop`); to avoid taking down someone else's preview, stop it by pid.

## Pending items

- Page titles repeat across specs ("1. Overview", "2. References"), and search results do not say which spec a page comes from. The spec name could be included in the title or in the Pagefind metadata.
- The home page is a single table; grouping by topic would be consistent with the sidebar.
- In the dropdown, Esc does not close the menu and the current topic item barely stands out in the open menu (the button already shows the current topic).
- Topics without an icon or badge (the configuration could accept the plugin's `icon` and `badge`).
- The 3 `ls-remote` calls and the remote mode clones run in sequence; they can be parallelized.
- Remaining v1 pending items: ABNF without highlighting, duplicate anchors in `llms-full.txt`, Astro warnings (empty `i18n` collection, mermaid bundle above 500 kB).

## Next steps

- Integrate the `feat/sidebar-topics` branch (coordinator).
- When the `async` extension leaves the CRUD, move the spec in `nav` and `specs`; no code change is needed.
