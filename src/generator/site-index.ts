import type { Config, ParsedSpec, Rule, Target } from './types.ts';

/** Lookup tables over all parsed specs: pages, anchors, rules and section numbers. */
export interface SiteIndex {
  /** Rule `code` of `spec`; the first definition wins when a code is duplicated (validate.ts reports it). */
  rule(spec: string, code: string): Rule | undefined;
  /** Target of an error or Warning code defined in `spec`: its section page, anchored at the code. */
  codeTarget(spec: string, code: string): Target | undefined;
  /** Specs that define the error or Warning code `code`, in config order. */
  specsWithCode(code: string): string[];
  /** Specs that have a rule `code`, in config order. */
  specsWithRule(code: string): string[];
  /** Target of a rule: its section page, anchored at the rule code. */
  ruleTarget(spec: string, code: string): Target | undefined;
  /**
   * Section number of `spec`: a section frontmatter number gives `{spec, page}`; otherwise the first heading
   * whose number matches gives `{spec, page, anchor: heading slug}`.
   */
  section(spec: string, number: string): Target | undefined;
  page(spec: string, slug: string): boolean;
  /** Section slug of the section file `fileName` (e.g. `02-rules.md`) of `spec`. */
  pageOfFile(spec: string, fileName: string): string | undefined;
  /** Heading slugs (including the H1), rule codes and error/Warning codes defined in the page. */
  anchor(spec: string, slug: string, anchor: string): boolean;
  /** Spec name of a config `refName` (case sensitive). */
  specByRefName(name: string): string | undefined;
  /** Config `refName`s, longest first. */
  refNames(): string[];
}

interface SpecEntry {
  pages: Map<string, Set<string>>;
  files: Map<string, string>;
  rules: Map<string, { rule: Rule; target: Target }>;
  codes: Map<string, Target>;
  sections: Map<string, Target>;
}

export function buildIndex(specs: ParsedSpec[], config: Config): SiteIndex {
  const bySpec = new Map<string, SpecEntry>();
  for (const spec of specs) {
    const e: SpecEntry = { pages: new Map(), files: new Map(), rules: new Map(), codes: new Map(), sections: new Map() };
    bySpec.set(spec.name, e);
    for (const s of spec.sections) {
      const anchors = e.pages.get(s.slug) ?? new Set<string>();
      e.pages.set(s.slug, anchors);
      e.files.set(s.fileName, s.slug);
      for (const h of s.headings) anchors.add(h.slug);
      for (const r of s.rules) {
        if (typeof r.code !== 'string') continue;
        anchors.add(r.code);
        if (!e.rules.has(r.code)) e.rules.set(r.code, { rule: r, target: { spec: spec.name, page: s.slug, anchor: r.code } });
      }
      for (const c of s.codes) {
        anchors.add(c.code);
        if (!e.codes.has(c.code)) e.codes.set(c.code, { spec: spec.name, page: s.slug, anchor: c.code });
      }
      if (!e.sections.has(s.number)) e.sections.set(s.number, { spec: spec.name, page: s.slug });
    }
    // Headings second, so a top-level number always resolves to the page itself.
    for (const s of spec.sections) {
      for (const h of s.headings) {
        if (h.number && !e.sections.has(h.number)) e.sections.set(h.number, { spec: spec.name, page: s.slug, anchor: h.slug });
      }
    }
  }

  const refs = new Map<string, string>();
  for (const s of config.specs) if (s.refName && !refs.has(s.refName)) refs.set(s.refName, s.name);
  const refNames = [...refs.keys()].sort((a, b) => b.length - a.length || a.localeCompare(b));

  const copy = (t: Target | undefined): Target | undefined => (t ? { ...t } : undefined);
  const order = specs.map((s) => s.name);
  const specsWith = (has: (e: SpecEntry) => boolean): string[] => order.filter((n) => has(bySpec.get(n)!));
  return {
    rule: (spec, code) => bySpec.get(spec)?.rules.get(code)?.rule,
    codeTarget: (spec, code) => copy(bySpec.get(spec)?.codes.get(code)),
    specsWithCode: (code) => specsWith((e) => e.codes.has(code)),
    specsWithRule: (code) => specsWith((e) => e.rules.has(code)),
    ruleTarget: (spec, code) => copy(bySpec.get(spec)?.rules.get(code)?.target),
    section: (spec, number) => copy(bySpec.get(spec)?.sections.get(number)),
    page: (spec, slug) => bySpec.get(spec)?.pages.has(slug) ?? false,
    pageOfFile: (spec, fileName) => bySpec.get(spec)?.files.get(fileName),
    anchor: (spec, slug, anchor) => bySpec.get(spec)?.pages.get(slug)?.has(anchor) ?? false,
    specByRefName: (name) => refs.get(name),
    refNames: () => [...refNames],
  };
}
