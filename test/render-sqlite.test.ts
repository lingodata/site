import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import { loadConfig } from '../src/generator/config.ts';
import { parseSpec } from '../src/generator/parse.ts';
import { Diagnostics } from '../src/generator/diagnostics.ts';
import { buildIndex } from '../src/generator/site-index.ts';
import { renderSitePages } from '../src/generator/render-site.ts';
import { buildSqlite, renderSqliteOutput } from '../src/generator/render-sqlite.ts';
import type { Model, ParsedSpec } from '../src/generator/types.ts';

const SHA = 'abcdef1234567';
const config = loadConfig(resolve('test/fixtures/specs.config.yaml'));
const d = new Diagnostics();
const specs = config.specs.map((s) =>
  parseSpec(
    { name: s.name, repo: s.repo, path: s.path, ref: s.ref, dir: join(resolve('test/fixtures/specs'), s.path), sha: SHA, mode: 'local', dirty: false },
    d,
  ),
) as ParsedSpec[];
const model: Model = { config, specs, index: buildIndex(specs, config), d };
const { references } = renderSitePages(model);
const GENERATED_AT = '2026-11-06T12:00:00.000Z';

const SQL = await initSqlJs();
const bytes = await buildSqlite(model, references, GENERATED_AT);
const db: Database = new SQL.Database(bytes);

function rows(sql: string, params: (string | number)[] = []): Record<string, unknown>[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const out: Record<string, unknown>[] = [];
  while (stmt.step()) out.push(stmt.getAsObject());
  stmt.free();
  return out;
}

test('bytes are a SQLite database', () => {
  assert.equal(Buffer.from(bytes.slice(0, 15)).toString('latin1'), 'SQLite format 3');
});

test('rules: one row per rule definition, extra as JSON text, urls and positions', () => {
  assert.deepEqual(rows('select count(*) as n from rules'), [{ n: 4 }]);
  const three = rows("select * from rules where code = 'ALPHA_THREE'")[0]!;
  assert.deepEqual(JSON.parse(three.extra as string), { implements: 'x' });
  assert.equal(three.spec, 'alpha');
  assert.equal(three.requirement, 'MAY');
  assert.equal(three.since, '0.2.0');
  assert.equal(rows("select since from rules where code = 'BETA_ONE'")[0]!.since, null, 'no since: NULL');
  assert.equal(three.section, '2');
  assert.equal(three.file, 'alpha/sections/02-rules.md');
  assert.equal(typeof three.line, 'number');
  assert.equal(rows("select extra from rules where code = 'ALPHA_ONE'")[0]!.extra, '{}');
  assert.equal(rows("select url from rules where code = 'ALPHA_TWO'")[0]!.url, '/alpha/rules/#ALPHA_TWO');
  assert.deepEqual(
    rows("select code, position from rules where spec = 'alpha' order by position").map((r) => `${r.code}:${r.position}`),
    ['ALPHA_ONE:0', 'ALPHA_TWO:1', 'ALPHA_THREE:2'],
  );
  assert.equal(rows("select heading from rules where code = 'ALPHA_ONE'")[0]!.heading, '1.1');
});

test('specs rows carry the metadata and the source sha', () => {
  const alpha = rows("select * from specs where name = 'alpha'")[0]!;
  assert.equal(alpha.sha, SHA);
  assert.equal(alpha.title, 'Alpha Fixture Specification');
  assert.equal(alpha.version, '0.2.0');
  assert.equal(alpha.status, 'draft');
  assert.equal(alpha.license, 'Apache-2.0');
  assert.equal(alpha.family, 'lingodata');
  assert.equal(alpha.repo, 'fixtures/specs');
  assert.equal(alpha.path, 'alpha');
  assert.equal(alpha.ref, 'main');
  assert.equal(alpha.source_mode, 'local');
  assert.equal(alpha.dirty, 0);
  assert.equal(alpha.base_range, null);
  assert.equal(alpha.position, 0);
  const beta = rows("select * from specs where name = 'beta'")[0]!;
  assert.equal(beta.base_range, '^0.2.0');
  assert.equal(beta.position, 1);
});

test('spec_dependencies: base and extensions, satisfied only for configured specs', () => {
  assert.deepEqual(rows("select spec, depends_on, kind, range, satisfied from spec_dependencies where spec = 'beta' order by kind"), [
    { spec: 'beta', depends_on: 'alpha', kind: 'base', range: '^0.2.0', satisfied: 1 },
    { spec: 'beta', depends_on: 'gamma', kind: 'extension', range: '^0.1.0', satisfied: null },
  ]);
  assert.deepEqual(rows("select * from spec_dependencies where spec = 'alpha'"), []);
  assert.throws(() => db.run("insert into spec_dependencies values ('a', 'b', 'other', '*', 1)"));
});

