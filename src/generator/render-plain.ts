import { visit } from 'unist-util-visit';
import type { ContainerDirective } from 'mdast-util-directive';
import type { Heading as MdHeading } from 'mdast';
import { Diagnostics } from './diagnostics.ts';
import { parseMarkdown, toPlainText } from './markdown.ts';
import { ruleSince } from './parse.ts';
import { applyEdits, findReferences } from './references.ts';
import { relativeFileHref, specUrlPath } from './hrefs.ts';
import { createSlugger } from './slug.ts';
import { codeAnchorEdits, codeSkip, extraValue, foundEdits, ruleText, sha7, type Edit } from './render-site.ts';
import { renderLlmsFull, renderLlmsTxt } from './render-llms.ts';
import type { GeneratedFile, Model, ParsedSpec, Section, Target } from './types.ts';

const ASIDE_TITLES: Record<string, string> = { note: 'Note', tip: 'Tip', caution: 'Caution', danger: 'Danger' };

interface Aside {
  start: number;
  end: number;
  title: string;
  label?: [number, number];
  inner?: [number, number];
}

interface HeadingInfo {
  node: MdHeading;
  /** Offsets in the full section file. */
  start: number;
  end: number;
  text: string;
}

interface SectionPlan {
  headings: HeadingInfo[];
  asides: Aside[];
}

/** Slugs of the combined file of a spec: one slugger over the whole output, in output order. */
interface SpecPlan {
  sections: Map<Section, SectionPlan>;
  /** `<page>\0<per-page heading slug>` -> slug in the combined file. */
  anchors: Map<string, string>;
  /** Section page -> combined slug of the section's first H1 (else its first heading). */
  firstHeading: Map<string, string>;
}

const plans = new WeakMap<ParsedSpec, SpecPlan>();

function offsetsOf(
  node: { position?: { start: { offset?: number }; end: { offset?: number } } },
  base: number,
): [number, number] | undefined {
  const s = node.position?.start.offset;
  const e = node.position?.end.offset;
  return s === undefined || e === undefined ? undefined : [s + base, e + base];
}

function isLabel(c: { data?: unknown }): boolean {
  return Boolean((c.data as { directiveLabel?: boolean } | undefined)?.directiveLabel);
}

function planSection(section: Section): SectionPlan {
  const base = section.frontmatterEnd;
  const tree = parseMarkdown(section.body.slice(base));
  const headings: HeadingInfo[] = [];
  const asides: Aside[] = [];
  visit(tree, (node) => {
    if (node.type === 'heading') {
      const at = offsetsOf(node, base);
      if (at) headings.push({ node, start: at[0], end: at[1], text: toPlainText(node).trim() });
    } else if (node.type === 'containerDirective') {
      const d = node as ContainerDirective;
      const title = ASIDE_TITLES[d.name];
      const at = offsetsOf(d, base);
      if (!title || !at) return;
      const aside: Aside = { start: at[0], end: at[1], title };
      const label = d.children.find(isLabel);
      const content = d.children.filter((c) => !isLabel(c));
      const l = label ? offsetsOf(label, base) : undefined;
      // The label paragraph's range includes the brackets: `[Rationale]`.
      if (l) aside.label = section.body[l[0]] === '[' && section.body[l[1] - 1] === ']' ? [l[0] + 1, l[1] - 1] : l;
      const first = content.length ? offsetsOf(content[0]!, base) : undefined;
      const last = content.length ? offsetsOf(content[content.length - 1]!, base) : undefined;
      if (first && last) aside.inner = [first[0], last[1]];
      asides.push(aside);
    }
  });
  return { headings, asides };
}

