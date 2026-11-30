import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseDocument } from 'yaml';
import { visit } from 'unist-util-visit';
import type { Code, Heading as MdHeading, InlineCode, Paragraph, Table, Text } from 'mdast';
import type { Diagnostics } from './diagnostics.ts';
import type { CodeDef, Heading, ParsedSpec, Rule, RuleRef, Section, SpecMeta, SpecSource } from './types.ts';
import { parseMarkdown, toPlainText } from './markdown.ts';
import { createSlugger, sectionSlug } from './slug.ts';

type Obj = Record<string, unknown>;

/** Leading YAML frontmatter block (`---` ... `---`), only at offset 0. */
export const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
const SECTION_FILE = /^(\d+)-.+\.md$/;
const HEADING_NUMBER = /^(\d+(?:\.\d+)*)\.?\s/;
/** The rule's `since`, or undefined when absent or blank (validated as SemVer when present). */
export function ruleSince(rule: Rule): string | undefined {
  return typeof rule.since === 'string' && rule.since.trim() !== '' ? rule.since : undefined;
}

/** An error or Warning code as written in a definition: uppercase identifier, like rule codes. */
const DEFINED_CODE = /^[A-Z][A-Z0-9_]+$/;
/** Text after the inline code of a prose definition: "`X` is a Warning code of this specification". */
const PROSE_DEFINITION = /^\s+is an? (?:error|warning) code of this specification\b/i;

/** The inline code that is the whole content of a table cell or paragraph start, if it is an uppercase code. */
function definedCode(node: unknown): InlineCode | undefined {
  const n = node as InlineCode | undefined;
  return n?.type === 'inlineCode' && DEFINED_CODE.test(n.value) ? n : undefined;
}

const RULE_KNOWN_KEYS = new Set(['code', 'requirement', 'text', 'since']);

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Parses YAML text. On a syntax error reports it at `firstLine + (yaml line - 1)` and returns undefined.
 * `firstLine` is the absolute file line of the first line of `text`.
 */
function parseYaml(text: string, file: string, firstLine: number, what: string, d: Diagnostics): unknown | undefined {
  const doc = parseDocument(text);
  const err = doc.errors[0];
  if (err) {
    // The yaml library reports an unterminated flow collection (`code: [`) where the next line starts,
    // so blame the previous line for that case only. Every other error keeps its reported position.
    const at = err.linePos?.[0];
    const unterminatedFlow = /^Flow (sequence|map)\b.*\bend with/.test(err.message);
    const yamlLine = at ? (unterminatedFlow && at.col === 1 && at.line > 1 ? at.line - 1 : at.line) : 1;
    const line = firstLine + yamlLine - 1;
    d.error({ file, line, message: `invalid YAML in ${what}: ${err.message.split('\n')[0]}` });
    return undefined;
  }
  return doc.toJS();
}

function readMeta(source: SpecSource, d: Diagnostics): SpecMeta | undefined {
  const file = join(source.dir, 'spec.yaml');
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    d.error({ file, message: `cannot read spec.yaml: ${(e as Error).message}` });
    return undefined;
  }
  const raw = parseYaml(text, file, 1, 'spec.yaml', d);
  if (raw === undefined) return undefined;
  if (!isObj(raw)) {
    d.error({ file, message: 'spec.yaml must be a mapping' });
    return undefined;
  }
  // Fields keep their raw values: missing or non-string values are left undefined (typed as string, like Rule
  // fields) and the original YAML is kept in `raw`, so validate.ts can tell missing from invalid.
  const s = (k: string): string => (typeof raw[k] === 'string' ? (raw[k] as string) : (undefined as unknown as string));
  const meta: SpecMeta = {
    name: s('name'),
    title: s('title'),
    version: s('version'),
    status: s('status'),
    license: s('license'),
    family: s('family'),
    raw,
  };
  if (typeof raw.base === 'string') meta.base = raw.base;
  const ext = raw.extensions;
  if (isObj(ext) && Object.values(ext).every((v) => typeof v === 'string')) meta.extensions = ext as Record<string, string>;
  if (typeof raw.mcp === 'string') meta.mcp = raw.mcp;
  return meta;
}

function countLines(text: string): number {
  let n = 0;
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) n++;
  return n;
}

