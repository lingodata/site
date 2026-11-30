// Shared types of the generator. Types only: no runtime code in this file.
// Later tasks extend these shapes by adding fields, never by changing existing ones.

import type { Diagnostics } from './diagnostics.ts';
import type { SiteIndex } from './site-index.ts';

export interface NavGroup {
  label: string;
  specs?: string[];
  groups?: NavGroup[];
  collapsed?: boolean;
  /**
   * URL path segments (`crud`) put before the URLs of every spec under this group, after the prefixes of its
   * parent groups: `/crud/base/overview/` instead of `/base/overview/`. `/crud` redirects to the group's first page.
   */
  urlPrefix?: string;
}

export interface SpecConfig {
  name: string;
  refName: string;
  repo: string;
  path: string;
  ref: string;
}

export interface Config {
  site: { title: string; description: string; url: string };
  nav: NavGroup[];
  specs: SpecConfig[];
  legacyLinks: { from: string; to: string }[];
  gitBase: string;
  baseSpec: string;
}

export interface Diagnostic {
  level: 'error' | 'warning';
  file: string;
  line?: number;
  code?: string;
  message: string;
}

export interface SpecSource {
  name: string;
  repo: string;
  path: string;
  ref: string;
  dir: string;
  sha: string;
  mode: 'local' | 'remote';
  dirty: boolean;
}

export interface SpecMeta {
  name: string;
  title: string;
  version: string;
  status: string;
  license: string;
  family: string;
  base?: string;
  extensions?: Record<string, string>;
  mcp?: string;
  /** Original spec.yaml mapping. Typed fields above are undefined when missing or not of the expected type. */
  raw: Record<string, unknown>;
}

export interface Heading {
  depth: number;
  text: string;
  number: string;
  slug: string;
  line: number;
}

export interface Rule {
  code: string;
  /** One of MUST, MUST NOT, SHOULD, SHOULD NOT, MAY. */
  requirement: string;
  text: string;
  /** Optional SemVer version; absent (or blank) means no version is shown. */
  since?: string;
  extra: Record<string, unknown>;
  /** Section file number. */
  section: string;
  /** Nearest numbered heading. */
  heading?: string;
  file: string;
  line: number;
  startOffset: number;
  endOffset: number;
}

export interface RuleRef {
  code: string;
  spec?: string;
  file: string;
  line: number;
  startOffset: number;
  endOffset: number;
}

/**
 * An error or Warning code defined by a spec: the first cell of a table headed `Code`, or the code opening a
 * "`X` is a Warning code of this specification" paragraph. Its anchor on the section page is the code itself.
 */
export interface CodeDef {
  code: string;
  /** Section file number. */
  section: string;
  /** Nearest numbered heading. */
  heading?: string;
  file: string;
  line: number;
  /** Offsets of the inline code (backticks included) in the full file text. */
  startOffset: number;
  endOffset: number;
}

export interface Section {
  spec: string;
  number: string;
  title: string;
  slug: string;
  fileName: string;
  file: string;
  reviewed?: boolean | string;
  frontmatterEnd: number;
  /** Full file text. */
  body: string;
  headings: Heading[];
  rules: Rule[];
  ruleRefs: RuleRef[];
  /** Error and Warning codes defined in this section. */
  codes: CodeDef[];
  position: number;
}

export interface ParsedSpec {
  name: string;
  meta: SpecMeta;
  dir: string;
  sections: Section[];
  source: SpecSource;
}

export interface Target {
  spec: string;
  /** Section slug. */
  page: string;
  anchor?: string;
}

/**
 * One resolved reference of the site, collected by renderSitePages (Task 7 stores them in SQLite):
 * one row per prose or rule-text reference (`rule`, `section`, `link`) and per `yaml rule-ref` block.
 */
export interface ReferenceRow {
  fromSpec: string;
  /** Section number of the page holding the reference. */
  fromSection: string;
  /** Code of the rule whose `text` holds the reference; absent for prose and rule-ref blocks. */
  fromRule?: string;
  kind: 'rule-ref' | 'rule' | 'code' | 'section' | 'link';
  /** Source text as written: the code or phrase, the link URL, or the whole rule-ref fence. */
  raw: string;
  toSpec: string;
  /** Target rule code (`rule`, `rule-ref`) or error/Warning code (`code`). */
  toCode?: string;
  /**
   * Most specific numbered section of the target: the cited number (`section`), the rule's nearest numbered heading
   * (`rule`, `rule-ref`), the anchored heading's number or else the page's section number (`link`).
   */
  toSection?: string;
  /** Root-relative site URL of the target (`<spec URL path>/<page>/#anchor`). */
  toUrl: string;
}

/** A file produced by the generator; `path` is relative to the site repo root. */
export interface GeneratedFile {
  path: string;
  content: string | Uint8Array;
}

/** Everything the renderers need. */
export interface Model {
  config: Config;
  specs: ParsedSpec[];
  index: SiteIndex;
  d: Diagnostics;
}