function specPlan(spec: ParsedSpec): SpecPlan {
  const cached = plans.get(spec);
  if (cached) return cached;
  const combined = createSlugger();
  combined(spec.meta.title ?? spec.name); // the `# <title>` heading comes first in the output
  const plan: SpecPlan = { sections: new Map(), anchors: new Map(), firstHeading: new Map() };
  for (const section of spec.sections) {
    const sp = planSection(section);
    plan.sections.set(section, sp);
    const perPage = createSlugger();
    let h1: string | undefined;
    let first: string | undefined;
    for (const h of sp.headings) {
      const orig = perPage(h.text);
      const slug = combined(h.text);
      plan.anchors.set(`${section.slug}\0${orig}`, slug);
      first ??= slug;
      if (h.node.depth === 1) h1 ??= slug;
    }
    const pick = h1 ?? first;
    if (pick !== undefined) plan.firstHeading.set(section.slug, pick);
  }
  plans.set(spec, plan);
  return plan;
}

/** Root-relative URL of a spec as one Markdown file: `/ecson.md`, `/crud/base.md`. */
export function plainSpecUrl(model: Model, spec: string): string {
  return `${specUrlPath(model.config, spec)}.md`;
}

/**
 * Link destination in the plain Markdown of `fromSpec` written to `fromFile` (a root-relative URL): `#anchor`, or
 * the other spec's Markdown file relative to `fromFile` (`./base.md#anchor`, `../ecson.md#anchor`).
 */
function plainHref(model: Model, fromSpec: string, fromFile: string, t: Target): string {
  const spec = model.specs.find((s) => s.name === t.spec);
  const plan = spec ? specPlan(spec) : undefined;
  const anchor = t.anchor !== undefined ? (plan?.anchors.get(`${t.page}\0${t.anchor}`) ?? t.anchor) : plan?.firstHeading.get(t.page);
  const file = t.spec === fromSpec ? '' : relativeFileHref(fromFile, plainSpecUrl(model, t.spec));
  return anchor ? `${file}#${anchor}` : file || '#';
}

/** Demotes a heading by one level: a `#` is inserted, or a setext heading is rewritten as ATX. Offsets are file offsets. */
function headingEdits(body: string, h: HeadingInfo): Edit[] {
  if (h.node.depth >= 6) return [];
  const src = body.slice(h.start, h.end);
  const atx = /^[ \t]*#/.exec(src);
  if (atx) {
    const at = h.start + atx[0].length - 1;
    return [{ start: at, end: at, replacement: '#' }];
  }
  const last = h.node.children[h.node.children.length - 1];
  const lastEnd = last?.position?.end.offset;
  const shift = h.start - (h.node.position?.start.offset ?? 0);
  if (lastEnd === undefined) return [];
  return [
    { start: h.start, end: h.start, replacement: `${'#'.repeat(h.node.depth + 1)} ` },
    { start: lastEnd + shift, end: h.end, replacement: '' },
  ];
}

function inside(e: Edit, a: { start: number; end: number }): boolean {
  return e.start >= a.start && e.end <= a.end;
}

/** Text of `body[start, end)` with edits applied; asides inside become blockquotes (recursively). */
function renderRange(body: string, start: number, end: number, edits: Edit[], asides: Aside[]): string {
  const top: Aside[] = [];
  let lastEnd = start;
  for (const a of [...asides].sort((x, y) => x.start - y.start)) {
    if (a.start < lastEnd || a.end > end) continue;
    top.push(a);
    lastEnd = a.end;
  }
  const own: Edit[] = edits.filter((e) => e.start >= start && e.end <= end && !top.some((a) => inside(e, a)));
  for (const a of top) own.push({ start: a.start, end: a.end, replacement: asideText(body, a, edits, asides) });
  return applyEdits(
    body.slice(start, end),
    own.map((e) => ({ start: e.start - start, end: e.end - start, replacement: e.replacement })),
  );
}

