import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { loadConfig } from '../src/generator/config.ts';
import { parseSpec } from '../src/generator/parse.ts';
import { Diagnostics } from '../src/generator/diagnostics.ts';
import { buildIndex, type SiteIndex } from '../src/generator/site-index.ts';
import { applyEdits, findReferences, type Found } from '../src/generator/references.ts';
import type { Config, Diagnostic, ParsedSpec, Section } from '../src/generator/types.ts';

const config = loadConfig(resolve('test/fixtures/specs.config.yaml'));

function load(): ParsedSpec[] {
  const d = new Diagnostics();
  const specs = config.specs.map((s) =>
    parseSpec(
      {
        name: s.name,
        repo: s.repo,
        path: s.path,
        ref: s.ref,
        dir: resolve('test/fixtures/specs', s.path),
        sha: 'abc',
        mode: 'local',
        dirty: false,
      },
      d,
    ),
  );
  assert.deepEqual(d.list(), []);
  return specs as ParsedSpec[];
}

const specs = load();
const index = buildIndex(specs, config);

function section(spec: string, slug: string): Section {
  return specs.find((s) => s.name === spec)!.sections.find((s) => s.slug === slug)!;
}

interface Run {
  found: Found[];
  diags: Diagnostic[];
}

function run(
  md: string,
  opts: { spec?: string; page?: string; file?: string; lineOffset?: number; cfg?: Config; idx?: SiteIndex; skip?: [number, number][] } = {},
): Run {
  const d = new Diagnostics();
  const found = findReferences(md, {
    spec: opts.spec ?? 'alpha',
    page: opts.page ?? 'rules',
    file: opts.file ?? 'test.md',
    lineOffset: opts.lineOffset ?? 0,
    index: opts.idx ?? index,
    config: opts.cfg ?? config,
    d,
    skip: opts.skip,
  });
  return { found, diags: d.list() };
}

function runSection(spec: string, slug: string): Run & { s: Section } {
  const s = section(spec, slug);
  return { ...run(s.body, { spec, page: slug, file: s.file, skip: s.codes.map((c) => [c.startOffset, c.endOffset]) }), s };
}

const slice = (md: string, f: Found): string => md.slice(f.start, f.end);

// --- index -----------------------------------------------------------------------------------------------

test('index: pages, anchors, rules, sections and refNames', () => {
  assert.equal(index.page('alpha', 'rules'), true);
  assert.equal(index.page('alpha', 'nope'), false);
  assert.equal(index.page('nope', 'rules'), false);
  assert.equal(index.anchor('alpha', 'rules', '21-ids'), true);
  assert.equal(index.anchor('alpha', 'rules', 'ALPHA_TWO'), true);
  assert.equal(index.anchor('alpha', 'rules', 'ALPHA_ONE'), false);
  assert.equal(index.anchor('alpha', 'overview', 'ALPHA_ONE'), true);
  assert.equal(index.anchor('alpha', 'rules', 'nope'), false);
  assert.equal(index.rule('alpha', 'ALPHA_TWO')?.code, 'ALPHA_TWO');
  assert.equal(index.rule('alpha', 'BETA_ONE'), undefined);
  assert.deepEqual(index.section('alpha', '2'), { spec: 'alpha', page: 'rules' });
  assert.deepEqual(index.section('alpha', '1.1'), { spec: 'alpha', page: 'overview', anchor: '11-scope' });
  assert.equal(index.section('alpha', '7.7'), undefined);
  assert.equal(index.specByRefName('Beta'), 'beta');
  assert.equal(index.specByRefName('beta'), undefined);
});

// --- rule references -------------------------------------------------------------------------------------

test('bare `ALPHA_TWO` in alpha rule text -> rule ref to {alpha, rules, ALPHA_TWO}', () => {
  const rule = index.rule('alpha', 'ALPHA_ONE')!;
  const r = run(rule.text, { page: 'overview', file: rule.file, lineOffset: rule.line + 2 });
  assert.deepEqual(r.diags, []);
  const refs = r.found.filter((f) => f.kind === 'rule');
  assert.equal(refs.length, 1);
  assert.deepEqual(refs[0]!.target, { spec: 'alpha', page: 'rules', anchor: 'ALPHA_TWO' });
  assert.equal(slice(rule.text, refs[0]!), '`ALPHA_TWO`');
  assert.equal(refs[0]!.text, '`ALPHA_TWO`');
  assert.equal(refs[0]!.resolved, true);
});

