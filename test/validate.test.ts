import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { loadConfig } from '../src/generator/config.ts';
import { parseSpec } from '../src/generator/parse.ts';
import { validateSpecs } from '../src/generator/validate.ts';
import { Diagnostics } from '../src/generator/diagnostics.ts';
import type { Diagnostic, ParsedSpec, Rule } from '../src/generator/types.ts';

const config = loadConfig(resolve('test/fixtures/specs.config.yaml'));

function load(): ParsedSpec[] {
  const d = new Diagnostics();
  const specs = config.specs.map((s) => {
    const dir = resolve('test/fixtures/specs', s.path);
    return parseSpec(
      { name: s.name, repo: s.repo, path: s.path, ref: s.ref, dir, sha: 'abc', mode: 'local', dirty: false },
      d,
    );
  });
  assert.deepEqual(d.list(), []);
  return specs as ParsedSpec[];
}

function run(specs: ParsedSpec[]): Diagnostic[] {
  const d = new Diagnostics();
  validateSpecs(specs, config, d);
  return d.list();
}

const errors = (l: Diagnostic[]): Diagnostic[] => l.filter((x) => x.level === 'error');
const warnings = (l: Diagnostic[]): Diagnostic[] => l.filter((x) => x.level === 'warning');

function alphaRules(specs: ParsedSpec[]): Rule[] {
  return specs[0]!.sections.flatMap((s) => s.rules);
}

test('fixtures as-is: no errors, only the gamma extension warning', () => {
  const l = run(load());
  assert.deepEqual(errors(l), []);
  const w = warnings(l);
  assert.equal(w.length, 1);
  assert.match(w[0]!.message, /gamma/);
  assert.match(w[0]!.file, /beta[\\/]spec\.yaml$/);
});

for (const field of ['code', 'requirement', 'text'] as const) {
  test(`rule missing ${field} -> error with file, line and code`, () => {
    const specs = load();
    const rule = alphaRules(specs).find((r) => r.code === 'ALPHA_TWO')!;
    (rule as unknown as Record<string, unknown>)[field] = undefined;
    const e = errors(run(specs));
    assert.equal(e.length, 1, JSON.stringify(e));
    assert.match(e[0]!.message, new RegExp(`"${field}"`));
    assert.equal(e[0]!.file, rule.file);
    assert.equal(e[0]!.line, rule.line);
    if (field === 'code') assert.equal(e[0]!.code, undefined);
    else assert.equal(e[0]!.code, 'ALPHA_TWO');
  });
}

test('invalid requirement -> error', () => {
  const specs = load();
  alphaRules(specs)[0]!.requirement = 'MUSTNT';
  const e = errors(run(specs));
  assert.equal(e.length, 1);
  assert.equal(e[0]!.code, 'ALPHA_ONE');
  assert.match(e[0]!.message, /MUSTNT/);
});

test('all five requirement values are accepted', () => {
  const specs = load();
  const rules = alphaRules(specs);
  ['MUST', 'MUST NOT', 'SHOULD', 'SHOULD NOT', 'MAY'].forEach((r, i) => {
    rules[i % rules.length]!.requirement = r;
    assert.deepEqual(errors(run(specs)), []);
  });
});

test('since is optional: absent, null or blank is accepted', () => {
  const specs = load();
  const rule = alphaRules(specs).find((r) => r.code === 'ALPHA_TWO')!;
  for (const v of [undefined, null, '', '  ']) {
    (rule as unknown as Record<string, unknown>).since = v;
    assert.deepEqual(errors(run(specs)), [], JSON.stringify(v));
  }
});

test('since that is not SemVer -> error', () => {
  const specs = load();
  const rule = alphaRules(specs)[0]!;
  (rule as unknown as Record<string, unknown>).since = 1; // YAML `since: 1.0` parses as number
  const e = errors(run(specs));
  assert.equal(e.length, 1);
  assert.equal(e[0]!.code, 'ALPHA_ONE');
  assert.match(e[0]!.message, /since/);
  rule.since = '1.0';
  assert.equal(errors(run(specs)).length, 1);
});

