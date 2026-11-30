# LingoData: specs site

Site, generator, and outputs (Starlight site, SQLite, per-spec markdown, and `llms.txt`) of the LingoData family of specs: ECSON, ESType, UnQuery, and CRUD API (Base, extensions, and protocols).

The specs live in the repositories of each family; this repository gathers them through a partial clone, per spec and per ref. The generator reads the specs, validates the content, resolves the references between rules and sections, and writes the files that Astro (Starlight) turns into a site. Design: `docs/superpowers/specs/`.

## Requirements

- Node 24 or Bun 1.3.3 or newer. Everything runs on both, including on a machine with only Bun: the scripts call `node`, and `bun run` points `node` to Bun itself when Node is not installed. Bun 1.2 runs the generator, but not `astro build` (it lacks `DecompressionStream`, which arrived in Bun 1.3.3).
- git. In remote mode, git needs access to the spec repositories (`lingodata/ecson`, `lingodata/estype`, `lingodata/unquery`, `lingodata/crud`); the first three are private until the libraries are published on npm.

## Installation

```bash
bun install
```

## Commands

Local mode (reads the working tree of local checkouts, in `<dir>/<owner>/<name>`):

```bash
LINGODATA_SOURCE_ROOT=~/repos bun run build
```

`build` chains several commands, so the environment variable is the way to choose local mode in it. The `--source-root` option is for calling the generator directly (`bun run generate --source-root ~/repos`).

Remote mode (without `LINGODATA_SOURCE_ROOT`): one shallow, partial, sparse clone per repository and commit, with the directories of all the specs in that repository, stored in `.cache/sources/<repo>/<sha>` (`lingodata/crud` becomes `lingodata_crud`) and reused as long as the ref's sha does not change and the clone covers the requested directories. The 11 current specs make 4 clones (`lingodata/ecson`, `lingodata/estype`, `lingodata/unquery`, and `lingodata/crud`).

```bash
bun run build
```

The other commands:

- `bun run dev`: generates and opens the Astro development server (accepts `LINGODATA_SOURCE_ROOT`).
- `bun run preview`: serves the already built `dist/`.
- `bun run generate`: only the generator step, without Astro.
- `bun run check-links`: checks the internal links of `dist/`.
- `bun run test`: unit tests (`test/run.ts` runs `test/*.test.ts` with `node --test` on Node and with `bun test` on Bun).
- `bun run test:e2e`: end-to-end test with the real specs (needs the local checkouts; it also checks execution under Bun) and then the browser tests with Playwright (`test/browser/*.spec.ts`): spec selector on desktop and mobile, redirects, title, and home. See "Browser tests".
- `bun run typecheck`: type checking (`tsc --noEmit`).
- `bun src/generator/cli.ts generate`: the same generator run by Bun, with output identical to Node's.

`bun run build` chains `generate`, `astro build`, and `check-links dist`. A validation error or a broken link stops the build.

### Generator options

`cli.ts generate [--root <dir>] [--config <file>] [--source-root <dir>] [--site-url <url>]`

- `--root`: root of the site repository, where the outputs are written (default: current directory).
- `--config`: configuration file (default: `<root>/specs.config.yaml`).
- `--source-root`: reads the specs from local checkouts (variable `LINGODATA_SOURCE_ROOT`); without it, uses sparse clones.
- `--site-url`: overrides `site.url` from the configuration (variable `LINGODATA_SITE_URL`).

`cli.ts check-links [dist]` checks the internal links of the built site (default: `dist`).

### Site URL

- The generator resolves the URL in this order: `--site-url`, `LINGODATA_SITE_URL`, `site.url`. It must be empty or an absolute `http(s)` URL.
- The resolved URL goes into `llms.txt` and into `src/generated/astro.json`, from which `astro.config.mjs` takes Astro's `site`. This way `--site-url` and the variable have the same effect.
- With `bun run build`, use the variable (`LINGODATA_SITE_URL=https://... bun run build`), because the command chains several steps. With the generator called directly, use `bun run generate --site-url https://...` followed by `astro build`.
- If `LINGODATA_SITE_URL` is set during `astro build` with a value different from the one the generator used, the build stops with a message asking to generate again.
- Without a URL, `llms.txt` uses paths from the root and Astro skips the sitemap.
- The published URL is `https://lingodata.3gr.am` (in `site.url`), with no base path. The domain goes in `static/CNAME`, copied to `public/CNAME` and from there to `dist/CNAME`; when publishing through GitHub Actions, GitHub ignores this file and uses the domain from the Pages settings (see "Publishing (GitHub Pages)").