test('qualified Beta `BETA_ONE` -> range covers "Beta " through the closing backtick', () => {
  const { found, s } = runSection('alpha', 'rules');
  const f = found.find((x) => x.kind === 'rule')!;
  assert.ok(f);
  assert.equal(slice(s.body, f), 'Beta `BETA_ONE`');
  assert.equal(f.text, 'Beta `BETA_ONE`');
  assert.deepEqual(f.target, { spec: 'beta', page: 'intro', anchor: 'BETA_ONE' });
});

test('bare `CODE` that is neither a rule nor a defined code anywhere -> nothing, no diagnostic', () => {
  const r = run('The `SOME_KEYWORD` token and `ALSO_NOTHING` too.');
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags, []);
});

// --- error and Warning codes, rules of other specs -------------------------------------------------------

test('index: code definitions are anchors, looked up by spec and by code', () => {
  assert.equal(index.anchor('alpha', 'rules', 'NOT_FOUND'), true);
  assert.deepEqual(index.codeTarget('alpha', 'NOT_FOUND'), { spec: 'alpha', page: 'rules', anchor: 'NOT_FOUND' });
  assert.equal(index.codeTarget('beta', 'NOT_FOUND'), undefined);
  assert.deepEqual(index.specsWithCode('BETA_SKIPPED'), ['beta']);
  assert.deepEqual(index.specsWithRule('ALPHA_TWO'), ['alpha']);
  assert.deepEqual(index.specsWithRule('NOPE'), []);
});

test('bare code defined in the current spec -> code link; defined in exactly one other spec -> link there', () => {
  const here = run('Fails with `NOT_FOUND`.');
  assert.deepEqual(here.found.map((f) => [f.kind, f.raw, f.target]), [['code', '`NOT_FOUND`', { spec: 'alpha', page: 'rules', anchor: 'NOT_FOUND' }]]);
  const there = run('Fails with `NOT_FOUND` or warns `BETA_SKIPPED`.', { spec: 'beta', page: 'intro' });
  assert.deepEqual(
    there.found.map((f) => [f.kind, f.raw, f.target.spec, f.target.anchor]),
    [
      ['code', '`NOT_FOUND`', 'alpha', 'NOT_FOUND'],
      ['code', '`BETA_SKIPPED`', 'beta', 'BETA_SKIPPED'],
    ],
  );
  assert.deepEqual(there.diags, []);
});

test('qualified Spec `CODE` resolves a rule first, then a code of that spec', () => {
  const r = run('See Alpha `NOT_FOUND` and Alpha `ALPHA_TWO`.', { spec: 'beta', page: 'intro' });
  assert.deepEqual(r.found.map((f) => [f.kind, f.raw, f.target.anchor]), [
    ['code', 'Alpha `NOT_FOUND`', 'NOT_FOUND'],
    ['rule', 'Alpha `ALPHA_TWO`', 'ALPHA_TWO'],
  ]);
  const miss = run('See Beta `NOT_FOUND`.');
  assert.deepEqual(miss.found, []);
  assert.match(miss.diags[0]!.message, /spec beta has no rule or code NOT_FOUND/);
});

test('bare rule code of exactly one other spec -> rule link there; codes inside rule text too', () => {
  const r = run('Beta builds on `ALPHA_TWO`; alpha builds on `BETA_ONE`.', { spec: 'beta', page: 'intro' });
  assert.deepEqual(r.found.map((f) => [f.kind, f.raw, f.target.spec, f.target.anchor]), [
    ['rule', '`ALPHA_TWO`', 'alpha', 'ALPHA_TWO'],
    ['rule', '`BETA_ONE`', 'beta', 'BETA_ONE'],
  ]);
  const text = run('Servers MUST fail with `NOT_FOUND` (`ALPHA_IGNORED` otherwise).', { spec: 'beta', page: 'intro', lineOffset: 10 });
  assert.deepEqual(text.found.map((f) => f.target.anchor), ['NOT_FOUND', 'ALPHA_IGNORED']);
});

