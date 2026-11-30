import { Diagnostics } from './diagnostics.ts';
import { parseMarkdown } from './markdown.ts';
import { FRONTMATTER, ruleSince } from './parse.ts';
import { applyEdits, findReferences, type Found } from './references.ts';
import { movedSpecs, prefixedGroups, relativeHref, sitePageUrl, specUrlPath } from './hrefs.ts';
import type { GeneratedFile, Model, NavGroup, ParsedSpec, ReferenceRow, Rule, RuleRef, Section, Target } from './types.ts';

export interface Edit {
  start: number;
  end: number;
  replacement: string;
}

/** Starlight sidebar entries, the `items` of a sidebar topic. */
export type SidebarItem = { label: string; link: string } | { label: string; items: SidebarItem[]; collapsed?: boolean };

/** A `starlight-sidebar-topics` topic: its own sidebar, entered through `link` (the topic's first page). */
export interface SidebarTopic {
  label: string;
  link: string;
  items: SidebarItem[];
}

/** Settings read by `astro.config.mjs`, written to `src/generated/astro.json`. */
export interface AstroSettings {
  title: string;
  /** Resolved site URL (`--site-url`, `LINGODATA_SITE_URL` or `site.url`); empty when there is none. */
  site: string;
  topics: SidebarTopic[];
  /** Astro `redirects`: each spec root (`/ecson`, `/crud/base`) and `urlPrefix` group (`/crud`) to its first page. */
  redirects: Record<string, string>;
  /**
   * Old URLs of the specs moved by a `urlPrefix` (`/base`, `/base/overview/`) to their new URLs. Not passed to
   * Astro: the generator writes them as static pages in `public/` that keep the `#hash` (see redirectPage).
   */
  movedRedirects: Record<string, string>;
}

export const ASTRO_SETTINGS = 'src/generated/astro.json';
/** Hand-written home page (MDX). When present, it becomes the home page instead of the generated tables. */
export const HOME_TEMPLATE = 'src/home/index.mdx';
/** Spec data (version, status, first page) read by the home page components. */
export const SPECS_JSON = 'src/generated/specs.json';
/** Marker in the home template replaced by the tables of all specs, grouped like the topics. */
export const HOME_SPECS_MARKER = '{/* lingodata:specs */}';

/** The home template as read from disk: path relative to the site root (for diagnostics) and content. */
export interface HomeTemplate {
  file: string;
  content: string;
}

/** One entry of `src/generated/specs.json`. */
export interface SpecSummary {
  name: string;
  refName: string;
  title: string;
  version: string;
  status: string;
  mcp?: string;
  /** Root-relative URL of the spec's first page (its introduction). */
  link: string;
  /** Root-relative URL of the spec as one Markdown file. */
  markdown: string;
}

const DOCS = 'src/content/docs';

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** YAML-safe scalar: a JSON string is a valid double-quoted YAML string. */
function yamlString(s: string): string {
  return JSON.stringify(s);
}

export function sha7(sha: string): string {
  return sha.slice(0, 7);
}

function pageUrl(model: Model, section: Section): string {
  return sitePageUrl(model.config, { spec: section.spec, page: section.slug });
}

function requirementClass(requirement: string): string {
  return `ld-req-${requirement.toLowerCase().replace(/\s+/g, '-')}`;
}

function badge(requirement: string): string {
  const r = String(requirement ?? '');
  return `<span class="ld-badge ${escapeHtml(requirementClass(r))}">${escapeHtml(r)}</span>`;
}

