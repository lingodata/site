# Plan: sidebar topics and pending items of site v1

Date: 2026-11-06. Branch: `feat/sidebar-topics` (worktree `~/repos/scaleblocks/.worktrees/sidebar-topics`). Base: `0638c40`.

## Goal

Each family (ECSON, UnQuery, CRUD API) becomes a topic of `starlight-sidebar-topics`, with its own sidebar, built from `nav` in `specs.config.yaml`. Together with it, four pending items of site v1: favicon, scripts under Bun, `--site-url` in Astro and a single clone per repository in remote mode.

## Tasks

1. **Configuration.** Each first-level item of `nav` is a topic. `collapsed` on the first level becomes an error (a topic does not collapse). The fixture passes `collapsed` to the subgroup. Test first.
2. **Generator: topics.** `renderSidebar` now returns topics `{ label, link, items }`, with `link` pointing to the first page of the topic. The generator writes `src/generated/astro.json` with `title`, `site` and `topics` in place of `sidebar.json`. Test first.
3. **Astro.** Install `starlight-sidebar-topics` 0.9.0 (exact version). `astro.config.mjs` reads `astro.json` and passes the topics to the plugin. Without `astro.json` (generator did not run), it uses the title and URL from the configuration and does not enable the plugin. The home page is `splash`, with no sidebar, so it stays out of the topics without `exclude`.
4. **Site URL.** The generator resolves the URL (`--site-url`, then `LINGODATA_SITE_URL`, then `site.url`), validates it (empty or absolute `http(s)`) and writes it to `astro.json`. Astro uses that value. If `LINGODATA_SITE_URL` at Astro build time differs from the generated value, the build fails with a clear message. Test first.
5. **Favicon.** Versioned `static/` directory copied to `public/` on every generation, with `static/favicon.svg`. A generated file with the same path as a static one is an error. Test first.
6. **Bun.** Reproduced: with no Node on the PATH, `bun run` creates a `node` that points to Bun, so the generator runs; what fails is `astro build` on Bun 1.2.19 (`DecompressionStream is not defined`, available from Bun 1.3.3) and `node --test`. Fix: requirement Bun >= 1.3.3; `test` and `test:e2e` go through a runner that uses `bun test` on Bun and `node --test` on Node. Verify with a PATH containing only Bun.
7. **Remote mode.** One `ls-remote` per repository and ref, one sparse clone per repository and sha with the paths of all its specs, in `.cache/sources/<repo>/<sha>`. The marker stores the paths; the cache is reused when it covers all the requested paths. A missing path is an error only for its own spec. Test first.
8. **Verification.** Local and remote build, tests, typecheck, browser (topic switching, sidebars, home, links between topics, search). README, `docs/decisions.md`, changelog.