test('a rule code of several other specs, or a code defined in several other specs -> warning, no link', () => {
  const gamma = (from: ParsedSpec): ParsedSpec => ({
    ...from,
    name: 'gamma',
    sections: from.sections.map((s) => ({ ...s, spec: 'gamma' })),
  });
  const beta = specs.find((s) => s.name === 'beta')!;
  const alpha = specs.find((s) => s.name === 'alpha')!;
  const cfg: Config = { ...config, specs: [...config.specs, { name: 'gamma', refName: 'Gamma', repo: 'r', path: 'gamma', ref: 'main' }] };
  const idx = buildIndex([...specs, gamma(beta)], cfg);
  const r = run('Uses `BETA_ONE` and `BETA_SKIPPED`.', { idx, cfg, file: 'x.md' });
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags.map((x) => [x.level, x.code, x.line]), [['warning', 'BETA_ONE', 1], ['warning', 'BETA_SKIPPED', 1]]);
  assert.match(r.diags[0]!.message, /ambiguous rule reference `BETA_ONE`: rule of specs beta, gamma/);
  assert.match(r.diags[1]!.message, /ambiguous code reference `BETA_SKIPPED`: defined in specs beta, gamma/);
  // In a spec that defines the code itself, there is no ambiguity.
  const idx2 = buildIndex([...specs, gamma(alpha)], { ...cfg });
  assert.deepEqual(run('`NOT_FOUND`', { idx: idx2, cfg }).found.map((f) => f.target.spec), ['alpha']);
});

test('the definition cell itself is not linked; other mentions in the table are', () => {
  const s = section('alpha', 'rules');
  const d = new Diagnostics();
  const found = findReferences(s.body, {
    spec: 'alpha',
    page: 'rules',
    file: s.file,
    lineOffset: 0,
    index,
    config,
    d,
    skip: s.codes.map((c) => [c.startOffset, c.endOffset] as [number, number]),
  });
  const codes = found.filter((f) => f.kind === 'code');
  const lines = codes.map((f) => s.body.slice(0, f.start).split('\n').length);
  assert.deepEqual(lines, [35, 51, 55]);
});

test('qualified Alpha `ALPHA_MISSING` in beta -> warning with file and line, nothing returned', () => {
  const { found, diags, s } = runSection('beta', 'intro');
  assert.deepEqual(found.map((f) => f.raw), ['`NOT_FOUND`', 'Alpha `ALPHA_IGNORED`', '`ALPHA_TWO`'], 'the 1.2 Codes paragraph links');
  assert.equal(diags.length, 1);
  const w = diags[0]!;
  assert.equal(w.level, 'warning');
  assert.equal(w.file, s.file);
  assert.equal(w.line, s.body.split('\n').indexOf('Alpha `ALPHA_MISSING` is not defined anywhere.') + 1);
  assert.equal(w.code, 'ALPHA_MISSING');
  assert.match(w.message, /ALPHA_MISSING/);
});

test('rule code inside link text -> nothing', () => {
  const r = run('See [`ALPHA_TWO`](https://example.com) and [Beta `BETA_ONE`](#21-ids).');
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags, []);
});

test('qualifier with an unknown name is treated as bare', () => {
  const r = run('Gamma `ALPHA_TWO` and Gamma `BETA_ONE`.');
  assert.deepEqual(r.found.map((f) => [f.text, f.target.spec]), [['`ALPHA_TWO`', 'alpha'], ['`BETA_ONE`', 'beta']]);
});

// --- section references ----------------------------------------------------------------------------------

test('section 1.1 in alpha -> {alpha, overview, 11-scope}; Beta section 1.1 -> {beta, intro, 11-terms}', () => {
  const { found, diags, s } = runSection('alpha', 'rules');
  assert.deepEqual(diags, []);
  const secs = found.filter((f) => f.kind === 'section');
  assert.equal(secs.length, 2, JSON.stringify(secs));
  const [beta, local] = secs as [Found, Found];
  assert.equal(slice(s.body, beta), 'Beta section 1.1');
  assert.equal(beta.text, 'Beta section 1.1');
  assert.deepEqual(beta.target, { spec: 'beta', page: 'intro', anchor: '11-terms' });
  assert.equal(slice(s.body, local), 'section 1.1');
  assert.deepEqual(local.target, { spec: 'alpha', page: 'overview', anchor: '11-scope' });
});

