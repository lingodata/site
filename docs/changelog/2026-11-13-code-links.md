# Links for error codes, Warning codes and rules of other specs

Date: 2026-11-13. Branch: `feat/code-links` (worktree `~/repos/lingodata/.worktrees/code-links`). Base: `63e5aaf`.

## Goal

Request from the author in the manual review: "internal ref link" on every code cited in the text, including error codes. Until now, an unqualified `` `CODE` `` only became a link to a rule of the current spec; error codes and Warning codes stayed as text.

## What changed

- **Definitions.** The parse detects the defined codes: the first cell of tables with a `Code` header and the paragraph "`X` is a Warning code of this specification". Each definition gets the anchor `#CODE` (site and plain Markdown) and does not become a link.
- **Mentions.** An unqualified `` `CODE` `` resolves to a rule of the current spec, a code of the current spec, a code defined in a single other spec (Base, in the common case) and a rule of a single other spec. Applies in prose, tables and rule text. More than one other spec: ambiguity warning, no link. ``Spec `CODE` `` tries rule and then code.
- **Validation.** A code defined twice in the same spec, or equal to a rule of the same spec, is an error.
- **SQLite.** New `codes` table; references with `kind = 'code'`.
- **End-to-end test** with the repositories read from the configuration (ECSON and UnQuery moved to `lingodata/`).
- README, `docs/sqlite-schema.md`, decisions 31 to 33.

## Result

Build with the reviewed specs (temporary `LINGODATA_SOURCE_ROOT` with `lingodata/ecson` and `lingodata/unquery` pointing to `~/repos/lingodata/.worktrees/{ecson,unquery}-rev` and `scaleblocks/crud` to `~/repos/scaleblocks/.worktrees/crud-rev`):

- 10 specs, 46 sections, 407 rules, 29 `rule-ref`, 458 references (previously 342); 0 errors, 0 warnings; 48 pages; 0 broken links.
- 27 defined codes: Base 18 (11 error, 7 Warning), Metadata 2, Relationships 3, Schema 3, HTTP 1 (`CONDITION_IGNORED`).
- 101 code mentions became links (74 inside rule text), covering 26 of the 27 codes; only `DEPRECATED` (Base) is not cited anywhere. By target: Base 82, Schema 10, Metadata 5, Relationships 3, HTTP 1.
- 15 unqualified mentions of rules of another spec became links.
- No ambiguity warning.
- HTML check: the 27 definitions have an anchor and no mention of a code or rule was left without a link outside code blocks and headings. In the plain Markdown, the 312 anchors of cited codes and rules exist.
- Tests: 200 unit; 2 end-to-end against the worktrees and against `~/repos`; `typecheck` clean.

## Pending items

- Headings (`##`) still have no links, as before (v1 decision).
- Detection depends on the `Code` header and on the phrase "is a ... code of this specification"; a spec that defines codes in another way will not get an anchor. The README documents both forms.
