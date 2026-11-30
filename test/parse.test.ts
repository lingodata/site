import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseSpec } from '../src/generator/parse.ts';
import { parseMarkdown } from '../src/generator/markdown.ts';
import { createSlugger, sectionSlug } from '../src/generator/slug.ts';
import { Diagnostics } from '../src/generator/diagnostics.ts';
import type { SpecSource } from '../src/generator/types.ts';

function source(name: string, dir: string): SpecSource {
  return { name, repo: 'fixtures/specs', path: name, ref: 'main', dir, sha: 'abc', mode: 'local', dirty: false };
}

const ALPHA = resolve('test/fixtures/specs/alpha');
const BETA = resolve('test/fixtures/specs/beta');

function tempAlpha(): string {
  const dir = mkdtempSync(join(tmpdir(), 'lingodata-parse-'));
  cpSync(ALPHA, dir, { recursive: true });
  return dir;
}

test('sectionSlug strips the number prefix and extension', () => {
  assert.equal(sectionSlug('03-general-rules.md'), 'general-rules');
  assert.equal(sectionSlug('01-overview.md'), 'overview');
});

test('slugger matches Starlight anchors and dedupes', () => {
  const slug = createSlugger();
  assert.equal(slug('3.1.3 Resource IDs'), '313-resource-ids');
  assert.equal(slug('2. Rules'), '2-rules');
  assert.equal(slug('2. Rules'), '2-rules-1');
  assert.equal(createSlugger()('2. Rules'), '2-rules');
});

test('parseMarkdown understands directives, gfm and fences', () => {
  const tree = parseMarkdown(':::note[Label]\nbody\n:::\n\n| a |\n| - |\n| b |\n\n```yaml rule\ncode: X\n```\n');
  const types = tree.children.map((n) => n.type);
  assert.deepEqual(types, ['containerDirective', 'table', 'code']);
});