test('sections and headings', () => {
  assert.deepEqual(rows("select number, title, slug, file, position, url, reviewed from sections where spec = 'alpha' order by position"), [
    { number: '1', title: 'Overview', slug: 'overview', file: 'alpha/sections/01-overview.md', position: 0, url: '/alpha/overview/', reviewed: '2026-11-04' },
    { number: '2', title: 'Rules', slug: 'rules', file: 'alpha/sections/02-rules.md', position: 1, url: '/alpha/rules/', reviewed: '2026-11-04' },
  ]);
  const hs = rows("select section, number, title, anchor, depth from headings where spec = 'alpha' and section = '1' order by rowid");
  assert.deepEqual(hs[0], { section: '1', number: '1', title: '1. Overview', anchor: '1-overview', depth: 1 });
  assert.deepEqual(hs[1], { section: '1', number: '1.1', title: '1.1 Scope', anchor: '11-scope', depth: 2 });
});

test('refs: one row per reference row, with the target url', () => {
  assert.deepEqual(rows('select count(*) as n from refs'), [{ n: references.length }]);
  assert.deepEqual(rows('select min(id) as a, max(id) as b from refs'), [{ a: 1, b: references.length }]);
  const r = rows("select from_spec, from_section, from_rule, kind, to_spec, to_code, to_section, to_url from refs where kind = 'rule' and to_code = 'BETA_ONE'");
  assert.deepEqual(r, [
    { from_spec: 'alpha', from_section: '2', from_rule: null, kind: 'rule', to_spec: 'beta', to_code: 'BETA_ONE', to_section: '1.1', to_url: '/beta/intro/#BETA_ONE' },
  ]);
  assert.deepEqual(rows("select from_spec, from_rule from refs where kind = 'rule' and to_code = 'ALPHA_TWO'"), [
    { from_spec: 'alpha', from_rule: 'ALPHA_ONE' },
    { from_spec: 'beta', from_rule: null },
  ]);
  assert.deepEqual(rows("select from_spec, count(*) as n, to_section, to_url from refs where kind = 'code' and to_code = 'NOT_FOUND' group by from_spec order by from_spec"), [
    { from_spec: 'alpha', n: 3, to_section: '2.2', to_url: '/alpha/rules/#NOT_FOUND' },
    { from_spec: 'beta', n: 1, to_section: '2.2', to_url: '/alpha/rules/#NOT_FOUND' },
  ]);
});

test('build rows: generated_at and generator', () => {
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
  assert.deepEqual(rows('select key, value from build order by key'), [
    { key: 'generated_at', value: GENERATED_AT },
    { key: 'generator', value: `lingodata-site ${version}` },
  ]);
});

test('indexes on rules and refs exist', () => {
  const names = rows("select name from sqlite_master where type = 'index'").map((r) => r.name);
  assert.ok(names.some((n) => /rules/.test(n as string)), String(names));
  assert.ok(names.some((n) => /refs/.test(n as string)), String(names));
});

test('renderSqliteOutput returns the public file', async () => {
  const f = await renderSqliteOutput(model, references);
  assert.equal(f.path, 'public/lingodata.sqlite');
  assert.ok(f.content instanceof Uint8Array);
  const other = new SQL.Database(f.content as Uint8Array);
  assert.equal(other.exec('select count(*) from rules')[0]!.values[0]![0], 4);
});

test('codes: one row per error/Warning code definition', () => {
  assert.deepEqual(rows('select spec, code, section, heading, position, file, url from codes order by position'), [
    { spec: 'alpha', code: 'NOT_FOUND', section: '2', heading: '2.2', position: 0, file: 'alpha/sections/02-rules.md', url: '/alpha/rules/#NOT_FOUND' },
    { spec: 'alpha', code: 'ALPHA_IGNORED', section: '2', heading: '2.2', position: 1, file: 'alpha/sections/02-rules.md', url: '/alpha/rules/#ALPHA_IGNORED' },
    { spec: 'beta', code: 'BETA_SKIPPED', section: '1', heading: '1.2', position: 2, file: 'beta/sections/01-intro.md', url: '/beta/intro/#BETA_SKIPPED' },
  ]);
});

test('URLs follow the urlPrefix of the nav: specs, sections, rules, codes and references', async () => {
  const cfg = { ...config, nav: [config.nav[0]!, { ...config.nav[1]!, urlPrefix: 'grp' }] };
  const m: Model = { config: cfg, specs, index: buildIndex(specs, cfg), d: new Diagnostics() };
  const prefixed = new SQL.Database(await buildSqlite(m, renderSitePages(m).references, GENERATED_AT));
  const all = (sql: string): unknown[][] => prefixed.exec(sql)[0]?.values ?? [];
  assert.deepEqual(all('select name, url, markdown from specs order by position'), [
    ['alpha', '/alpha/', '/alpha.md'],
    ['beta', '/grp/beta/', '/grp/beta.md'],
  ]);
  assert.deepEqual(all("select url from sections where spec = 'beta'"), [['/grp/beta/intro/']]);
  assert.deepEqual(all("select url from rules where code = 'BETA_ONE'"), [['/grp/beta/intro/#BETA_ONE']]);
  assert.deepEqual(all("select url from codes where code = 'BETA_SKIPPED'"), [['/grp/beta/intro/#BETA_SKIPPED']]);
  assert.ok(all("select to_url from refs where to_spec = 'beta'").every(([u]) => String(u).startsWith('/grp/beta/intro/')));
  prefixed.close();
});