test('section 2 -> {alpha, rules} without anchor; capitalised Section works', () => {
  const r = run('See section 2. And Section 1.1.');
  assert.deepEqual(r.diags, []);
  assert.deepEqual(
    r.found.map((f) => [f.text, f.target]),
    [
      ['section 2', { spec: 'alpha', page: 'rules' }],
      ['Section 1.1', { spec: 'alpha', page: 'overview', anchor: '11-scope' }],
    ],
  );
});

test('[RFC 1, section 9.9](https://example.com) and "sections 1 and 2" -> nothing', () => {
  const r = run('As in [RFC 1, section 9.9](https://example.com). Read sections 1 and 2 first.');
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags, []);
});

test('unlinked RFC citation "(RFC 8259, section 6)" -> nothing (not a section of this spec)', () => {
  const r = run('The JSON number grammar (RFC 8259, section 2) and RFC 1 section 1.1 are external.');
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags, []);
});

test('section 7.7 in alpha -> warning, nothing returned', () => {
  const r = run('first line\nSee section 7.7 here.', { file: 'x.md' });
  assert.deepEqual(r.found, []);
  assert.equal(r.diags.length, 1);
  assert.equal(r.diags[0]!.level, 'warning');
  assert.equal(r.diags[0]!.file, 'x.md');
  assert.equal(r.diags[0]!.line, 2);
  assert.match(r.diags[0]!.message, /7\.7/);
});

// --- links -----------------------------------------------------------------------------------------------

test('legacy link /alpha/general/#21-ids -> link to {alpha, rules, 21-ids} (prefix mapping keeps the hash)', () => {
  const rule = index.rule('alpha', 'ALPHA_ONE')!;
  const r = run(rule.text, { page: 'overview' });
  assert.deepEqual(r.diags, []);
  const links = r.found.filter((f) => f.kind === 'link');
  assert.equal(links.length, 1);
  const l = links[0]!;
  assert.deepEqual(l.target, { spec: 'alpha', page: 'rules', anchor: '21-ids' });
  assert.equal(slice(rule.text, l), '/alpha/general/#21-ids');
  assert.equal(l.text, '/alpha/general/#21-ids');
});

test('prefix mapping keeps the path remainder', () => {
  const cfg: Config = { ...config, legacyLinks: [{ from: '/old/', to: '/alpha/' }] };
  const r = run('[x](/old/rules/#21-ids)', { cfg });
  assert.deepEqual(r.diags, []);
  assert.deepEqual(r.found[0]!.target, { spec: 'alpha', page: 'rules', anchor: '21-ids' });
});

test('longest prefix wins; prefixes match whole path segments', () => {
  const cfg: Config = {
    ...config,
    legacyLinks: [
      { from: '/a/', to: '/beta/' },
      { from: '/a/b/', to: '/alpha/' },
      { from: '/alph', to: '/beta/' },
    ],
  };
  const r = run('[x](/a/b/rules/) [y](/alpha/rules/)', { cfg });
  assert.deepEqual(r.diags, []);
  assert.deepEqual(
    r.found.map((f) => f.target),
    [
      { spec: 'alpha', page: 'rules' },
      { spec: 'alpha', page: 'rules' },
    ],
  );
});

test('exact mapping wins over prefix', () => {
  const cfg: Config = {
    ...config,
    legacyLinks: [
      { from: '/alpha/general/', to: '/alpha/rules/' },
      { from: '/alpha/general/#21-ids', to: '/alpha/overview/#11-scope' },
    ],
  };
  const r = run('[IDs](/alpha/general/#21-ids)', { cfg });
  assert.deepEqual(r.diags, []);
  assert.deepEqual(r.found[0]!.target, { spec: 'alpha', page: 'overview', anchor: '11-scope' });
});

test('with legacyLinks: [] the legacy link -> error with file and line', () => {
  const cfg: Config = { ...config, legacyLinks: [] };
  const r = run('line\n\n[IDs](/alpha/general/#21-ids)', { cfg, file: 'f.md' });
  assert.deepEqual(r.found, []);
  assert.equal(r.diags.length, 1);
  const e = r.diags[0]!;
  assert.equal(e.level, 'error');
  assert.equal(e.file, 'f.md');
  assert.equal(e.line, 3);
  assert.ok(e.message.includes('/alpha/general/#21-ids'));
});

test('mapped link to a hash that does not exist -> error naming both urls', () => {
  const r = run('[x](/alpha/general/#nope)');
  assert.deepEqual(r.found, []);
  assert.equal(r.diags.length, 1);
  assert.equal(r.diags[0]!.level, 'error');
  assert.ok(r.diags[0]!.message.includes('/alpha/general/#nope'));
  assert.ok(r.diags[0]!.message.includes('/alpha/rules/#nope'));
});

