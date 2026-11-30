import type { Link, Nodes } from 'mdast';
import type { Diagnostics } from './diagnostics.ts';
import type { SiteIndex } from './site-index.ts';
import type { Config, Target } from './types.ts';
import { parseMarkdown } from './markdown.ts';
import { FRONTMATTER } from './parse.ts';
import { movedSpecs, parseInternalUrl, sitePageUrl } from './hrefs.ts';

/**
 * A resolved reference found in a Markdown string. Offsets are into the `md` string given to findReferences.
 * - `rule`: `` `CODE` `` or `` RefName `CODE` `` naming a rule; the range covers the optional qualifier through the
 *   closing backtick.
 * - `code`: the same forms naming an error or Warning code defined in a table headed `Code` (or in prose).
 * - `section`: `section N` or `RefName section N`; the range covers the whole phrase.
 * - `link`: an internal Markdown link (`[text](/spec/page/#x)`, `[text](/crud/base/page/)`); the range covers only
 *   the URL inside `(...)`, so renderers replace just the URL and keep the link text and title.
 */
export interface Found {
  start: number;
  end: number;
  kind: 'rule' | 'code' | 'section' | 'link';
  /** Link text to render: the original slice for `rule`/`section`; the URL as written for `link`. */
  text: string;
  target: Target;
  /** Exact source slice `md.slice(start, end)`. */
  raw: string;
  resolved: true;
}

export interface FindContext {
  /** Spec of the Markdown being scanned: bare rule codes and unqualified sections resolve here. */
  spec: string;
  /** Section slug of the page the Markdown renders on, for same-page `#hash` links. */
  page: string;
  /** File reported in diagnostics. */
  file: string;
  /** File line of `md` line 1 minus one: diagnostics report `lineOffset + line within md` (0 when md is the whole file). */
  lineOffset: number;
  index: SiteIndex;
  config: Config;
  d: Diagnostics;
  /** Ranges (offsets into `md`) never turned into references: the code definitions themselves. */
  skip?: [number, number][];
}

