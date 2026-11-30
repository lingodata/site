import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkSiteUrl, loadConfig, ConfigError } from '../src/generator/config.ts';
import { Diagnostics } from '../src/generator/diagnostics.ts';

function tempConfig(yaml: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'lingodata-config-'));
  const file = join(dir, 'specs.config.yaml');
  writeFileSync(file, yaml);
  return file;
}

const SPEC = (name: string) =>
  `  - name: ${name}\n    refName: ${name}\n    repo: o/r\n    path: spec\n    ref: main\n`;
const SITE = 'site:\n  title: T\n  description: D\n  url: ""\n';

test('real config lists the 11 specs with ref main and no legacy links', () => {
  const config = loadConfig('specs.config.yaml');
  assert.deepEqual(
    config.specs.map((s) => s.name),
    ['ecson', 'estype', 'unquery', 'base', 'async', 'metadata', 'relationships', 'schema', 'views', 'http', 'mcp'],
  );
  assert.ok(config.specs.every((s) => s.ref === 'main'));
  assert.deepEqual(config.legacyLinks, []);
  assert.equal(config.site.title, 'LingoData');
  assert.equal(config.site.url, 'https://lingodata.3gr.am');
});

test('fixture config loads', () => {
  const config = loadConfig('test/fixtures/specs.config.yaml');
  assert.equal(config.specs.length, 2);
  assert.equal(config.nav[1]?.groups?.[0]?.specs?.[0], 'beta');
  assert.equal(config.nav[1]?.groups?.[0]?.collapsed, true);
});

test('a top-level nav item is a topic: "collapsed" is rejected there, and it needs at least one spec', () => {
  const collapsed = tempConfig(`${SITE}nav:\n  - label: A\n    collapsed: true\n    specs: [alpha]\nspecs:\n${SPEC('alpha')}`);
  assert.throws(
    () => loadConfig(collapsed),
    (e: unknown) => e instanceof ConfigError && /nav\[0\]/.test(e.message) && /collapsed/.test(e.message) && /topic/.test(e.message),
  );
  const empty = tempConfig(`${SITE}nav:\n  - label: A\n    specs: [alpha]\n  - label: Empty\n    groups: []\nspecs:\n${SPEC('alpha')}`);
  assert.throws(() => loadConfig(empty), (e: unknown) => e instanceof ConfigError && /nav\[1\]/.test(e.message) && /no spec/.test(e.message));
});

test('site.url is empty or an absolute http(s) URL', () => {
  const at = (url: string) => tempConfig(`site:\n  title: T\n  description: D\n  url: "${url}"\nnav:\n  - label: A\n    specs: [alpha]\nspecs:\n${SPEC('alpha')}`);
  assert.equal(loadConfig(at('')).site.url, '');
  assert.equal(loadConfig(at('https://lingodata.org')).site.url, 'https://lingodata.org');
  for (const bad of ['lingodata.org', '/site', 'ftp://x.org']) {
    assert.throws(() => loadConfig(at(bad)), (e: unknown) => e instanceof ConfigError && /site: "url" must be empty or an absolute http\(s\) URL/.test(e.message), bad);
  }
});

test('checkSiteUrl explains a bad URL and accepts good ones', () => {
  assert.equal(checkSiteUrl(''), undefined);
  assert.equal(checkSiteUrl('http://localhost:4321/'), undefined);
  assert.match(checkSiteUrl('example.org') ?? '', /absolute http\(s\) URL/);
});

test('spec missing from nav throws ConfigError naming it', () => {
  const file = tempConfig(
    `${SITE}nav:\n  - label: A\n    specs: [alpha]\nspecs:\n${SPEC('alpha')}${SPEC('orphan')}legacyLinks: []\n`,
  );
  assert.throws(() => loadConfig(file), (e: unknown) => e instanceof ConfigError && /orphan/.test(e.message));
});

test('duplicate spec name throws', () => {
  const file = tempConfig(
    `${SITE}nav:\n  - label: A\n    specs: [alpha]\nspecs:\n${SPEC('alpha')}${SPEC('alpha')}legacyLinks: []\n`,
  );
  assert.throws(() => loadConfig(file), (e: unknown) => e instanceof ConfigError && /duplicate.*alpha/i.test(e.message));
});

test('empty legacyLinks is accepted', () => {
  const file = tempConfig(`${SITE}nav:\n  - label: A\n    specs: [alpha]\nspecs:\n${SPEC('alpha')}legacyLinks: []\n`);
  assert.deepEqual(loadConfig(file).legacyLinks, []);
});

test('urlPrefix: lowercase URL path segments on any nav group', () => {
  const nav = (prefix: string) => `${SITE}nav:\n  - label: A\n    specs: [alpha]\n  - label: G\n    urlPrefix: ${prefix}\n    groups:\n      - label: B\n        specs: [beta]\nspecs:\n${SPEC('alpha')}${SPEC('beta')}`;
  assert.equal(loadConfig(tempConfig(nav('crud'))).nav[1]!.urlPrefix, 'crud');
  assert.equal(loadConfig(tempConfig(nav('api/v1'))).nav[1]!.urlPrefix, 'api/v1');
  for (const bad of ['/crud', 'crud/', 'Crud', 'a//b', '""', '1x y']) {
    assert.throws(() => loadConfig(tempConfig(nav(bad))), (e: unknown) => e instanceof ConfigError && /nav\[1\]: "urlPrefix" must be lowercase URL path segments/.test(e.message), bad);
  }
});