test('code that is not an uppercase identifier -> error', () => {
  const specs = load();
  alphaRules(specs)[0]!.code = 'alpha-one';
  const e = errors(run(specs));
  assert.ok(e.some((x) => /uppercase/.test(x.message) && x.code === 'alpha-one'));
});

test('duplicate code in one spec -> error citing both lines', () => {
  const specs = load();
  const rules = alphaRules(specs);
  rules[1]!.code = rules[0]!.code; // ALPHA_ONE twice (sections 1 and 2)
  const e = errors(run(specs)).filter((x) => /duplicate/i.test(x.message));
  assert.equal(e.length, 1);
  assert.equal(e[0]!.line, rules[1]!.line);
  assert.equal(e[0]!.file, rules[1]!.file);
  assert.equal(e[0]!.code, 'ALPHA_ONE');
  assert.ok(e[0]!.message.includes(`${rules[0]!.file}:${rules[0]!.line}`));
});

test('same code in different specs is fine', () => {
  const specs = load();
  specs[1]!.sections[0]!.rules[0]!.code = 'ALPHA_ONE';
  assert.deepEqual(errors(run(specs)), []);
});

test('rule-ref: unknown code in current spec -> error', () => {
  const specs = load();
  const ref = specs[0]!.sections[1]!.ruleRefs[0]!;
  ref.code = 'NOPE';
  const e = errors(run(specs));
  assert.equal(e.length, 1);
  assert.equal(e[0]!.code, 'NOPE');
  assert.equal(e[0]!.line, ref.line);
  assert.equal(e[0]!.file, ref.file);
});

test('rule-ref: missing code -> error', () => {
  const specs = load();
  const ref = specs[0]!.sections[1]!.ruleRefs[0]!;
  (ref as unknown as Record<string, unknown>).code = undefined;
  const e = errors(run(specs));
  assert.equal(e.length, 1);
  assert.match(e[0]!.message, /"code"/);
});

test('rule-ref to another spec: valid and invalid', () => {
  const specs = load();
  const ref = specs[0]!.sections[1]!.ruleRefs[0]!;
  ref.spec = 'beta';
  ref.code = 'BETA_ONE';
  assert.deepEqual(errors(run(specs)), []);
  ref.spec = 'nope';
  const e = errors(run(specs));
  assert.equal(e.length, 1);
  assert.match(e[0]!.message, /nope/);
  ref.spec = 'beta';
  ref.code = 'ALPHA_ONE';
  assert.equal(errors(run(specs)).length, 1);
});

test('section frontmatter spec must equal the spec name', () => {
  const specs = load();
  const s = specs[0]!.sections[0]!;
  s.body = s.body.replace('spec: alpha', 'spec: other');
  const e = errors(run(specs));
  assert.equal(e.length, 1);
  assert.equal(e[0]!.file, s.file);
  assert.equal(e[0]!.line, 2);
  assert.match(e[0]!.message, /other/);
});

test('section frontmatter without spec -> error', () => {
  const specs = load();
  const s = specs[0]!.sections[0]!;
  s.body = s.body.replace('spec: alpha\n', '');
  assert.equal(errors(run(specs)).length, 1);
});

test('H1 number differing from frontmatter section -> warning', () => {
  const specs = load();
  const s = specs[0]!.sections[0]!;
  s.headings[0]!.number = '7';
  const l = run(specs);
  assert.deepEqual(errors(l), []);
  const w = warnings(l).filter((x) => x.file === s.file);
  assert.equal(w.length, 1);
  assert.equal(w[0]!.line, s.headings[0]!.line);
});

