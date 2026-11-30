# Review version, spec name in search and home page by topic

Date: 2026-11-11. Branch: `feat/review-search-home` (worktree `~/repos/scaleblocks/.worktrees/review-search-home`). Base: `5af50e1`.

## Goal

Three requests from the coordinator: a version of the site for review with Hypothesis annotations in a private group; the spec name in the page titles and in the search results, because titles such as "1. Overview" repeat; and the home page grouped by topic.

## What changed

- **Review with Hypothesis.** With `LINGODATA_REVIEW=1` and `LINGODATA_HYPOTHESIS_GROUP`, all pages load the Hypothesis client with the sidebar open, highlights always visible and the group as the only group (`group` and `groupsAllowlist`). Without the variable, no third-party script. Logic in `src/site/review.ts`, wired into Starlight's `head` by `astro.config.mjs`.
- **Canonical.** Starlight already writes `<link rel="canonical">` from `site`; documented that annotations attach to the page URL and that a review build must have `LINGODATA_SITE_URL`.
- **Title and search.** `<title>` and `og:title` become `Base · 1. Overview`; Pagefind shows the same title in the results. The H1 does not change.
- **Home page.** One section per topic and one subsection per `nav` group, each with the table of its specs.

## Decisions

Items 26 to 29 of `docs/decisions.md`. Main ones:

- "Focus group" implemented with the client's `group` option; the `focus` option in the documentation only accepts a user.
- `LINGODATA_REVIEW` read only by Astro; accepted values `1`, `0` or empty; group ID validated.
- Search title through `data-pagefind-meta="title"` with the content in a hidden element ignored by the index.

## Result

- Normal build (`LINGODATA_SOURCE_ROOT=~/repos bun run build`): 10 specs, 46 sections, 405 rules, 0 errors and 0 generator warnings; 48 pages; 0 broken links; no reference to `hypothes.is` in `dist/`.
- Review build (with `LINGODATA_REVIEW=1`, group `myRNybBr` and site URL): the 48 pages load Hypothesis; canonical present; 0 broken links. With `LINGODATA_REVIEW=1` and an empty group: warning and no script.
- Tests: 185 unit and 2 end-to-end passing; `typecheck` clean.
- Browser (Playwright, static servers on ports 4333 and 4334, already stopped): 12 checks passing. In the review build, the Hypothesis sidebar opens on the group `myRNybBr` and asks for login ("Group unavailable… You may need to log in"), as expected for a private group without a session; in the normal build, no request to another host. Title `Base · 1. Overview | Lingo Data` with H1 `1. Overview`; searching for "overview" shows `HTTP · 1. Overview`, `MCP · 1. Overview` and `Base · 1. Overview`; the home page shows ECSON, UnQuery and CRUD API (Base, Extensions, Protocols).
- The group exists in the Hypothesis API: `lingodata-review`, private (checked with the local token, which was not saved).

## Learnings

- The Hypothesis client reads `group` from the JSON configuration as a direct link group; `focus` filters by user.
- Starlight already emits canonical when there is a `site`; Hypothesis uses that link to identify the document.
- In Pagefind, `data-pagefind-ignore` removes the text from the index but keeps metadata; in the `data-pagefind-meta="key:value"` attribute, the comma separates metadata.

## Pending items

- Check, logged in to Hypothesis, that the sidebar shows only the group `lingodata-review` and that annotating works (needs the author's account).
- Define the published URL of the review version; without it, annotations stay attached to the host serving the pages.
- The Hypothesis client also calls `sentry.io` (the client's own error reporting), only in the review build.

## Next steps

- Integrate `feat/review-search-home`.
- Publish the review build with the final `LINGODATA_SITE_URL` and invite the reviewers to the group.
