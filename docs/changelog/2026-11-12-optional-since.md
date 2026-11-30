# Optional `since` in rules

Date: 2026-11-12. Branch: `feat/optional-since` (worktree `~/repos/scaleblocks/.worktrees/optional-since`). Base: `5212f9d`.

## Goal

During the review, the author decided that the `since` field of the rules is unnecessary across the whole family, for now. The coordinator already removed `since` from the 405 rules in the spec worktrees (`ecson-rev`, `unquery-rev`, `crud-rev`, not yet integrated). The site needs to accept rules without `since`.

## What changed

- Validation: `code`, `requirement` and `text` are now required. A present `since` is still validated (text and SemVer).
- Without `since`, nothing about "since" on the site, in the plain Markdown, in `llms-full.txt`; in the SQLite, the column is null. Single computation in `ruleSince()` (`parse.ts`).
- Fixture: the `BETA_ONE` rule is left without `since`; new tests for the site, the plain Markdown, `llms-full.txt`, the SQLite and the validation.
- The end-to-end test accepts `LINGODATA_SOURCE_ROOT` (default `~/repos`).
- README (new "Rule format" section), SQLite schema, design and decision 30.

## Result

- Build with the specs without `since` (`LINGODATA_SOURCE_ROOT=/tmp/lingodata-src`, symlinks `scaleblocks/{ecson,unquery,crud}` to the `*-rev` worktrees): 10 specs, 46 sections, 405 rules, 29 `rule-ref`, 335 references, 0 errors and 0 warnings; 48 pages; 0 broken links. No `since <version>` in `dist/` (the remaining occurrences of "since" are spec prose and the CSS rule `.ld-since`); SQLite with 405 rules and 0 `since` filled in.
- Generation against `~/repos` (specs still with `since`): 0 errors and 0 warnings; the rules show `since` as before.
- Tests: 187 unit; 2 end-to-end against the worktrees and against `~/repos`; `typecheck` clean.

## Pending items

- When the spec worktrees are integrated, the normal build (`LINGODATA_SOURCE_ROOT=~/repos`) will come out without `since` with no change to the site.
- If `since` does not come back, the `.ld-since` class and the SQLite field can be removed in a future cleanup.