test('parse alpha: sections, headings, rules, refs', () => {
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', ALPHA), d);
  assert.ok(spec);
  assert.deepEqual(d.list(), []);
  assert.equal(spec.name, 'alpha');
  assert.equal(spec.meta.version, '0.2.0');
  assert.equal(spec.meta.license, 'Apache-2.0');
  assert.equal(spec.sections.length, 2);
  assert.deepEqual(spec.sections.map((s) => s.number), ['1', '2']);
  assert.deepEqual(spec.sections.map((s) => s.position), [0, 1]);

  const s2 = spec.sections[1]!;
  assert.equal(s2.number, '2');
  assert.equal(s2.title, 'Rules');
  assert.equal(s2.slug, 'rules');
  assert.equal(s2.fileName, '02-rules.md');
  assert.equal(s2.spec, 'alpha');
  assert.equal(s2.body, readFileSync(join(ALPHA, 'sections/02-rules.md'), 'utf8'));
  assert.ok(s2.frontmatterEnd > 0 && s2.body.slice(0, s2.frontmatterEnd).trimEnd().endsWith('---'));

  const h = s2.headings.find((x) => x.number === '2.1');
  assert.ok(h);
  assert.equal(h.slug, '21-ids');
  assert.equal(h.text, '2.1 IDs');
  assert.equal(h.depth, 2);
  assert.equal(s2.headings[0]?.slug, '2-rules');
  assert.equal(h.line, s2.body.split('\n').findIndex((l) => l === '## 2.1 IDs') + 1);

  assert.equal(s2.rules.length, 2);
  const two = s2.rules[0]!;
  const three = s2.rules[1]!;
  assert.equal(two.code, 'ALPHA_TWO');
  assert.equal(two.requirement, 'SHOULD');
  assert.equal(two.since, '0.1.0');
  assert.equal(three.requirement, 'MAY');
  assert.equal(three.since, '0.2.0');
  assert.deepEqual(three.extra, { implements: 'x' });
  assert.deepEqual(two.extra, {});
  assert.equal(two.heading, '2.1');
  assert.equal(two.section, '2');
  assert.equal(two.file, join(ALPHA, 'sections/02-rules.md'));
  const lines = s2.body.split('\n');
  assert.equal(two.line, lines.indexOf('```yaml rule') + 1);
  assert.equal(s2.body.slice(two.startOffset, two.endOffset).startsWith('```yaml rule\ncode: ALPHA_TWO'), true);
  assert.equal(s2.body.slice(two.startOffset, two.endOffset).endsWith('```'), true);

  assert.equal(s2.ruleRefs.length, 1);
  assert.equal(s2.ruleRefs[0]!.code, 'ALPHA_ONE');
  assert.equal(s2.ruleRefs[0]!.spec, undefined);
  assert.equal(s2.body.slice(s2.ruleRefs[0]!.startOffset, s2.ruleRefs[0]!.endOffset), '```yaml rule-ref\ncode: ALPHA_ONE\n```');

  const s1 = spec.sections[0]!;
  assert.equal(s1.rules.length, 1);
  assert.equal(s1.rules[0]!.code, 'ALPHA_ONE');
  assert.equal(s1.rules[0]!.requirement, 'MUST');
  assert.equal(s1.rules[0]!.heading, '1.1');
  assert.match(s1.rules[0]!.text, /\[IDs\]\(\/alpha\/general\/#21-ids\)/);
  assert.match(s1.rules[0]!.text, /`ALPHA_TWO`/);
  assert.equal(s1.reviewed !== undefined, true);
  assert.equal(s1.rules[0]!.line, s1.body.split('\n').indexOf('```yaml rule') + 1);

  const total = spec.sections.reduce((n, s) => n + s.rules.length, 0);
  assert.equal(total, 3);
});

test('parse beta: meta with base and extensions', () => {
  const d = new Diagnostics();
  const spec = parseSpec(source('beta', BETA), d);
  assert.ok(spec);
  assert.deepEqual(d.list(), []);
  assert.equal(spec.meta.base, '^0.2.0');
  assert.deepEqual(spec.meta.extensions, { gamma: '^0.1.0' });
  assert.equal(spec.sections[0]!.rules[0]!.code, 'BETA_ONE');
});

test('invalid rule YAML reports the absolute line and keeps other sections', () => {
  const dir = tempAlpha();
  const file = join(dir, 'sections/02-rules.md');
  const text = readFileSync(file, 'utf8').replace('code: ALPHA_TWO', 'code: [');
  writeFileSync(file, text);
  const expectedLine = text.split('\n').indexOf('code: [') + 1;
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', dir), d);
  assert.ok(spec);
  const errors = d.list().filter((x) => x.level === 'error');
  assert.ok(errors.length >= 1);
  assert.equal(errors[0]!.file, file);
  assert.ok(errors.some((e) => e.line === expectedLine), JSON.stringify(errors));
  assert.equal(spec.sections.length, 2);
  assert.equal(spec.sections[0]!.rules.length, 1);
  assert.deepEqual(spec.sections[1]!.rules.map((r) => r.code), ['ALPHA_THREE']);
});

test('invalid rule-ref YAML is reported and skipped', () => {
  const dir = tempAlpha();
  const file = join(dir, 'sections/02-rules.md');
  const text = readFileSync(file, 'utf8').replace('code: ALPHA_ONE', 'code: [');
  writeFileSync(file, text);
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', dir), d);
  assert.ok(spec);
  assert.ok(d.list().some((x) => x.level === 'error' && x.line === text.split('\n').indexOf('code: [') + 1));
  assert.equal(spec.sections[1]!.ruleRefs.length, 0);
});

test('section without frontmatter title reports an error naming the file', () => {
  const dir = tempAlpha();
  const file = join(dir, 'sections/02-rules.md');
  writeFileSync(file, readFileSync(file, 'utf8').replace('title: Rules\n', ''));
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', dir), d);
  assert.ok(spec);
  const err = d.list().find((x) => x.level === 'error' && /title/.test(x.message));
  assert.ok(err);
  assert.equal(err.file, file);
});

test('section without frontmatter reports an error', () => {
  const dir = tempAlpha();
  const file = join(dir, 'sections/02-rules.md');
  writeFileSync(file, '# 2. Rules\n');
  const d = new Diagnostics();
  parseSpec(source('alpha', dir), d);
  assert.ok(d.list().some((x) => x.level === 'error' && x.file === file && /frontmatter/i.test(x.message)));
});

test('unreadable spec.yaml returns undefined with an error', () => {
  const d = new Diagnostics();
  const spec = parseSpec(source('nope', join(tmpdir(), 'lingodata-does-not-exist')), d);
  assert.equal(spec, undefined);
  assert.ok(d.hasErrors());
});

test('sections are ordered by numeric file prefix', () => {
  const dir = tempAlpha();
  const sections = join(dir, 'sections');
  const src = readFileSync(join(sections, '01-overview.md'), 'utf8');
  writeFileSync(join(sections, '10-late.md'), src.replace('section: "1"', 'section: "10"').replace('title: Overview', 'title: Late'));
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', dir), d);
  assert.ok(spec);
  assert.deepEqual(spec.sections.map((s) => s.fileName), ['01-overview.md', '02-rules.md', '10-late.md']);
  assert.deepEqual(spec.sections.map((s) => s.position), [0, 1, 2]);
});

test('duplicate key in a rule block keeps the yaml-reported line', () => {
  const dir = tempAlpha();
  const file = join(dir, 'sections/02-rules.md');
  const text = readFileSync(file, 'utf8').replace('requirement: SHOULD\n', 'requirement: SHOULD\nrequirement: MUST\n');
  writeFileSync(file, text);
  const dup = text.split('\n').indexOf('requirement: MUST') + 1;
  const d = new Diagnostics();
  parseSpec(source('alpha', dir), d);
  const errors = d.list().filter((x) => x.level === 'error');
  assert.equal(errors.length, 1);
  assert.equal(errors[0]!.line, dup);
});

test('spec.yaml fields keep raw values: missing is undefined, wrong type is not coerced', () => {
  const dir = tempAlpha();
  writeFileSync(join(dir, 'spec.yaml'), 'name: alpha\ntitle: T\nversion: 1.5\nlicense: MIT\nfamily: lingodata\n');
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', dir), d);
  assert.ok(spec);
  assert.equal(spec.meta.version, undefined);
  assert.equal(spec.meta.status, undefined);
  assert.equal(spec.meta.raw.version, 1.5);
  assert.equal('status' in spec.meta.raw, false);
  assert.equal(spec.meta.title, 'T');
  assert.deepEqual(d.list(), []);
});

test('markdown files not named NN-slug.md produce a warning', () => {
  const dir = tempAlpha();
  writeFileSync(join(dir, 'sections/notes.md'), '# notes\n');
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', dir), d);
  assert.ok(spec);
  assert.equal(spec.sections.length, 2);
  const w = d.list().filter((x) => x.level === 'warning');
  assert.equal(w.length, 1);
  assert.equal(w[0]!.file, join(dir, 'sections/notes.md'));
});

test('malformed rule fence info strings are errors with file and line, valid ones still parse', () => {
  const dir = tempAlpha();
  const file = join(dir, 'sections/02-rules.md');
  const bad = [
    '```yml rule',
    '```yaml rule title="x"',
    '```yml rule-ref',
    '```yaml rule-ref extra',
    '```yaml rules',
    '```yaml rule:x',
  ];
  const extra = bad.map((info, i) => `${info}\ncode: BAD_${i}\nrequirement: MUST\ntext: t\nsince: 0.1.0\n\`\`\`\n`).join('\n');
  const text = `${readFileSync(file, 'utf8')}\n${extra}\n\`\`\`yaml\nplain: yaml\n\`\`\`\n\n\`\`\`yaml  rule \ncode: SPACED\nrequirement: MAY\ntext: t\nsince: 0.1.0\n\`\`\`\n`;
  writeFileSync(file, text);
  const lines = text.split('\n');
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', dir), d);
  assert.ok(spec);
  const errors = d.list().filter((x) => x.level === 'error');
  assert.equal(errors.length, bad.length, JSON.stringify(errors));
  for (const [i, info] of bad.entries()) {
    const e = errors[i]!;
    assert.equal(e.file, file);
    assert.equal(e.line, lines.indexOf(info) + 1);
    assert.ok(e.message.includes(info.slice(3)), e.message);
  }
  assert.deepEqual(spec.sections[1]!.rules.map((r) => r.code), ['ALPHA_TWO', 'ALPHA_THREE', 'SPACED']);
});

test('code definitions: first cells of tables headed "Code", and "`X` is a ... code of this specification" paragraphs', () => {
  const d = new Diagnostics();
  const alpha = parseSpec(source('alpha', ALPHA), d)!;
  const beta = parseSpec(source('beta', BETA), d)!;
  assert.deepEqual(d.list(), []);
  const rules = alpha.sections[1]!;
  assert.deepEqual(
    rules.codes.map((c) => `${c.code} ${c.section} ${c.heading} ${c.line} ${rules.body.slice(c.startOffset, c.endOffset)}`),
    ['NOT_FOUND 2 2.2 50 `NOT_FOUND`', 'ALPHA_IGNORED 2 2.2 51 `ALPHA_IGNORED`'],
  );
  assert.deepEqual(alpha.sections[0]!.codes, []);
  const intro = beta.sections[0]!;
  assert.deepEqual(intro.codes.map((c) => `${c.code} ${c.heading} ${intro.body.slice(c.startOffset, c.endOffset)}`), ['BETA_SKIPPED 1.2 `BETA_SKIPPED`']);
});

test('not code definitions: other table headers, cells that are not a lone code, fenced tables, other prose', () => {
  const dir = tempAlpha();
  const file = join(dir, 'sections/02-rules.md');
  writeFileSync(
    file,
    `${readFileSync(file, 'utf8')}\n| Code | Note |\n|---|---|\n| \`A\` and \`B\` | two codes |\n| plain | text |\n| \`lower_case\` | no |\n\n` +
      '```md\n| Code | X |\n|---|---|\n| `FENCED` | x |\n```\n\n`PROSE_CODE` is mentioned here. See `OTHER` is a Warning code of this specification.\n',
  );
  const d = new Diagnostics();
  const spec = parseSpec(source('alpha', dir), d)!;
  assert.deepEqual(d.list(), []);
  assert.deepEqual(spec.sections[1]!.codes.map((c) => c.code), ['NOT_FOUND', 'ALPHA_IGNORED']);
});