function parseSection(source: SpecSource, fileName: string, position: number, d: Diagnostics): Section {
  const file = join(source.dir, 'sections', fileName);
  const body = readFileSync(file, 'utf8');
  const prefix = (SECTION_FILE.exec(fileName)?.[1] ?? '').replace(/^0+(?=\d)/, '');

  // Frontmatter.
  let fm: Obj = {};
  let frontmatterEnd = 0;
  const m = FRONTMATTER.exec(body);
  if (!m) {
    d.error({ file, line: 1, message: 'missing YAML frontmatter (spec, section, title)' });
  } else {
    frontmatterEnd = m[0].length;
    const raw = parseYaml(m[1] ?? '', file, 2, 'frontmatter', d);
    if (isObj(raw)) fm = raw;
    else if (raw !== undefined) d.error({ file, line: 1, message: 'frontmatter must be a mapping' });
  }
  const number = fm.section === undefined || fm.section === null ? undefined : String(fm.section);
  if (m && number === undefined) d.error({ file, line: 1, message: 'frontmatter is missing "section"' });
  const title = typeof fm.title === 'string' && fm.title.trim() !== '' ? fm.title : undefined;
  if (m && title === undefined) d.error({ file, line: 1, message: 'frontmatter is missing "title"' });
  const sectionNumber = number ?? prefix;
  const slug = sectionSlug(fileName);
  const reviewed = typeof fm.reviewed === 'string' || typeof fm.reviewed === 'boolean' ? fm.reviewed : undefined;

  // Body (after the frontmatter): offsets and lines are shifted back to the full file.
  const lineDelta = countLines(body.slice(0, frontmatterEnd));
  const tree = parseMarkdown(body.slice(frontmatterEnd));
  const slugify = createSlugger();
  const headings: Heading[] = [];
  const rules: Rule[] = [];
  const ruleRefs: RuleRef[] = [];
  const codes: CodeDef[] = [];
  let currentNumber = sectionNumber;
  const defineCode = (c: InlineCode): void => {
    const p = c.position!;
    codes.push({
      code: c.value,
      section: sectionNumber,
      heading: currentNumber,
      file,
      line: p.start.line + lineDelta,
      startOffset: (p.start.offset ?? 0) + frontmatterEnd,
      endOffset: (p.end.offset ?? 0) + frontmatterEnd,
    });
  };

  visit(tree, (node) => {
    const pos = node.position;
    if (!pos) return;
    if (node.type === 'heading') {
      const h = node as MdHeading;
      const text = toPlainText(h).trim();
      const number = HEADING_NUMBER.exec(`${text} `)?.[1] ?? '';
      headings.push({ depth: h.depth, text, number, slug: slugify(text), line: pos.start.line + lineDelta });
      if (number) currentNumber = number;
      return;
    }
    if (node.type === 'table') {
      // A table headed `Code` defines one code per row: the first cell, when it is a lone inline code.
      const [head, ...rows] = (node as Table).children;
      if (head && toPlainText(head.children[0]!).trim() === 'Code') {
        for (const row of rows) {
          const cell = row.children[0];
          const c = cell?.children.length === 1 ? definedCode(cell.children[0]) : undefined;
          if (c) defineCode(c);
        }
      }
      return;
    }
    if (node.type === 'paragraph') {
      const [first, second] = (node as Paragraph).children;
      const c = definedCode(first);
      if (c && second?.type === 'text' && PROSE_DEFINITION.test((second as Text).value)) defineCode(c);
      return;
    }
    if (node.type !== 'code') return;
    const code = node as Code;
    const kind = (code.meta ?? '').trim();
    const line = pos.start.line + lineDelta;
    if (code.lang !== 'yaml' || (kind !== 'rule' && kind !== 'rule-ref')) {
      // A near miss (`yml rule`, `yaml rule title="x"`, `yaml rules`) would silently drop a rule from the rule set.
      if (/^ya?ml$/i.test(code.lang ?? '') && kind.startsWith('rule')) {
        const info = `${code.lang} ${kind}`;
        d.error({ file, line, message: `malformed rule fence "${info}": the info string must be exactly "yaml rule" or "yaml rule-ref"` });
      }
      return;
    }
    const raw = parseYaml(code.value, file, line + 1, `${kind} block`, d);
    if (raw === undefined) return;
    if (!isObj(raw)) {
      d.error({ file, line, message: `${kind} block must be a YAML mapping` });
      return;
    }
    const startOffset = (pos.start.offset ?? 0) + frontmatterEnd;
    const endOffset = (pos.end.offset ?? 0) + frontmatterEnd;
    if (kind === 'rule-ref') {
      const ref: RuleRef = { code: raw.code as string, file, line, startOffset, endOffset };
      if (raw.spec !== undefined) ref.spec = raw.spec as string;
      ruleRefs.push(ref);
      return;
    }
    const extra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) if (!RULE_KNOWN_KEYS.has(k)) extra[k] = v;
    // Required fields are stored as written (possibly undefined or not a string): validate.ts checks them.
    rules.push({
      code: raw.code as string,
      requirement: raw.requirement as string,
      text: (typeof raw.text === 'string' ? raw.text.trimEnd() : raw.text) as string,
      since: raw.since as string | undefined,
      extra,
      section: sectionNumber,
      heading: currentNumber,
      file,
      line,
      startOffset,
      endOffset,
    });
  });

  const section: Section = {
    spec: source.name,
    number: sectionNumber,
    title: title ?? slug,
    slug,
    fileName,
    file,
    frontmatterEnd,
    body,
    headings,
    rules,
    ruleRefs,
    codes,
    position,
  };
  if (reviewed !== undefined) section.reviewed = reviewed;
  return section;
}

/** Parses `spec.yaml` and `sections/*.md` of a spec folder. Returns undefined only when spec.yaml is unreadable. */
export function parseSpec(source: SpecSource, d: Diagnostics): ParsedSpec | undefined {
  const meta = readMeta(source, d);
  if (!meta) return undefined;

  const dir = join(source.dir, 'sections');
  let names: string[] = [];
  try {
    const all = readdirSync(dir).filter((f) => f.endsWith('.md'));
    names = all.filter((f) => SECTION_FILE.test(f));
    for (const f of all.filter((f) => !SECTION_FILE.test(f)).sort()) {
      d.warn({ file: join(dir, f), message: 'ignored: section files must be named NN-slug.md' });
    }
  } catch {
    d.error({ file: dir, message: 'cannot read sections directory' });
  }
  const prefixOf = (f: string): number => Number(SECTION_FILE.exec(f)?.[1]);
  names.sort((a, b) => prefixOf(a) - prefixOf(b) || a.localeCompare(b));

  const sections = names.map((fileName, i) => parseSection(source, fileName, i, d));
  return { name: source.name, meta, dir: source.dir, sections, source };
}