const RULE_CODE = /^[A-Z][A-Z0-9_]+$/;
/** Text right before `section N` that marks a citation of an external document, e.g. `(RFC 8259, section 6)`. */
const EXTERNAL_CITATION = /\bRFC\s*\d+,?\s*$/;
/** Containers whose text is never scanned for rule or section references. */
const NO_TEXT_REFS = new Set(['link', 'linkReference', 'heading']);
/** A URL scheme (`https:`, `mailto:`, `urn:`): the link is external. */
const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
/** The only supported relative link: a section file of the current spec, `(./)?NN-slug.md(#anchor)?`. */
const RELATIVE_SECTION = /^(?:\.\/)?(\d+-[^/?#]+\.md)(?:#(.*))?$/;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function lineStarts(md: string): number[] {
  const starts = [0];
  for (let i = md.indexOf('\n'); i !== -1; i = md.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

/** 1-based line of `offset` given the line start offsets. */
function lineAt(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo + 1;
}

/** Source range of a link destination as written (without `<...>`), or undefined if it cannot be located. */
function destinationRange(md: string, link: Link, base: number): [number, number] | undefined {
  const start = (link.position?.start.offset ?? 0) + base;
  const end = (link.position?.end.offset ?? 0) + base;
  const last = link.children[link.children.length - 1];
  const from = last?.position?.end.offset !== undefined ? last.position.end.offset + base : start + 1;
  let i = md.indexOf('](', from);
  if (i === -1 || i >= end) return undefined;
  i += 2;
  while (i < end && /\s/.test(md[i]!)) i++;
  if (md[i] === '<') {
    const close = md.indexOf('>', i + 1);
    return close === -1 || close >= end ? undefined : [i + 1, close];
  }
  let j = i;
  let depth = 0;
  while (j < end) {
    const c = md[j]!;
    if (c === '\\') {
      j += 2;
      continue;
    }
    if (/\s/.test(c)) break;
    if (c === '(') depth++;
    else if (c === ')') {
      if (depth === 0) break;
      depth--;
    }
    j++;
  }
  return j > i ? [i, j] : undefined;
}

/** Path prefix test on whole segments: `/a/` and `/a` are prefixes of `/a/b/`; `/al` is not a prefix of `/alpha/`. */
function isPathPrefix(prefix: string, path: string): boolean {
  if (!path.startsWith(prefix)) return false;
  return prefix.endsWith('/') || path.length === prefix.length || path[prefix.length] === '/';
}

/**
 * Applies `legacyLinks`: an exact `from` match of the whole URL first; otherwise the longest `from` (without `#`)
 * that is a path prefix of the URL path, replaced by `to`, keeping the path remainder and the hash.
 */
export function mapLegacyUrl(url: string, legacy: Config['legacyLinks']): string {
  const exact = legacy.find((l) => l.from === url);
  if (exact) return exact.to;
  const hashAt = url.indexOf('#');
  const path = hashAt === -1 ? url : url.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : url.slice(hashAt);
  let best: { from: string; to: string } | undefined;
  for (const l of legacy) {
    if (l.from.includes('#') || !isPathPrefix(l.from, path)) continue;
    if (!best || l.from.length > best.from.length) best = l;
  }
  return best ? best.to + path.slice(best.from.length) + hash : url;
}

/**
 * Applies `legacyLinks`, then maps the old URL of a spec moved by a `urlPrefix` (`/base/overview/`) to its new
 * URL (`/crud/base/overview/`): sources may link to a spec either way, and a legacy link may name either form.
 */
export function mapInternalUrl(url: string, config: Pick<Config, 'nav' | 'specs' | 'legacyLinks'>): string {
  return mapLegacyUrl(mapLegacyUrl(url, config.legacyLinks), movedSpecs(config));
}

function decodeAnchor(a: string): string {
  try {
    return decodeURIComponent(a);
  } catch {
    return a;
  }
}

/**
 * Finds the textual references of a Markdown string (a whole section file, or a rule `text` value) and checks its
 * internal links. A leading frontmatter block (only at offset 0) and code fences, including `yaml rule` fences,
 * are skipped. Text inside links and headings is not scanned for rule or section references.
 *
 * Unresolvable recognized references are reported and not returned: a qualified rule code or a `section N` that
 * does not exist is a warning; a broken internal link (after `legacyLinks` and moved specs) or same-page `#hash` is an error.
 * A relative link (no scheme, not starting with `/` or `#`) must be `(./)?NN-slug.md(#anchor)?` naming a section
 * file of `ctx.spec`: it is returned as a `link` to that page; any other relative link is an error.
 * A bare `` `CODE` `` resolves, in order, to a rule of `ctx.spec`, an error or Warning code defined in `ctx.spec`, a
 * code defined in exactly one other spec, or a rule of exactly one other spec; a code or rule of several other specs
 * is an ambiguity warning; anything else (keywords, field names) is ignored silently. A qualified
 * `` RefName `CODE` `` names a rule of that spec, else a code it defines, else it is a warning. External
 * links and valid same-page `#hash` links are left untouched and not returned. Results are sorted by `start`.
 */
export function findReferences(md: string, ctx: FindContext): Found[] {
  const fm = FRONTMATTER.exec(md);
  const base = fm ? fm[0].length : 0;
  const tree = parseMarkdown(md.slice(base));
  const starts = lineStarts(md);
  const line = (offset: number): number => ctx.lineOffset + lineAt(starts, offset);
  const found: Found[] = [];
  const add = (start: number, end: number, kind: Found['kind'], target: Target, text?: string): void => {
    const raw = md.slice(start, end);
    found.push({ start, end, kind, text: text ?? raw, target, raw, resolved: true });
  };

  const refNames = ctx.index.refNames();
  const alt = refNames.length ? refNames.map(escapeRegExp).join('|') : '(?!)';
  const qualifier = new RegExp(`\\b(${alt})\\s+$`);
  const sectionRe = new RegExp(`(?:\\b(${alt})\\s+)?\\b[Ss]ection\\s+(\\d+(?:\\.\\d+)*)`, 'g');

  const offsets = (n: Nodes): [number, number] | undefined => {
    const s = n.position?.start.offset;
    const e = n.position?.end.offset;
    return s === undefined || e === undefined ? undefined : [s + base, e + base];
  };

  const checkLink = (link: Link): void => {
    const url = link.url;
    const at = offsets(link);
    if (!at) return;
    if (url.startsWith('#')) {
      const anchor = decodeAnchor(url.slice(1));
      if (anchor !== '' && !ctx.index.anchor(ctx.spec, ctx.page, anchor)) {
        ctx.d.error({
          file: ctx.file,
          line: line(at[0]),
          message: `broken link ${url}: no such anchor on ${sitePageUrl(ctx.config, { spec: ctx.spec, page: ctx.page })}`,
        });
      }
      return;
    }
    if (SCHEME.test(url) || url.startsWith('//')) return;
    if (!url.startsWith('/')) {
      relativeLink(link, url, at);
      return;
    }
    const mapped = mapInternalUrl(url, ctx.config);
    const shown = mapped === url ? url : `${url} (mapped to ${mapped})`;
    const fail = (why: string): void => {
      ctx.d.error({ file: ctx.file, line: line(at[0]), message: `broken internal link ${shown}: ${why}` });
    };
    const t = parseInternalUrl(ctx.config, mapped);
    if (!t) return fail('not a /<spec>/<page>/ URL of a configured spec');
    if (!ctx.index.page(t.spec, t.page)) return fail('page not found');
    if (t.anchor !== undefined && !ctx.index.anchor(t.spec, t.page, t.anchor)) return fail(`anchor #${t.anchor} not found`);
    const range = destinationRange(md, link, base);
    if (!range) return fail('cannot locate the URL in the source');
    add(range[0], range[1], 'link', t, md.slice(range[0], range[1]));
  };

  /** `(./)?NN-slug.md(#anchor)?` of the current spec resolves like an internal URL; any other relative link is an error. */
  const relativeLink = (link: Link, url: string, at: [number, number]): void => {
    const fail = (why: string): void => {
      ctx.d.error({ file: ctx.file, line: line(at[0]), message: `broken relative link ${url}: ${why}` });
    };
    const m = RELATIVE_SECTION.exec(url);
    const page = m ? ctx.index.pageOfFile(ctx.spec, m[1]!) : undefined;
    if (!m || page === undefined) {
      return fail(
        `only NN-slug.md(#anchor) links to a section file of spec ${ctx.spec} or /<spec>/<page>/ paths are supported`,
      );
    }
    const t: Target = { spec: ctx.spec, page };
    if (m[2] !== undefined && m[2] !== '') {
      t.anchor = decodeAnchor(m[2]);
      if (!ctx.index.anchor(t.spec, t.page, t.anchor)) return fail(`anchor #${t.anchor} not found on ${sitePageUrl(ctx.config, { spec: t.spec, page })}`);
    }
    const range = destinationRange(md, link, base);
    if (!range) return fail('cannot locate the URL in the source');
    add(range[0], range[1], 'link', t, md.slice(range[0], range[1]));
  };

  const skipped = (at: [number, number]): boolean => (ctx.skip ?? []).some(([s, e]) => at[0] >= s && at[1] <= e);

  /** A bare code that is not in the current spec: one other spec defining it, or an ambiguity warning. */
  const elsewhere = (code: string, at: [number, number], kind: 'code' | 'rule', specs: string[]): boolean => {
    const others = specs.filter((s) => s !== ctx.spec);
    if (others.length === 0) return false;
    if (others.length > 1) {
      const what = kind === 'code' ? `code reference \`${code}\`: defined in specs` : `rule reference \`${code}\`: rule of specs`;
      ctx.d.warn({ file: ctx.file, line: line(at[0]), code, message: `ambiguous ${what} ${others.join(', ')}; qualify it (for example ${refNameOf(others[0]!)} \`${code}\`)` });
      return true;
    }
    const spec = others[0]!;
    const target = kind === 'code' ? ctx.index.codeTarget(spec, code) : ctx.index.ruleTarget(spec, code);
    if (target) add(at[0], at[1], kind, target);
    return true;
  };

  const refNameOf = (spec: string): string => ctx.config.specs.find((s) => s.name === spec)?.refName ?? spec;

  const ruleRef = (code: string, at: [number, number], prev: Nodes | undefined): void => {
    if (!RULE_CODE.test(code) || skipped(at)) return;
    const p = prev?.type === 'text' ? offsets(prev) : undefined;
    const q = p ? qualifier.exec(md.slice(p[0], p[1])) : null;
    if (p && q) {
      const name = q[1]!;
      const spec = ctx.index.specByRefName(name)!;
      const start = p[0] + q.index;
      const rule = ctx.index.ruleTarget(spec, code);
      const defined = rule ? undefined : ctx.index.codeTarget(spec, code);
      if (!rule && !defined) {
        ctx.d.warn({
          file: ctx.file,
          line: line(start),
          code,
          message: `unresolved rule reference ${name} \`${code}\`: spec ${spec} has no rule or code ${code}`,
        });
        return;
      }
      add(start, at[1], rule ? 'rule' : 'code', (rule ?? defined)!);
      return;
    }
    const rule = ctx.index.ruleTarget(ctx.spec, code);
    if (rule) return add(at[0], at[1], 'rule', rule);
    const defined = ctx.index.codeTarget(ctx.spec, code);
    if (defined) return add(at[0], at[1], 'code', defined);
    if (elsewhere(code, at, 'code', ctx.index.specsWithCode(code))) return;
    elsewhere(code, at, 'rule', ctx.index.specsWithRule(code));
  };

  const sectionRefs = (at: [number, number]): void => {
    const src = md.slice(at[0], at[1]);
    for (const m of src.matchAll(sectionRe)) {
      const name = m[1];
      if (!name && EXTERNAL_CITATION.test(src.slice(0, m.index))) continue;
      const spec = name ? ctx.index.specByRefName(name)! : ctx.spec;
      const number = m[2]!;
      const start = at[0] + m.index;
      const target = ctx.index.section(spec, number);
      if (!target) {
        ctx.d.warn({
          file: ctx.file,
          line: line(start),
          message: `unresolved section reference "${m[0]}": spec ${spec} has no section ${number}`,
        });
        continue;
      }
      add(start, start + m[0].length, 'section', target);
    }
  };

  const walk = (node: Nodes, scanText: boolean): void => {
    if (node.type === 'link') checkLink(node);
    if (!('children' in node)) return;
    const inner = scanText && !NO_TEXT_REFS.has(node.type);
    const children = node.children as Nodes[];
    children.forEach((child, i) => {
      if (inner && child.type === 'inlineCode') {
        const at = offsets(child);
        if (at) ruleRef(child.value, at, children[i - 1]);
      } else if (inner && child.type === 'text') {
        const at = offsets(child);
        if (at) sectionRefs(at);
      } else {
        walk(child, inner);
      }
    });
  };
  walk(tree, true);

  return found.sort((a, b) => a.start - b.start);
}

/** Applies non-overlapping edits (offsets into `md`) from the end; overlapping or out-of-range edits throw. */
export function applyEdits(md: string, edits: { start: number; end: number; replacement: string }[]): string {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i]!;
    if (e.start < 0 || e.end < e.start || e.end > md.length) {
      throw new Error(`applyEdits: invalid range ${e.start}..${e.end} (length ${md.length})`);
    }
    const prev = sorted[i - 1];
    if (prev && e.start < prev.end) {
      throw new Error(`applyEdits: overlapping edits ${prev.start}..${prev.end} and ${e.start}..${e.end}`);
    }
  }
  let out = md;
  for (let i = sorted.length - 1; i >= 0; i--) {
    const e = sorted[i]!;
    out = out.slice(0, e.start) + e.replacement + out.slice(e.end);
  }
  return out;
}