test('urlPrefix: URL paths of specs, old roots of moved specs and prefixed groups must not overlap', () => {
  const cfg = (navYaml: string, names: string[]) => tempConfig(`${SITE}nav:\n${navYaml}specs:\n${names.map(SPEC).join('')}`);
  // A group prefix equal to a spec path; a spec moved under another spec; a group at the old root of a moved spec.
  assert.throws(
    () => loadConfig(cfg('  - label: A\n    specs: [alpha]\n  - label: G\n    urlPrefix: alpha\n    specs: [beta]\n', ['alpha', 'beta'])),
    (e: unknown) => e instanceof ConfigError && /URL path \/alpha of spec "alpha" overlaps \/alpha\/beta of spec "beta"/.test(e.message) && /URL path \/alpha of nav group "G" is inside \/alpha of spec "alpha"/.test(e.message),
  );
  assert.throws(
    () => loadConfig(cfg('  - label: G\n    urlPrefix: beta\n    specs: [alpha]\n  - label: B\n    specs: [beta]\n', ['alpha', 'beta'])),
    (e: unknown) => e instanceof ConfigError && /URL path \/beta\/alpha of spec "alpha" overlaps \/beta of spec "beta"/.test(e.message),
  );
  assert.throws(
    () => loadConfig(cfg('  - label: G\n    urlPrefix: x\n    specs: [alpha]\n  - label: H\n    urlPrefix: x\n    specs: [beta]\n', ['alpha', 'beta'])),
    (e: unknown) => e instanceof ConfigError && /URL path \/x of nav group "G" is also the path of nav group "H"/.test(e.message),
  );
  assert.throws(
    () => loadConfig(cfg('  - label: G\n    urlPrefix: grp\n    specs: [alpha]\n  - label: H\n    urlPrefix: alpha\n    specs: [beta]\n', ['alpha', 'beta'])),
    (e: unknown) => e instanceof ConfigError && /URL path \/alpha of nav group "H" is inside \/alpha of old URL path of spec "alpha"/.test(e.message),
  );
  const ok = loadConfig(cfg('  - label: A\n    specs: [alpha]\n  - label: G\n    urlPrefix: grp\n    specs: [beta]\n', ['alpha', 'beta']));
  assert.equal(ok.nav[1]!.urlPrefix, 'grp');
});

test('gitBase and baseSpec have defaults', () => {
  const file = tempConfig(`${SITE}nav:\n  - label: A\n    specs: [alpha]\nspecs:\n${SPEC('alpha')}`);
  const config = loadConfig(file);
  assert.equal(config.gitBase, 'https://github.com/');
  assert.equal(config.baseSpec, 'base');
  assert.deepEqual(config.legacyLinks, []);
});

test('baseSpec must name a configured spec', () => {
  const base = `${SITE}nav:\n  - label: A\n    specs: [alpha]\nspecs:\n${SPEC('alpha')}`;
  assert.equal(loadConfig(tempConfig(`${base}baseSpec: alpha\n`)).baseSpec, 'alpha');
  assert.throws(
    () => loadConfig(tempConfig(`${base}baseSpec: alhpa\n`)),
    (e: unknown) => e instanceof ConfigError && /baseSpec/.test(e.message) && /alhpa/.test(e.message),
  );
});

test('gitBase must be a non-empty string ending with / or :', () => {
  const base = `${SITE}nav:\n  - label: A\n    specs: [alpha]\nspecs:\n${SPEC('alpha')}`;
  assert.equal(loadConfig(tempConfig(`${base}gitBase: https://git.example.com/\n`)).gitBase, 'https://git.example.com/');
  assert.equal(loadConfig(tempConfig(`${base}gitBase: "git@github.com:"\n`)).gitBase, 'git@github.com:');
  for (const bad of ['https://github.com', '""', '42']) {
    assert.throws(
      () => loadConfig(tempConfig(`${base}gitBase: ${bad}\n`)),
      (e: unknown) => e instanceof ConfigError && /gitBase/.test(e.message),
      bad,
    );
  }
});

test('all problems are reported in one ConfigError', () => {
  const file = tempConfig(
    `${SITE}nav:\n  - label: A\n    specs: [alpha, ghost]\nspecs:\n${SPEC('alpha')}${SPEC('alpha')}${SPEC('orphan')}`,
  );
  assert.throws(
    () => loadConfig(file),
    (e: unknown) =>
      e instanceof ConfigError && /duplicate/i.test(e.message) && /ghost/.test(e.message) && /orphan/.test(e.message),
  );
});

test('missing file and missing fields throw ConfigError', () => {
  assert.throws(() => loadConfig('/nonexistent/specs.config.yaml'), ConfigError);
  const file = tempConfig('site:\n  title: T\nnav: []\nspecs:\n  - name: x\n');
  assert.throws(() => loadConfig(file), (e: unknown) => e instanceof ConfigError && /description/.test(e.message));
});

test('Diagnostics collects, reports errors and formats one line each', () => {
  const d = new Diagnostics();
  assert.equal(d.hasErrors(), false);
  d.warn({ file: 'a.md', message: 'careful' });
  assert.equal(d.hasErrors(), false);
  d.error({ file: 'b.md', line: 3, code: 'X', message: 'broken' });
  assert.equal(d.hasErrors(), true);
  assert.equal(d.list().length, 2);
  assert.equal(d.format(), 'warning a.md careful\nerror b.md:3 [X] broken');
});