test('unmapped internal /alpha/nope/ -> error', () => {
  const r = run('[x](/alpha/nope/)');
  assert.deepEqual(r.found, []);
  assert.equal(r.diags.length, 1);
  assert.equal(r.diags[0]!.level, 'error');
  assert.ok(r.diags[0]!.message.includes('/alpha/nope/'));
});

test('valid internal link is returned so it can be made relative', () => {
  const md = '[t](/beta/intro/#BETA_ONE "title")';
  const r = run(md);
  assert.deepEqual(r.diags, []);
  assert.equal(r.found.length, 1);
  assert.equal(slice(md, r.found[0]!), '/beta/intro/#BETA_ONE');
  assert.deepEqual(r.found[0]!.target, { spec: 'beta', page: 'intro', anchor: 'BETA_ONE' });
});

test('external links and pure #hash links of an existing anchor -> untouched', () => {
  const r = run('[a](https://example.com/alpha/rules/) [b](#21-ids) [c](#ALPHA_TWO) [d](//cdn.example.com/x)');
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags, []);
});

test('pure #hash link to a missing anchor of the current page -> error', () => {
  const r = run('[b](#11-scope)', { page: 'rules' });
  assert.deepEqual(r.found, []);
  assert.equal(r.diags.length, 1);
  assert.equal(r.diags[0]!.level, 'error');
  assert.ok(r.diags[0]!.message.includes('#11-scope'));
});

// --- scope -----------------------------------------------------------------------------------------------

test('lineOffset adds to reported lines (rule text mode)', () => {
  const r = run('one\nAlpha `ALPHA_MISSING` and section 7.7', { spec: 'beta', page: 'intro', lineOffset: 10 });
  assert.equal(r.diags.length, 2);
  assert.deepEqual(
    r.diags.map((x) => x.line),
    [12, 12],
  );
});

test('headings are skipped', () => {
  const r = run('## See section 1.1 and `ALPHA_TWO`\n\ntext');
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags, []);
});

test('code fences and frontmatter are skipped; offsets stay absolute', () => {
  const md = '---\ntitle: section 1.1\n---\n\n```yaml rule\ntext: see `ALPHA_TWO` and section 1.1\n```\n\nsection 2\n';
  const r = run(md);
  assert.deepEqual(r.diags, []);
  assert.equal(r.found.length, 1);
  assert.equal(slice(md, r.found[0]!), 'section 2');
});

test('full fixture pages: overview has nothing outside its rule fence', () => {
  const r = runSection('alpha', 'overview');
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags, []);
});

// --- applyEdits ------------------------------------------------------------------------------------------

test('applyEdits replaces ranges from the end', () => {
  assert.equal(
    applyEdits('abcdef', [
      { start: 0, end: 1, replacement: 'X' },
      { start: 3, end: 5, replacement: 'YYY' },
      { start: 1, end: 1, replacement: '+' },
    ]),
    'X+bcYYYf',
  );
  assert.equal(applyEdits('abc', []), 'abc');
});

test('applyEdits on found references produces links', () => {
  const md = 'See Beta `BETA_ONE` and section 2.';
  const r = run(md);
  const out = applyEdits(
    md,
    r.found.map((f) => ({ start: f.start, end: f.end, replacement: `[${f.text}](${f.target.page})` })),
  );
  assert.equal(out, 'See [Beta `BETA_ONE`](intro) and [section 2](rules).');
});

test('applyEdits throws on overlap', () => {
  assert.throws(() =>
    applyEdits('abcdef', [
      { start: 0, end: 3, replacement: 'X' },
      { start: 2, end: 4, replacement: 'Y' },
    ]),
  );
});

// --- relative links --------------------------------------------------------------------------------------