### Browser tests

- `playwright.config.ts` defines two projects, `desktop` (1280×800) and `mobile` (Pixel 7, with touch), both on Chromium. Install the browser once with `bunx playwright install chromium`.
- `test/browser/serve.ts` serves `dist/` with `astro preview --ignore-lock` on port 4391 (or `LINGODATA_E2E_PORT`), which lets each worktree run its own instance. Without `dist/`, it generates the site first (honoring `LINGODATA_SOURCE_ROOT`). `--ignore-lock` keeps the server in the foreground: without it, Astro 7 sends `preview` to the background when it detects an AI agent, and Playwright loses control of the process.
- The tests read `src/generated/astro.json` and `src/generated/specs.json` from the last build, so run `bun run build` first when the specs or the configuration change.
- Screenshots for review: `LINGODATA_SCREENSHOTS=/tmp/ld-home npx playwright test screenshots` saves the home page in the light and dark themes and the open selector, on desktop and mobile.

### Review version (Hypothesis)

```bash
LINGODATA_REVIEW=1 LINGODATA_HYPOTHESIS_GROUP=myRNybBr LINGODATA_SITE_URL=https://<published-host>/ bun run build
```

- With `LINGODATA_REVIEW=1` and a group in `LINGODATA_HYPOTHESIS_GROUP`, every page loads the [Hypothesis](https://web.hypothes.is/) client (`https://hypothes.is/embed.js`) with the sidebar open, highlights always visible, and the group as the only group in the sidebar (`group` and `groupsAllowlist` options).
- Without `LINGODATA_REVIEW`, or with an empty group, no page loads a third-party script. `LINGODATA_REVIEW=1` without a group warns during the build and proceeds without Hypothesis.
- The group is private: reviewers need to log in to their Hypothesis account and be members of the group. No token goes into the repository or the site.
- Annotations attach to the page URL. Hypothesis uses the `<link rel="canonical">`, which Starlight writes from `site` (the site URL, see above). With `LINGODATA_SITE_URL` set, annotations survive a change of host (a local preview, another domain); without it, they attach to the address of whoever serves the pages, and the build warns. Changing a page's path (the section `slug`) detaches the page from the old annotations.

## Outputs

In `dist/` (publication):

- `<spec URL path>/<slug>/`: one page per section (`03-general-rules.md` of Base becomes `/crud/base/general-rules/`). The URL path of a spec is `/<spec>` (`/ecson`), after the `urlPrefix` of its `nav` groups when they have one (`/crud/base`, see "Configuration"). The tab title and the title in search results carry the spec's `refName` (`Base · 1. Overview`); the page title (H1) stays as in the source.
- `/`: the home page (see "Home page").
- `<spec URL path>/`: redirects to the first page of the spec (`/ecson/` goes to `/ecson/introduction/`, `/crud/base/` to `/crud/base/overview/`), and each `urlPrefix` path to the first page of its group (`/crud/` goes to `/crud/base/overview/`). These are static pages from Astro's `redirects`, with `meta refresh`, `link rel="canonical"` on the site URL, and a link to the destination. The generator builds the list from `specs` and `nav` (the first section of each spec and group) and writes it to `src/generated/astro.json`; nothing is written by hand. It works with and without a trailing slash (GitHub Pages takes `/ecson` to `/ecson/`).
- Old URLs of the specs a `urlPrefix` moved: `/<spec>` and every old page `/<spec>/<slug>/` (`/base/`, `/base/general-rules/`) redirect to the new URL (`/crud/base/overview/`, `/crud/base/general-rules/`). The generator writes these pages to `public/` from the configuration (list in `movedRedirects` of `src/generated/astro.json`). Besides the `meta refresh`, `noindex`, canonical link, and link of Astro's pages, a script keeps the `#hash`, which a `meta refresh` drops, so `/base/general-rules/#312-fields` lands on the heading. They are not in the sitemap.
- `<spec URL path>.md`: the whole spec in plain Markdown (`/ecson.md`, `/crud/base.md`). Links to other specs are relative to each file (`../ecson.md#...` from `/crud/http.md`).
- `/llms.txt` and `/llms-full.txt`: index and full content for language models.
- `/lingodata.sqlite`: database with specs, sections, headings, rules, and references (schema in `docs/sqlite-schema.md`).
- `/manifest.json`: URL path and Markdown file of each spec, its origin (repository, ref, sha, mode, `dirty` flag), and generation time.

The generator writes to `src/content/docs/` (pages), `src/generated/` (`astro.json`, with title, URL, sidebar topics, redirects, and the redirects of moved specs; `specs.json`, with the version, status, and first page of each spec, read by the home page; and `report.json`) and `public/` (the files above). These paths, plus `.cache/`, `dist/`, and `.astro/`, are ignored by git. The generator never writes to the spec directories.

`public/` is erased and rebuilt on every generation. Static files written by hand, such as `favicon.svg` and `CNAME`, live in `static/` (versioned) and are copied to `public/` on every generation, with the same relative path. A file in `static/` with the path of a generated file (for example `static/llms.txt`) is an error.

`src/generated/report.json` holds the errors, warnings, and statistics of the last run. If there is an error, nothing is written besides it.

## Configuration (`specs.config.yaml`)

- `site`: `title`, `description`, and `url` (may be empty).
- `nav`: side navigation tree. Each item has `label` and `specs` (list of names) or `groups` (nested items). Every configured spec must appear exactly once.
  - Each first-level item is a **topic** of [`starlight-sidebar-topics`](https://starlight-sidebar-topics.netlify.app/): the family appears in the spec selector in the top bar, next to the title (see "Spec selector"), and has its own sidebar, with only its own pages. The topic link leads to its first page, in `nav` order. A topic does not accept `collapsed` and must have at least one spec.
  - Inside a topic, `groups` become sidebar groups (with optional `collapsed`). An item with a single spec and no subgroups lists the sections directly; with several specs, each spec becomes a group with its `refName`.
  - The home page does not belong to any topic: it uses Starlight's `splash` template, with no sidebar, and lists all the specs, grouped by the same `nav` tree (see "Home page").
  - To change the division (for example, take `async` out of the CRUD API), just edit `nav` and `specs`; no topic is fixed in the code.
  - `urlPrefix` (optional, on any item): lowercase URL path segments without leading or trailing `/` (`crud`, `api/v1`), put before the URL of every spec under the item, after the prefixes of its parent items. The CRUD API topic has `urlPrefix: crud`, so its specs live in `/crud/base/`, `/crud/http/`, and so on, and `/crud` redirects to the first page of the topic. The old URLs (`/base/...`) keep working, as redirect pages on the site and as links in the spec sources. The configuration rejects overlapping paths: a spec inside another spec's path, a prefix equal to a spec path or to the old root of a moved spec, and two items with the same prefix path.
- `specs`: list with, for each spec, `name` (last segment of its URL path and equal to the `name` in `spec.yaml`), `refName` (name used in textual references, such as `Base`), `repo` (`owner/name`), `path` (directory of the spec inside the repository), and `ref` (branch or tag).
- `baseSpec`: name of the spec that plays the role of Base when checking the `base` field of the others (default: `base`).
- `gitBase`: prefix of the clone addresses (default: `https://github.com/`).
- `legacyLinks`: map from old links (site 0.1) to the new paths, a list of `{ from, to }`. An exact match is tried first; then the longest path prefix applies, keeping the remainder and the hash. The map may be empty.

Example of the map in use:

```yaml
legacyLinks:
  - from: /base/terminology/#slug
    to: /base/terminology/#26-general-terminology
  - from: /base/general/
    to: /base/general-rules/
```

With it, `/base/general/#313-resource-ids` becomes `/base/general-rules/#313-resource-ids` (and then `/crud/base/general-rules/#313-resource-ids`, since a `urlPrefix` moved Base: the map may name the old or the new URLs).

## Spec selector

The spec selector (the `nav` topics: ECSON, ESType, UnQuery, CRUD API) sits in the top bar, next to the title. The component is custom (`src/components/TopicsMenu.astro`) and reads data from `starlight-sidebar-topics` (`Astro.locals.starlightSidebarTopics`); `starlight-sidebar-topics-dropdown` was dropped, because it only works inside the sidebar and does not handle Esc or arrow keys.

- `src/components/Header.astro` replaces Starlight's Header: the same content and the same grid, with the selector after the title. The title sits in a container with `overflow: clip` (so it does not cover the search on narrow screens), which is why the selector sits outside it, otherwise the list would be cut off.
- `src/components/Sidebar.astro` repeats the selector at the top of the sidebar only on small screens (`md:sl-hidden`), where the sidebar is the mobile menu. On desktop, the sidebar only lists the sections of the current topic.
- On small screens, the Header selector only appears on pages without a sidebar (the home page); on the others, it is in the menu.
- On the home page, which has no topic, the button says "Specs" and no item is marked.
- Accessibility (WAI-ARIA navigation "disclosure" pattern): `nav` with `aria-label="Specifications"`, button with `aria-expanded` and `aria-controls`, accessible name "Specification: <topic>", current item with `aria-current="true"`. Keyboard: Enter or Space open and close; down or up arrow opens and moves to the current item (or the last one); arrows, Home, and End move through the list; Esc closes and returns focus to the button (on mobile, without closing the whole menu); focus leaving the list or a click outside closes it. The arrow rotation respects `prefers-reduced-motion`.

## Home page

The home page is handwritten in MDX, in `src/home/index.mdx` (outside `src/content/docs/`, which is generated). The generator copies it to `src/content/docs/index.mdx` and:

- replaces the marker `{/* lingodata:specs */}` with the tables of all the specs (version, status, origin, and Markdown), grouped as in `nav`, one level below the template's `##`;
- writes `src/generated/specs.json` (name, `refName`, title, version, status, MCP revision, first page, and Markdown of each spec), read by the components `src/components/home/SpecCard.astro` (card with a handwritten line, the version and status from `spec.yaml`, and a link to the introduction) and `SpecDiagram.astro` (diagram of how the specs fit together, in HTML and CSS);
- checks every code block in the template: every example on the home page is copied from a spec, and one that no section contains anymore (ignoring spaces and line breaks) becomes a warning in the report (`home example not found in any spec`). The end-to-end test requires zero warnings of this kind.

Without `src/home/index.mdx`, the generator falls back to the old home page, in Markdown (`index.md`), with only the tables. The home page uses Starlight components (`Card`, `CardGrid`, `LinkCard`, `Tabs`) and colors from Starlight variables, legible in both the light and dark themes.

## Publishing (GitHub Pages)

The workflow `.github/workflows/deploy.yml` generates the site in remote mode (sparse clones), with `LINGODATA_SITE_URL=https://lingodata.3gr.am`, and publishes `dist/` with `actions/upload-pages-artifact` and `actions/deploy-pages`. Triggers: push to `main`, `workflow_dispatch` ("Run workflow" button), and `repository_dispatch` of type `specs-updated`.

Private repositories: while `lingodata/ecson`, `lingodata/estype`, and `lingodata/unquery` are private, each has a read-only deploy key (title "lingodata/site build (read-only)"), whose private key lives in the secret `LINGODATA_DEPLOY_KEY_<REPO>` of this repository (GitHub requires one key per repository). The workflow writes each key, creates one SSH host per repository, and rewrites `https://github.com/lingodata/<repo>` to it with `git config url.<...>.insteadOf`, without changing the generator. A repository without a key is cloned over HTTPS (public ones only; with `GIT_TERMINAL_PROMPT=0` a private one fails immediately). Deploy keys require the `lingodata` org option that allows them (turned on 2026-11-30). When the libs become public, the keys and the secrets can go.

What to do once, on GitHub and Cloudflare, in this order (GitHub asks for the domain in the settings before DNS, so nobody publishes another site on the subdomain):

1. In `lingodata/site`, Settings > Pages > Build and deployment > Source: **GitHub Actions**.
2. In Settings > Pages > Custom domain: `lingodata.3gr.am`, and save. With Actions publishing, GitHub ignores the build's `CNAME` file: the domain is whatever is in the settings. `static/CNAME` stays as a record of the domain and for other hosts.
3. On Cloudflare (zone `3gr.am`): `CNAME` record with name `lingodata` and target `lingodata.github.io`, in **DNS only** mode (gray cloud, no proxy), so GitHub can issue the HTTPS certificate. Check with `dig lingodata.3gr.am +noall +answer`.
4. When the certificate is issued, check **Enforce HTTPS** in Settings > Pages. Optional: verify the `3gr.am` domain in the organization (Settings > Pages of the `lingodata` org) to prevent another repository from using it.
5. For each private spec repository: generate an `ed25519` pair, add the public key as a read-only deploy key (`gh repo deploy-key add <pub> -R lingodata/<repo>`), and save the private key as `LINGODATA_DEPLOY_KEY_<REPO>` (`gh secret set ... -R lingodata/site < <key>`). Done on 2026-11-30 for `ecson`, `unquery`, and `estype`.
6. Run the workflow once (Actions > Deploy > Run workflow) or push to `main`.
7. For the spec repositories to trigger publication: in a workflow of each one, `gh api repos/lingodata/site/dispatches -f event_type=specs-updated`, with a token that has write access to **Contents** of `lingodata/site`.

## License

The specs, the reference implementations, and this site are Apache License 2.0, copyright 2026 Gustavo Gondim (`LICENSE` and `NOTICE`). The footer of every page and the home page carry the same information.

## Validation

Errors fail the build; warnings appear in the report and do not fail it. Every message carries the file, the line, and, when applicable, the rule code.

Errors:

- invalid configuration (missing fields, repeated spec, spec outside the navigation or navigation with an unknown spec, `collapsed` on a topic, topic without a spec, `site.url` that is neither empty nor an absolute `http(s)` URL);
- URL from `--site-url` or `LINGODATA_SITE_URL` that is neither empty nor an absolute `http(s)` URL;
- file in `static/` with the path of a generated file in `public/`;
- inaccessible source (missing directory, nonexistent ref, failed clone);
- `spec.yaml` missing, with invalid YAML, or with required fields missing; `name` different from the configured one; `version` that is not SemVer; `base` or `extensions` with an invalid SemVer range;
- section frontmatter missing, without `section` or `title`, or with `spec` different from the spec;
- rule without `code`, `requirement`, or `text` (the required fields; `since` is optional); `requirement` other than `MUST`, `MUST NOT`, `SHOULD`, `SHOULD NOT`, `MAY`; `since` present that is not SemVer; `code` outside `A-Z`, `0-9`, and `_`; duplicate code in the spec;
- `rule-ref` without `code`, for an unknown spec, or for a nonexistent rule;
- broken internal link (including a nonexistent `#hash` on the same page) that the `legacyLinks` map does not resolve;
- relative link that is not `NN-slug.md` or `./NN-slug.md` (with optional `#anchor`) of a section of the current spec, such as `../rules/` or `./other.md`;
- `yaml`/`yml` code block with an info string starting with `rule` that is not exactly `yaml rule` or `yaml rule-ref` (for example ```` ```yml rule ```` or ```` ```yaml rule title="x" ````), which would otherwise vanish from the set of rules;
- error/Warning code defined twice in the same spec, or equal to the code of a rule in the same spec (both would use the `#CODE` anchor).

Warnings:

- recognized textual reference that does not resolve, whether to a rule or code (for example ``Base `NOPE` ``) or to a section (`Base section 9.9`);
- unqualified `` `CODE` `` that is an error/Warning code or a rule of more than one other spec (ambiguous: qualify it with the `refName`);
- `base` or `extensions` range that the target spec's version does not satisfy; extension that is not a configured spec;
- H1 heading number different from the frontmatter `section`;
- file in `sections/` that does not follow the `NN-slug.md` pattern (ignored).

## Rule format

Each rule is a ```` ```yaml rule ```` block with `code`, `requirement`, and `text`, all required. `since` (SemVer version in which the rule appeared) is optional: when absent, the rule appears without a version on the site, in plain Markdown, in `llms-full.txt`, and in SQLite (null `since` column). Other fields (such as `implements`) appear as extras.

## How references become links

- A lone `` `CODE` `` becomes a link, in this order: rule of the current spec; error or Warning code defined in the current spec; code defined in exactly one other spec (a Base code cited in an extension points to Base); rule of exactly one other spec. A code or rule of more than one other spec does not become a link and generates an ambiguity warning. Anything else (keywords, field names) stays as text, without a warning. It applies in running text, in tables, and inside rules.
- `` Spec `CODE` `` (with the `refName` of a configured spec, such as ``Base `REPR_PLAIN_JSON` ``) becomes a link to that spec's rule or, if there is no rule, to the error/Warning code it defines; if neither exists, it generates a warning.
- Error and Warning codes are defined in two ways, and each definition gets the `#CODE` anchor on the section page:
  - the first cell of each row of a table whose first column header is exactly `Code`, when the cell is just the code in backticks (Base 3.4.4 and 3.4.5, extension tables);
  - a paragraph that starts with `` `CODE` is a Warning code of this specification `` (or `an error code`), such as `CONDITION_IGNORED` in HTTP.
  
  The definition itself does not become a link. Tables with another header (such as HTTP's `Error code | Status`, which maps Base codes) only cite the codes, which become links to the definition.
- `section N` (singular) becomes a link to the section of the current spec; `Spec section N` points to another spec. Plural lists (`sections 3 and 4`) stay as text.
- Nothing is transformed inside existing links, code blocks, or right after `RFC <n>,` (citation of another document).
- Internal links in the text (`/base/terminology/#slug`, `#anchor`) are checked against the index; the old ones go through the `legacyLinks` map. A spec moved by a `urlPrefix` takes both its old and its new URL (`/base/overview/` and `/crud/base/overview/`), so the spec sources do not depend on the site layout.
- Relative links only apply to section files of the spec itself (`02-rules.md#21-ids`): they become the section page link on the site and the anchor in plain Markdown. Between specs, use `/<spec>/<page>/#anchor` (or the URL path of the spec on the site, such as `/crud/base/<page>/`).
- The `mcp` field of `spec.yaml` (MCP revision) appears in the page footer and in the version column of the home page, and in the header of the plain Markdown.

## More documentation

- `docs/decisions.md`: builder decisions.
- `docs/sqlite-schema.md`: schema of `lingodata.sqlite`.
- `docs/changelog/2026-11-06-site-v1.md`: summary of the session that built site v1.
- `CHANGELOG.md`: change history.

> All the specs live in the `lingodata` org: `lingodata/ecson`, `lingodata/estype`, `lingodata/unquery`, and, since 2026-11-30, `lingodata/crud` (formerly `scaleblocks/crud`, same `specs/<name>/` structure). In local mode, `LINGODATA_SOURCE_ROOT=~/repos` expects `~/repos/lingodata/{ecson,estype,unquery,crud}`.
>
> While `~/repos/lingodata/crud` does not exist, point `LINGODATA_SOURCE_ROOT` to a directory with that layout made of symbolic links, outside the repository:
>
> ```bash
> mkdir -p /tmp/ld-sources/lingodata
> for r in ecson estype unquery; do ln -sfn ~/repos/lingodata/$r /tmp/ld-sources/lingodata/$r; done
> ln -sfn ~/repos/scaleblocks/crud /tmp/ld-sources/lingodata/crud
> LINGODATA_SOURCE_ROOT=/tmp/ld-sources bun run build
> ```