test('spec.yaml without version -> error; invalid version -> error', () => {
  const specs = load();
  const meta = specs[0]!.meta;
  meta.version = undefined as unknown as string;
  delete meta.raw.version;
  let e = errors(run(specs));
  assert.equal(e.length, 1);
  assert.match(e[0]!.message, /version.*missing|missing.*version/);
  assert.match(e[0]!.file, /alpha[\\/]spec\.yaml$/);

  meta.raw.version = 1;
  e = errors(run(specs));
  assert.ok(e.some((x) => /version.*string/.test(x.message)));

  meta.version = 'banana';
  meta.raw.version = 'banana';
  e = errors(run(specs));
  assert.ok(e.some((x) => /version/.test(x.message) && /SemVer/.test(x.message)));
});

for (const field of ['name', 'title', 'status', 'license', 'family'] as const) {
  test(`spec.yaml missing ${field} -> error`, () => {
    const specs = load();
    const meta = specs[1]!.meta;
    (meta as unknown as Record<string, unknown>)[field] = undefined;
    delete meta.raw[field];
    const e = errors(run(specs));
    assert.ok(e.some((x) => x.message.includes(`"${field}"`)), JSON.stringify(e));
  });
}

test('invalid base range -> error; unsatisfied base -> warning only', () => {
  const specs = load();
  const beta = specs[1]!.meta;
  beta.base = 'not a range';
  let l = run(specs);
  assert.equal(errors(l).length, 1);
  assert.match(errors(l)[0]!.message, /base/);

  beta.base = '^0.3.0';
  l = run(specs);
  assert.deepEqual(errors(l), []);
  assert.ok(warnings(l).some((x) => /base/.test(x.message) && /0\.2\.0/.test(x.message)));
});

test('invalid extension range -> error; unknown extension spec -> warning; satisfied extension -> silent', () => {
  const specs = load();
  const beta = specs[1]!.meta;
  beta.extensions = { gamma: 'nope!!', alpha: '^0.2.0' };
  let l = run(specs);
  assert.equal(errors(l).length, 1);
  assert.match(errors(l)[0]!.message, /gamma/);

  beta.extensions = { alpha: '^0.3.0' };
  l = run(specs);
  assert.deepEqual(errors(l), []);
  assert.ok(warnings(l).some((x) => /alpha/.test(x.message) && /\^0\.3\.0/.test(x.message)));

  beta.extensions = { alpha: '^0.2.0' };
  assert.deepEqual(run(specs).filter((x) => /extension/.test(x.message)), []);
});

test('prerelease versions do not satisfy ranges without includePrerelease', () => {
  const specs = load();
  specs[0]!.meta.version = '0.3.0-draft.1';
  specs[1]!.meta.base = '>=0.2.0';
  assert.ok(warnings(run(specs)).some((x) => /base/.test(x.message)));
});

test('spec.yaml name differing from config name -> error', () => {
  const specs = load();
  specs[0]!.meta.name = 'other';
  const e = errors(run(specs));
  assert.equal(e.length, 1);
  assert.match(e[0]!.message, /other/);
});

test('a code defined twice in a spec, or equal to a rule code of the spec -> error', () => {
  const specs = load();
  const rules = specs[0]!.sections[1]!;
  const [notFound] = rules.codes;
  rules.codes.push({ ...notFound!, line: 99 }, { ...notFound!, code: 'ALPHA_TWO', line: 98 });
  const e = errors(run(specs));
  assert.deepEqual(e.map((x) => [x.code, x.line]), [['NOT_FOUND', 99], ['ALPHA_TWO', 98]]);
  assert.match(e[0]!.message, /duplicate error\/Warning code definition, first defined at .*02-rules\.md:50/);
  assert.match(e[1]!.message, /also a rule code of spec alpha/);
});

test('the same code defined in two specs is not an error', () => {
  const specs = load();
  const [notFound] = specs[0]!.sections[1]!.codes;
  specs[1]!.sections[0]!.codes.push({ ...notFound!, file: 'beta.md' });
  assert.deepEqual(errors(run(specs)), []);
});