function asideText(body: string, a: Aside, edits: Edit[], asides: Aside[]): string {
  const label = a.label ? renderRange(body, a.label[0], a.label[1], edits, asides).trim() : '';
  const head = `> **${a.title} (non-normative)${label ? `: ${label}` : ''}**`;
  if (!a.inner) return head;
  const inner = renderRange(body, a.inner[0], a.inner[1], edits, asides).trim();
  const lines = inner.split('\n').map((l) => (l.trim() === '' ? '>' : `> ${l}`));
  return [head, '>', ...lines].join('\n');
}

function renderSection(model: Model, spec: ParsedSpec, section: Section, file: string): string {
  const hrefOf = (t: Target): string => plainHref(model, spec.name, file, t);
  const sp = specPlan(spec).sections.get(section)!;
  const body = section.body;
  const edits: Edit[] = [];
  // References were already reported while rendering the site pages.
  const scratch = new Diagnostics();

  for (const rule of section.rules) {
    const { md } = ruleText(model, rule, section, hrefOf, scratch);
    const since = ruleSince(rule);
    const head = [`<a id="${rule.code}"></a>**Rule \`${rule.code}\`**: ${rule.requirement}${since !== undefined ? ` · since ${since}` : ''}`];
    for (const [k, v] of Object.entries(rule.extra)) head.push(`${k}: ${extraValue(v)}`);
    edits.push({ start: rule.startOffset, end: rule.endOffset, replacement: `${head.join(' · ')}\n\n${md}` });
  }

  for (const ref of section.ruleRefs) {
    const refSpec = typeof ref.spec === 'string' ? ref.spec : section.spec;
    const rule = model.index.rule(refSpec, ref.code);
    const target = model.index.ruleTarget(refSpec, ref.code);
    if (!rule || !target) continue; // reported by validate.ts; the fence is left as is
    let where = `section ${rule.heading ?? rule.section}`;
    if (refSpec !== section.spec) where += ` of ${model.config.specs.find((s) => s.name === refSpec)?.refName ?? refSpec}`;
    edits.push({
      start: ref.startOffset,
      end: ref.endOffset,
      replacement: `**See rule [\`${rule.code}\`](${hrefOf(target)})** (${rule.requirement}, ${where})`,
    });
  }

  const prose = findReferences(body, {
    spec: section.spec,
    page: section.slug,
    file: section.file,
    lineOffset: 0,
    index: model.index,
    config: model.config,
    d: scratch,
    skip: codeSkip(section),
  });
  edits.push(...foundEdits(prose, hrefOf), ...codeAnchorEdits(section));
  for (const h of sp.headings) edits.push(...headingEdits(body, h));

  return renderRange(body, section.frontmatterEnd, body.length, edits, sp.asides).trim();
}

/**
 * The whole spec as one Markdown file: header, then every section with headings demoted by one level. `file` is
 * the root-relative URL the text is written to (the spec's own file, or `/llms-full.txt`), for links to other specs.
 */
export function renderPlainSpec(spec: ParsedSpec, model: Model, file = plainSpecUrl(model, spec.name)): string {
  const m = spec.meta;
  const header = [
    `# ${m.title ?? spec.name}`,
    `Version: ${m.version} · Status: ${m.status} · License: ${m.license}${m.mcp !== undefined ? ` · MCP revision: ${m.mcp}` : ''}`,
    `Source: ${spec.source.repo}@${sha7(spec.source.sha)}`,
  ];
  const sections = spec.sections.map((s) => renderSection(model, spec, s, file)).filter((s) => s !== '');
  return `${[...header, ...sections].join('\n\n')}\n`;
}

/** `public/<spec URL path>.md` for every spec (`public/crud/base.md`), then `public/llms.txt` and `public/llms-full.txt`. */
export function renderPlainOutputs(model: Model): GeneratedFile[] {
  return [
    ...model.specs.map((spec) => ({ path: `public${plainSpecUrl(model, spec.name)}`, content: renderPlainSpec(spec, model) })),
    { path: 'public/llms.txt', content: renderLlmsTxt(model) },
    { path: 'public/llms-full.txt', content: renderLlmsFull(model) },
  ];
}