export function extraValue(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(extraValue).join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Markdown link for a `rule`/`section` reference, or the new URL for a `link` reference. */
function foundReplacement(f: Found, hrefOf: (t: Target) => string): string {
  const href = hrefOf(f.target);
  return f.kind === 'link' ? href : `[${f.text}](${href})`;
}

/** Code definitions of a section, as ranges findReferences must leave alone (a definition is not a reference). */
export function codeSkip(section: Section): [number, number][] {
  return section.codes.map((c) => [c.startOffset, c.endOffset]);
}

/** An anchor right before each code definition (`<a id="CODE"></a>`), the target of every link to the code. */
export function codeAnchorEdits(section: Section): Edit[] {
  return section.codes.map((c) => ({
    start: c.startOffset,
    end: c.endOffset,
    replacement: `<a id="${escapeHtml(c.code)}"></a>${section.body.slice(c.startOffset, c.endOffset)}`,
  }));
}

export function foundEdits(found: Found[], hrefOf: (t: Target) => string, shift = 0): Edit[] {
  return found.map((f) => ({ start: f.start + shift, end: f.end + shift, replacement: foundReplacement(f, hrefOf) }));
}

/**
 * File line of the first line of a rule's `text` value minus one (the `lineOffset` of findReferences): the line
 * after `text: >` / `text: |`, or the `text:` line itself for an inline scalar. Folded scalars join source lines, so a
 * reference on a later source line of a folded text is reported on the first text line (precision about ±1 line).
 */
function ruleTextLineOffset(section: Section, rule: Rule): number {
  const fence = section.body.slice(rule.startOffset, rule.endOffset).split('\n');
  const i = fence.findIndex((l) => /^text\s*:/.test(l));
  if (i === -1) return rule.line + 2;
  const rest = fence[i]!.replace(/^text\s*:\s*/, '');
  const block = /^[>|]/.test(rest) || rest === '';
  return rule.line + i + (block ? 1 : 0) - 1;
}

/** Nearest numbered section of a target: the anchored heading's number, else the page's section number. */
function targetSection(model: Model, t: Target): string | undefined {
  const section = model.specs.find((s) => s.name === t.spec)?.sections.find((s) => s.slug === t.page);
  if (!section) return undefined;
  if (t.anchor !== undefined) {
    const rule = model.index.rule(t.spec, t.anchor);
    if (rule && rule.file === section.file) return rule.heading ?? rule.section;
    const h = section.headings.find((x) => x.slug === t.anchor);
    if (h?.number) return h.number;
  }
  return section.number;
}

function referenceRow(model: Model, section: Section, f: Found, fromRule?: string): ReferenceRow {
  const row: ReferenceRow = {
    fromSpec: section.spec,
    fromSection: section.number,
    kind: f.kind,
    raw: f.raw,
    toSpec: f.target.spec,
    toUrl: sitePageUrl(model.config, f.target),
  };
  if (fromRule !== undefined) row.fromRule = fromRule;
  if (f.kind === 'rule') {
    row.toCode = f.target.anchor!;
    const rule = model.index.rule(f.target.spec, row.toCode);
    const n = rule ? (rule.heading ?? rule.section) : undefined;
    if (n) row.toSection = n;
  } else if (f.kind === 'code') {
    row.toCode = f.target.anchor!;
    const def = model.specs.find((s) => s.name === f.target.spec)?.sections.flatMap((s) => s.codes).find((c) => c.code === row.toCode);
    const n = def ? (def.heading ?? def.section) : undefined;
    if (n) row.toSection = n;
  } else if (f.kind === 'section') {
    const n = /(\d+(?:\.\d+)*)$/.exec(f.raw)?.[1];
    if (n) row.toSection = n;
  } else {
    const n = targetSection(model, f.target);
    if (n) row.toSection = n;
  }
  return row;
}

/** Rule text with its references turned into links; `hrefOf` maps a reference target to the link destination. */
export function ruleText(
  model: Model,
  rule: Rule,
  ruleSection: Section,
  hrefOf: (t: Target) => string,
  d: Diagnostics,
): { md: string; found: Found[] } {
  const text = typeof rule.text === 'string' ? rule.text : '';
  const found = findReferences(text, {
    spec: ruleSection.spec,
    page: ruleSection.slug,
    file: rule.file,
    lineOffset: ruleTextLineOffset(ruleSection, rule),
    index: model.index,
    config: model.config,
    d,
  });
  return { md: applyEdits(text, foundEdits(found, hrefOf)), found };
}

function ruleHtml(rule: Rule, text: string): string {
  const code = escapeHtml(String(rule.code));
  const head = [
    `<a class="ld-rule-code" href="#${code}"><code>${code}</code></a>`,
    badge(rule.requirement),
    ...(ruleSince(rule) !== undefined ? [`<span class="ld-since">since ${escapeHtml(ruleSince(rule)!)}</span>`] : []),
    ...Object.entries(rule.extra).map(([k, v]) => `<span class="ld-extra">${escapeHtml(k)}: ${escapeHtml(extraValue(v))}</span>`),
  ].join(' ');
  return (
    `<div class="ld-rule" id="${code}" data-requirement="${escapeHtml(String(rule.requirement ?? ''))}">\n` +
    `<p class="ld-rule-head">${head}</p>\n\n${text}\n\n</div>`
  );
}

function ruleRefHtml(model: Model, section: Section, ref: RuleRef): { html: string; rule: Rule; target: Target } | undefined {
  const spec = typeof ref.spec === 'string' ? ref.spec : section.spec;
  const rule = model.index.rule(spec, ref.code);
  const target = model.index.ruleTarget(spec, ref.code);
  const ruleSection = model.specs.find((s) => s.name === spec)?.sections.find((s) => s.file === rule?.file);
  if (!rule || !target || !ruleSection) return undefined;
  // The embedded text belongs to the referenced rule: its diagnostics are reported where the rule is defined.
  const { md } = ruleText(model, rule, ruleSection, (t) => relativeHref(pageUrl(model, section), sitePageUrl(model.config, t)), new Diagnostics());
  const code = escapeHtml(rule.code);
  const href = escapeHtml(relativeHref(pageUrl(model, section), sitePageUrl(model.config, target)));
  let where = `defined in section ${escapeHtml(rule.heading ?? rule.section)}`;
  if (spec !== section.spec) {
    const refName = model.config.specs.find((s) => s.name === spec)?.refName ?? spec;
    where += ` of ${escapeHtml(refName)}`;
  }
  const html =
    `<div class="ld-rule-ref">\n` +
    `<p class="ld-rule-head">Rule <a href="${href}"><code>${code}</code></a> ${badge(rule.requirement)} ${where}</p>\n\n` +
    `${md}\n\n</div>`;
  return { html, rule, target };
}

/** Source range of the first H1 (ATX or setext) after the frontmatter, with its line break. */
function firstH1(section: Section): [number, number] | undefined {
  const tree = parseMarkdown(section.body.slice(section.frontmatterEnd));
  const h = tree.children.find((n) => n.type === 'heading' && n.depth === 1);
  const s = h?.position?.start.offset;
  const e = h?.position?.end.offset;
  if (s === undefined || e === undefined) return undefined;
  let end = e + section.frontmatterEnd;
  if (section.body[end] === '\r') end++;
  if (section.body[end] === '\n') end++;
  return [s + section.frontmatterEnd, end];
}

function sourceFooter(spec: ParsedSpec, section: Section): string {
  const src = spec.source;
  const path = [src.path.replace(/\/+$/, ''), 'sections', section.fileName].filter((p) => p !== '').join('/');
  const mcp = spec.meta.mcp !== undefined ? ` · MCP revision ${spec.meta.mcp}` : '';
  const text = `Source: ${src.repo}@${sha7(src.sha)} · ${path} · ${spec.name} ${spec.meta.version} (${spec.meta.status})${mcp}`;
  return `<p class="ld-source">${escapeHtml(text)}</p>`;
}

function renderSection(model: Model, spec: ParsedSpec, section: Section, rows: ReferenceRow[]): GeneratedFile {
  const url = pageUrl(model, section);
  const hrefOf = (t: Target): string => relativeHref(url, sitePageUrl(model.config, t));
  const edits: Edit[] = [];
  const located: { at: number; rows: ReferenceRow[] }[] = [];

  for (const rule of section.rules) {
    const { md, found } = ruleText(model, rule, section, hrefOf, model.d);
    edits.push({ start: rule.startOffset, end: rule.endOffset, replacement: ruleHtml(rule, md) });
    located.push({ at: rule.startOffset, rows: found.map((f) => referenceRow(model, section, f, rule.code)) });
  }

  for (const ref of section.ruleRefs) {
    // An unresolvable rule-ref is reported by validate.ts; the fence is left as is.
    const r = ruleRefHtml(model, section, ref);
    if (!r) continue;
    edits.push({ start: ref.startOffset, end: ref.endOffset, replacement: r.html });
    const row: ReferenceRow = {
      fromSpec: section.spec,
      fromSection: section.number,
      kind: 'rule-ref',
      raw: section.body.slice(ref.startOffset, ref.endOffset),
      toSpec: r.target.spec,
      toCode: r.rule.code,
      toUrl: sitePageUrl(model.config, r.target),
    };
    const n = r.rule.heading ?? r.rule.section;
    if (n) row.toSection = n;
    located.push({ at: ref.startOffset, rows: [row] });
  }

  const h1 = firstH1(section);
  const prose = findReferences(section.body, {
    spec: section.spec,
    page: section.slug,
    file: section.file,
    lineOffset: 0,
    index: model.index,
    config: model.config,
    d: model.d,
    skip: codeSkip(section),
  }).filter((f) => !h1 || f.end <= h1[0] || f.start >= h1[1]);
  edits.push(...foundEdits(prose, hrefOf), ...codeAnchorEdits(section));
  for (const f of prose) located.push({ at: f.start, rows: [referenceRow(model, section, f)] });
  if (h1) edits.push({ start: h1[0], end: h1[1], replacement: '' });

  located.sort((a, b) => a.at - b.at);
  for (const l of located) rows.push(...l.rows);

  const out = applyEdits(section.body, edits);
  const fm = FRONTMATTER.exec(out);
  let body = (fm ? out.slice(fm[0].length) : out).trim();
  // The H1 is dropped (Starlight renders the title), but its slug is a valid page anchor in the index: keep it.
  const h1Line = h1 ? section.body.slice(0, h1[0]).split('\n').length : undefined;
  const h1Slug = section.headings.find((h) => h.depth === 1 && h.line === h1Line)?.slug;
  if (h1Slug !== undefined) body = `<a id="${escapeHtml(h1Slug)}"></a>\n\n${body}`;
  const title = `${section.number}. ${section.title}`;
  // Section titles repeat across specs ("1. Overview"): the browser title and the search result title name the spec,
  // while the page title (the H1) stays as in the source. ` | ` is Starlight's default title delimiter.
  const specTitle = `${refNameOf(model, spec.name)} · ${title}`;
  const front = [
    '---',
    `title: ${yamlString(title)}`,
    'head:',
    '  - tag: title',
    `    content: ${yamlString(`${specTitle} | ${model.config.site.title}`)}`,
    '  - tag: meta',
    '    attrs:',
    '      property: og:title',
    `      content: ${yamlString(specTitle)}`,
    'sidebar:',
    `  order: ${section.position + 1}`,
    '---',
    '',
  ].join('\n');
  // Pagefind metadata kept out of the indexed text (`data-pagefind-ignore` still captures metadata).
  const searchTitle = `<div hidden data-pagefind-ignore data-pagefind-meta="title">${escapeHtml(specTitle)}</div>`;
  return {
    path: `${DOCS}${specUrlPath(model.config, section.spec)}/${section.slug}.md`,
    content: `${front}\n${searchTitle}\n\n${body}\n\n${sourceFooter(spec, section)}\n`,
  };
}

function refNameOf(model: Model, name: string): string {
  return model.config.specs.find((s) => s.name === name)?.refName ?? name;
}

function sectionItems(model: Model, spec: ParsedSpec): SidebarItem[] {
  return spec.sections.map((s) => ({ label: `${s.number}. ${s.title}`, link: pageUrl(model, s) }));
}

/** Sidebar items mirroring a nav group: a group with one spec and no subgroups lists its sections directly. */
function navItems(model: Model, g: NavGroup): SidebarItem[] {
  const specs = new Map(model.specs.map((s) => [s.name, s]));
  const names = (g.specs ?? []).filter((n) => specs.has(n));
  if (names.length === 1 && !g.groups?.length) return sectionItems(model, specs.get(names[0]!)!);
  return [
    ...names.map((n) => ({ label: refNameOf(model, n), items: sectionItems(model, specs.get(n)!) })),
    ...(g.groups ?? []).map((sub): SidebarItem => {
      const out: SidebarItem = { label: sub.label, items: navItems(model, sub) };
      if (sub.collapsed !== undefined) out.collapsed = sub.collapsed;
      return out;
    }),
  ];
}

function firstLink(items: SidebarItem[]): string | undefined {
  for (const item of items) {
    const link = 'link' in item ? item.link : firstLink(item.items);
    if (link !== undefined) return link;
  }
  return undefined;
}

/**
 * Astro redirects: each spec root (`/ecson`, `/crud/base`) to the spec's first page (`/ecson/introduction/`), in
 * config order, then each nav group with a `urlPrefix` (`/crud`) to the group's first page. Specs and groups
 * without sections are left out.
 */
export function renderRedirects(model: Model): Record<string, string> {
  const redirects: Record<string, string> = {};
  for (const c of model.config.specs) {
    const first = model.specs.find((s) => s.name === c.name)?.sections[0];
    if (first) redirects[specUrlPath(model.config, c.name)] = pageUrl(model, first);
  }
  for (const { path, group } of prefixedGroups(model.config.nav)) {
    const link = firstLink(navItems(model, group));
    if (link !== undefined) redirects[path] = link;
  }
  return redirects;
}

/**
 * Old URLs of the specs moved by a `urlPrefix`, to their new URLs: the old root (`/base`) to the first page and
 * every old page (`/base/overview/`) to the same page under the new root (`/crud/base/overview/`).
 */
export function renderMovedRedirects(model: Model): Record<string, string> {
  const redirects: Record<string, string> = {};
  for (const m of movedSpecs(model.config)) {
    const spec = model.specs.find((s) => s.name === m.spec);
    const first = spec?.sections[0];
    if (!spec || !first) continue;
    redirects[m.from.slice(0, -1)] = pageUrl(model, first);
    for (const section of spec.sections) redirects[`${m.from}${section.slug}/`] = pageUrl(model, section);
  }
  return redirects;
}

/**
 * Static redirect page, like the ones Astro writes for `redirects` (meta refresh, `noindex`, canonical link on the
 * site URL, a link to the destination), plus a script that keeps the `#hash`, which a meta refresh drops: old links
 * to a rule or heading still land on it.
 */
export function redirectPage(from: string, to: string, site: string): string {
  const href = escapeHtml(to);
  const canonical = escapeHtml(site ? `${site.replace(/\/+$/, '')}${to}` : to);
  return [
    '<!doctype html>',
    `<title>Redirecting to: ${href}</title>`,
    `<script>location.replace(${JSON.stringify(to).replace(/</g, '\\u003c')} + location.hash)</script>`,
    `<meta http-equiv="refresh" content="0;url=${href}">`,
    '<meta name="robots" content="noindex">',
    `<link rel="canonical" href="${canonical}">`,
    '<body>',
    `\t<a href="${href}">Redirecting from <code>${escapeHtml(from)}</code> to <code>${href}</code></a>`,
    '</body>',
    '',
  ].join('\n');
}

/** One sidebar topic per top-level nav item, each with its own sidebar and a link to its first page. */
export function renderTopics(model: Model): SidebarTopic[] {
  return model.config.nav.flatMap((g) => {
    const items = navItems(model, g);
    const link = firstLink(items);
    return link === undefined ? [] : [{ label: g.label, link, items }];
  });
}

function tableCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function specRow(model: Model, name: string): string | undefined {
  const spec = model.specs.find((s) => s.name === name);
  if (!spec) return undefined;
  const first = spec.sections[0];
  const title = tableCell(spec.meta.title ?? spec.name);
  const titleCell = first ? `[${title}](${relativeHref('/', sitePageUrl(model.config, { spec: spec.name, page: first.slug }))})` : title;
  const source = `${tableCell(spec.source.repo)}@${sha7(spec.source.sha)} · [Markdown](${specUrlPath(model.config, spec.name).slice(1)}.md)`;
  const version = `${spec.meta.version ?? ''}${spec.meta.mcp !== undefined ? ` (MCP revision ${spec.meta.mcp})` : ''}`;
  return `| ${titleCell} | ${tableCell(version)} | ${tableCell(spec.meta.status ?? '')} | ${source} |`;
}

/** A nav group on the home page: a heading, a table of its own specs, then its subgroups one level deeper (up to h6). */
function homeGroup(model: Model, g: NavGroup, depth: number): string[] {
  const rows = (g.specs ?? []).map((n) => specRow(model, n)).filter((r): r is string => r !== undefined);
  const out = [`${'#'.repeat(Math.min(depth, 6))} ${g.label}`, ''];
  if (rows.length > 0) out.push('| Spec | Version | Status | Source |', '| --- | --- | --- | --- |', ...rows, '');
  for (const sub of g.groups ?? []) out.push(...homeGroup(model, sub, depth + 1));
  return out;
}

/** Whitespace runs collapsed, so an example matches its spec source however it is wrapped or indented. */
function squash(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/**
 * Home template with the specs marker replaced by the spec tables (one heading level below the template's `##`).
 * Every fenced code block of the template is an example taken from a spec: one that no spec section contains any
 * more (whitespace aside) is reported as a warning, so the home follows the specs.
 */
export function renderHomeFromTemplate(model: Model, home: HomeTemplate): string {
  const sources = model.specs.flatMap((s) => s.sections.map((sec) => squash(sec.body)));
  // Fences may be indented (inside <TabItem>, for example): MDX has no indented code blocks.
  const fence = /^[ \t]*```[^\n]*\n([\s\S]*?)^[ \t]*```/gm;
  for (const m of home.content.matchAll(fence)) {
    const code = squash(m[1]!);
    if (code === '' || sources.some((src) => src.includes(code))) continue;
    const line = home.content.slice(0, m.index).split('\n').length;
    model.d.warn({ file: home.file, line, message: `home example not found in any spec: "${code.slice(0, 60)}"` });
  }
  const tables = model.config.nav.flatMap((g) => homeGroup(model, g, 3)).join('\n').trimEnd();
  // MDX reads `{` and `<` in text as expressions and tags.
  const mdx = tables.replace(/[{}<]/g, (c) => `&#${c.charCodeAt(0)};`);
  return home.content.split(HOME_SPECS_MARKER).join(mdx);
}

/** Version, status and links of every spec, in config order, for the home page components. */
export function renderSpecSummaries(model: Model): SpecSummary[] {
  return model.config.specs.flatMap((c) => {
    const spec = model.specs.find((s) => s.name === c.name);
    const first = spec?.sections[0];
    if (!spec || !first) return [];
    const summary: SpecSummary = {
      name: spec.name,
      refName: c.refName,
      title: spec.meta.title ?? spec.name,
      version: spec.meta.version ?? '',
      status: spec.meta.status ?? '',
      link: pageUrl(model, first),
      markdown: `${specUrlPath(model.config, spec.name)}.md`,
    };
    if (spec.meta.mcp !== undefined) summary.mcp = spec.meta.mcp;
    return [summary];
  });
}

/** Splash home page: the site description, then the specs grouped like the sidebar topics (`nav`). */
export function renderHome(model: Model): string {
  const { site } = model.config;
  const lines = ['---', `title: ${yamlString(site.title)}`, `description: ${yamlString(site.description)}`, 'template: splash', '---', '', site.description, ''];
  for (const topic of model.config.nav) lines.push(...homeGroup(model, topic, 2));
  return `${lines.join('\n').trimEnd()}\n`;
}

/**
 * Renders the Starlight content: one page per section (`src/content/docs/<spec URL path>/<slug>.md`), the home page,
 * the Astro settings (title, site URL, sidebar topics and redirects) and the redirect pages of moved specs. Reference diagnostics go to `model.d`; every resolved reference and rule-ref becomes a ReferenceRow.
 */
export function renderSitePages(model: Model, home?: HomeTemplate): { files: GeneratedFile[]; references: ReferenceRow[] } {
  const files: GeneratedFile[] = [];
  const references: ReferenceRow[] = [];
  for (const spec of model.specs) for (const section of spec.sections) files.push(renderSection(model, spec, section, references));
  files.push(
    home ? { path: `${DOCS}/index.mdx`, content: renderHomeFromTemplate(model, home) } : { path: `${DOCS}/index.md`, content: renderHome(model) },
  );
  files.push({ path: SPECS_JSON, content: `${JSON.stringify(renderSpecSummaries(model), null, 2)}\n` });
  const settings: AstroSettings = {
    title: model.config.site.title,
    site: model.config.site.url,
    topics: renderTopics(model),
    redirects: renderRedirects(model),
    movedRedirects: renderMovedRedirects(model),
  };
  files.push({ path: ASTRO_SETTINGS, content: `${JSON.stringify(settings, null, 2)}\n` });
  for (const [from, to] of Object.entries(settings.movedRedirects)) {
    files.push({ path: `public${from.replace(/\/$/, '')}/index.html`, content: redirectPage(from, to, model.config.site.url) });
  }
  return { files, references };
}
