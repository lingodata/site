import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { formatReport, generate } from '../src/generator/generate.ts';

function git(cwd: string, ...args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function tempDir(t: TestContext, prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Source root holding `fixtures/specs` (the fixture config's repo) as a committed git repo; returns root and HEAD. */
function makeSourceRoot(t: TestContext, edit?: (repo: string) => void): { sourceRoot: string; sha: string } {
  const sourceRoot = tempDir(t, 'lingodata-gen-src-');
  const repo = join(sourceRoot, 'fixtures/specs');
  mkdirSync(repo, { recursive: true });
  cpSync('test/fixtures/specs', repo, { recursive: true });
  edit?.(repo);
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'init');
  return { sourceRoot, sha: git(repo, 'rev-parse', 'HEAD') };
}

function makeRoot(t: TestContext): string {
  const root = tempDir(t, 'lingodata-gen-root-');
  copyFileSync('test/fixtures/specs.config.yaml', join(root, 'specs.config.yaml'));
  return root;
}

test('generate writes site pages, plain outputs, sqlite, manifest and report', async (t) => {
  const { sourceRoot, sha } = makeSourceRoot(t);
  const root = makeRoot(t);
  const r = await generate({ configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot });

  assert.equal(r.ok, true, formatReport(r));
  assert.deepEqual(r.diagnostics.filter((d) => d.level === 'error'), []);
  assert.equal(r.stats.specs, 2);
  assert.equal(r.stats.sections, 3);
  assert.equal(r.stats.rules, 4);
  assert.equal(r.stats.ruleRefs, 1);
  assert.ok(r.stats.references > 0);

  for (const p of [
    'src/content/docs/index.md',
    'src/content/docs/alpha/rules.md',
    'src/generated/astro.json',
    'public/alpha.md',
    'public/beta.md',
    'public/llms.txt',
    'public/llms-full.txt',
    'public/lingodata.sqlite',
  ]) {
    assert.ok(existsSync(join(root, p)), `${p} missing`);
  }
  assert.equal(readFileSync(join(root, 'public/lingodata.sqlite')).subarray(0, 15).toString('latin1'), 'SQLite format 3');
  assert.match(readFileSync(join(root, 'public/llms.txt'), 'utf8'), /https:\/\/example\.test\/alpha\.md/);

  const manifest = JSON.parse(readFileSync(join(root, 'public/manifest.json'), 'utf8'));
  assert.ok(!Number.isNaN(Date.parse(manifest.generatedAt)));
  assert.deepEqual(
    manifest.specs.map((s: { name: string }) => s.name),
    ['alpha', 'beta'],
  );
  const alpha = manifest.specs[0];
  assert.deepEqual(alpha, {
    name: 'alpha',
    version: alpha.version,
    status: alpha.status,
    url: '/alpha/',
    markdown: '/alpha.md',
    repo: 'fixtures/specs',
    path: 'alpha',
    ref: 'main',
    sha,
    mode: 'local',
    dirty: false,
  });
  assert.equal(typeof alpha.version, 'string');

  const missing = r.diagnostics.find((d) => d.code === 'ALPHA_MISSING');
  assert.ok(missing, 'ALPHA_MISSING warning expected');
  assert.equal(missing.level, 'warning');

  const report = JSON.parse(readFileSync(join(root, 'src/generated/report.json'), 'utf8'));
  assert.equal(report.ok, true);
  assert.deepEqual(report.stats, r.stats);
  assert.equal(report.diagnostics.length, r.diagnostics.length);
});

test('generate removes stale generated files and leaves other files alone', async (t) => {
  const { sourceRoot } = makeSourceRoot(t);
  const root = makeRoot(t);
  for (const p of ['public/stale.txt', 'src/content/docs/old/page.md', 'src/generated/old.json', 'src/keep.txt']) {
    mkdirSync(join(root, p, '..'), { recursive: true });
    writeFileSync(join(root, p), 'x');
  }
  const r = await generate({ configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot });
  assert.equal(r.ok, true, formatReport(r));
  assert.equal(existsSync(join(root, 'public/stale.txt')), false);
  assert.equal(existsSync(join(root, 'src/content/docs/old')), false);
  assert.equal(existsSync(join(root, 'src/generated/old.json')), false);
  assert.equal(existsSync(join(root, 'src/keep.txt')), true);
});

test('siteUrl overrides the configured site url', async (t) => {
  const { sourceRoot } = makeSourceRoot(t);
  const root = makeRoot(t);
  const r = await generate({ configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot, siteUrl: 'https://override.test/' });
  assert.equal(r.ok, true, formatReport(r));
  const llms = readFileSync(join(root, 'public/llms.txt'), 'utf8');
  assert.match(llms, /https:\/\/override\.test\/alpha\.md/);
  assert.doesNotMatch(llms, /example\.test/);
  assert.equal(JSON.parse(readFileSync(join(root, 'src/generated/astro.json'), 'utf8')).site, 'https://override.test/');
});

test('an invalid siteUrl is an error and nothing but the report is written', async (t) => {
  const { sourceRoot } = makeSourceRoot(t);
  const root = makeRoot(t);
  const r = await generate({ configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot, siteUrl: 'override.test' });
  assert.equal(r.ok, false);
  assert.ok(r.diagnostics.some((d) => d.level === 'error' && /site URL must be empty or an absolute http\(s\) URL/.test(d.message)), formatReport(r));
  assert.equal(existsSync(join(root, 'public')), false);
});

test('files under static/ are copied to public/ on every run', async (t) => {
  const { sourceRoot } = makeSourceRoot(t);
  const root = makeRoot(t);
  mkdirSync(join(root, 'static/img'), { recursive: true });
  writeFileSync(join(root, 'static/favicon.svg'), '<svg/>');
  writeFileSync(join(root, 'static/img/logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const opts = { configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot };
  assert.equal((await generate(opts)).ok, true);
  assert.equal((await generate(opts)).ok, true);
  assert.equal(readFileSync(join(root, 'public/favicon.svg'), 'utf8'), '<svg/>');
  assert.deepEqual([...readFileSync(join(root, 'public/img/logo.png'))], [0x89, 0x50, 0x4e, 0x47]);
  assert.ok(existsSync(join(root, 'static/favicon.svg')), 'static/ is never cleaned');
});

test('a static file with the path of a generated file is an error', async (t) => {
  const { sourceRoot } = makeSourceRoot(t);
  const root = makeRoot(t);
  mkdirSync(join(root, 'static'), { recursive: true });
  writeFileSync(join(root, 'static/llms.txt'), 'hand-written');
  const r = await generate({ configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot });
  assert.equal(r.ok, false);
  const e = r.diagnostics.find((d) => d.level === 'error');
  assert.equal(e?.file, 'static/llms.txt');
  assert.match(e?.message ?? '', /public\/llms\.txt is generated/);
});

test('a duplicate rule code fails: ok false, only the report is written', async (t) => {
  const { sourceRoot } = makeSourceRoot(t, (repo) => {
    const file = join(repo, 'alpha/sections/02-rules.md');
    writeFileSync(file, readFileSync(file, 'utf8').replace('code: ALPHA_THREE', 'code: ALPHA_TWO'));
  });
  const root = makeRoot(t);
  const r = await generate({ configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot });

  assert.equal(r.ok, false);
  const dup = r.diagnostics.find((d) => d.level === 'error' && /duplicate rule code/.test(d.message));
  assert.ok(dup, formatReport(r));
  assert.equal(dup.code, 'ALPHA_TWO');
  assert.equal(existsSync(join(root, 'public')), false);
  assert.equal(existsSync(join(root, 'src/content/docs')), false);
  const report = JSON.parse(readFileSync(join(root, 'src/generated/report.json'), 'utf8'));
  assert.equal(report.ok, false);
  assert.ok(report.diagnostics.some((d: { message: string }) => /duplicate rule code/.test(d.message)));
});

test('missing local sources and invalid config are reported as errors', async (t) => {
  const root = makeRoot(t);
  const empty = tempDir(t, 'lingodata-gen-empty-');
  const r = await generate({ configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot: empty });
  assert.equal(r.ok, false);
  assert.ok(r.diagnostics.some((d) => d.level === 'error' && /Spec directory not found/.test(d.message)));
  assert.equal(r.stats.specs, 0);

  writeFileSync(join(root, 'bad.yaml'), 'site: 1\n');
  const bad = await generate({ configPath: join(root, 'bad.yaml'), rootDir: root, sourceRoot: empty });
  assert.equal(bad.ok, false);
  assert.match(bad.diagnostics[0]!.message, /Invalid config/);
  assert.ok(existsSync(join(root, 'src/generated/report.json')));
});

test('formatReport lists errors first, groups warnings by kind and ends with stats', () => {
  const text = formatReport({
    ok: false,
    stats: { specs: 1, sections: 2, rules: 3, ruleRefs: 4, references: 5 },
    diagnostics: [
      { level: 'warning', file: 'a.md', line: 3, code: 'X', message: 'unresolved rule reference Alpha `X`: spec alpha has no rule X' },
      { level: 'error', file: 'b.md', line: 1, message: 'frontmatter is missing "title"' },
      { level: 'warning', file: 'c.md', line: 9, message: 'unresolved section reference "section 9": spec alpha has no section 9' },
      { level: 'warning', file: 'd.md', line: 2, code: 'Y', message: 'unresolved rule reference Beta `Y`: spec beta has no rule Y' },
    ],
  });
  const lines = text.split('\n');
  const err = lines.findIndex((l) => l.includes('frontmatter is missing'));
  const w1 = lines.findIndex((l) => l.includes('Alpha `X`'));
  const w2 = lines.findIndex((l) => l.includes('Beta `Y`'));
  const w3 = lines.findIndex((l) => l.includes('section 9'));
  assert.ok(err >= 0 && err < w1 && err < w3);
  assert.equal(w2, w1 + 1, 'warnings of the same kind are listed together');
  assert.ok(lines.some((l) => /unresolved rule reference.*\(2\)/.test(l)));
  assert.equal(lines.at(-1), '1 specs, 2 sections, 3 rules, 4 rule-refs, 5 references');
});

test('cli generate exits 0 and prints stats; check-links exits 1 on a broken link', (t) => {
  const { sourceRoot } = makeSourceRoot(t);
  const root = makeRoot(t);
  const cli = resolve('src/generator/cli.ts');
  const gen = spawnSync(process.execPath, [cli, 'generate', '--root', root, '--source-root', sourceRoot], { encoding: 'utf8' });
  assert.equal(gen.status, 0, gen.stdout + gen.stderr);
  assert.match(gen.stdout, /2 specs, 3 sections, 4 rules, 1 rule-refs, \d+ references/);

  const dist = join(root, 'dist');
  mkdirSync(join(dist, 'a'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<a href="a/">ok</a><a href="b/">bad</a>');
  writeFileSync(join(dist, 'a/index.html'), '<p>a</p>');
  const check = spawnSync(process.execPath, [cli, 'check-links', dist], { encoding: 'utf8' });
  assert.equal(check.status, 1, check.stdout + check.stderr);
  assert.match(check.stdout, /index\.html: b\/ \(/);
  assert.match(check.stdout, /1 broken link/);

  const bad = spawnSync(process.execPath, [cli, 'nope'], { encoding: 'utf8' });
  assert.notEqual(bad.status, 0);
});