test('relative section file links of the current spec -> link to the section page (+anchor)', () => {
  const md = '[a](02-rules.md) [b](./02-rules.md#21-ids) [c](01-overview.md#ALPHA_ONE "t") [d](<02-rules.md#ALPHA_TWO>)';
  const r = run(md, { page: 'overview' });
  assert.deepEqual(r.diags, []);
  assert.deepEqual(
    r.found.map((f) => [f.kind, slice(md, f), f.text, f.target]),
    [
      ['link', '02-rules.md', '02-rules.md', { spec: 'alpha', page: 'rules' }],
      ['link', './02-rules.md#21-ids', './02-rules.md#21-ids', { spec: 'alpha', page: 'rules', anchor: '21-ids' }],
      ['link', '01-overview.md#ALPHA_ONE', '01-overview.md#ALPHA_ONE', { spec: 'alpha', page: 'overview', anchor: 'ALPHA_ONE' }],
      ['link', '02-rules.md#ALPHA_TWO', '02-rules.md#ALPHA_TWO', { spec: 'alpha', page: 'rules', anchor: 'ALPHA_TWO' }],
    ],
  );
});

test('relative section file link with a missing anchor -> error with file and line', () => {
  const r = run('one\n[a](02-rules.md#nope)', { file: 'f.md' });
  assert.deepEqual(r.found, []);
  assert.equal(r.diags.length, 1);
  const e = r.diags[0]!;
  assert.equal(e.level, 'error');
  assert.equal(e.file, 'f.md');
  assert.equal(e.line, 2);
  assert.ok(e.message.includes('02-rules.md#nope'), e.message);
  assert.ok(e.message.includes('#nope'), e.message);
});

test('other relative links -> error naming the url and the supported forms', () => {
  const urls = ['../rules/#21-ids', './nope.md', 'rules/', '03-missing.md', '01-intro.md#11-terms', 'sections/02-rules.md', '?x=1', '02-rules.md?x'];
  const md = urls.map((u, i) => `l${i} [x](${u})`).join('\n\n');
  const r = run(md, { file: 'f.md' });
  assert.deepEqual(r.found, []);
  assert.equal(r.diags.length, urls.length, JSON.stringify(r.diags));
  for (const [i, u] of urls.entries()) {
    const e = r.diags[i]!;
    assert.equal(e.level, 'error');
    assert.equal(e.file, 'f.md');
    assert.equal(e.line, 2 * i + 1);
    assert.ok(e.message.includes(u), e.message);
    assert.ok(e.message.includes('NN-slug.md(#anchor)') && e.message.includes('/<spec>/<page>/'), e.message);
  }
});

test('links with a scheme are external and untouched', () => {
  const r = run('[a](mailto:x@example.com) [b](HTTPS://example.com/02-rules.md) [c](urn:isbn:1)');
  assert.deepEqual(r.found, []);
  assert.deepEqual(r.diags, []);
});

test('relative links inside rule text are checked and resolved too', () => {
  const r = run('Follow [IDs](02-rules.md#21-ids)\nand [bad](../rules/).', { page: 'overview', file: 'r.md', lineOffset: 20 });
  assert.deepEqual(r.found.map((f) => f.target), [{ spec: 'alpha', page: 'rules', anchor: '21-ids' }]);
  assert.equal(r.diags.length, 1);
  assert.equal(r.diags[0]!.line, 22);
  assert.ok(r.diags[0]!.message.includes('../rules/'));
});

test('a spec moved by a urlPrefix resolves both its old and its new URLs; legacy links may name either', () => {
  const cfg: Config = {
    ...config,
    nav: [config.nav[0]!, { ...config.nav[1]!, urlPrefix: 'grp' }],
    legacyLinks: [
      { from: '/old-beta/', to: '/beta/' },
      { from: '/new-beta/', to: '/grp/beta/' },
    ],
  };
  const r = run('[a](/beta/intro/#11-terms) [b](/grp/beta/intro/#11-terms) [c](/old-beta/intro/) [d](/new-beta/intro/)', { cfg });
  assert.deepEqual(r.diags, []);
  assert.deepEqual(
    r.found.map((f) => f.target),
    [
      { spec: 'beta', page: 'intro', anchor: '11-terms' },
      { spec: 'beta', page: 'intro', anchor: '11-terms' },
      { spec: 'beta', page: 'intro' },
      { spec: 'beta', page: 'intro' },
    ],
  );
  const broken = run('[x](/grp/intro/) [y](/grp/beta/nope/)', { cfg });
  assert.deepEqual(broken.found, []);
  assert.deepEqual(
    broken.diags.map((d) => d.message),
    ['broken internal link /grp/intro/: not a /<spec>/<page>/ URL of a configured spec', 'broken internal link /grp/beta/nope/: page not found'],
  );
});
