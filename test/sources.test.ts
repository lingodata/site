import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cacheKey, resolveSources } from '../src/generator/sources.ts';
import { Diagnostics } from '../src/generator/diagnostics.ts';
import type { Config } from '../src/generator/types.ts';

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

/** Temp git repo: `specs/alpha` and `specs/beta` (from the fixtures) and an unrelated `other/` dir. */
function makeRepo(t: TestContext): string {
  const repo = tempDir(t, 'lingodata-src-');
  git(repo, 'init', '-q', '-b', 'main');
  mkdirSync(join(repo, 'specs'));
  cpSync('test/fixtures/specs/alpha', join(repo, 'specs/alpha'), { recursive: true });
  cpSync('test/fixtures/specs/beta', join(repo, 'specs/beta'), { recursive: true });
  mkdirSync(join(repo, 'other'));
  writeFileSync(join(repo, 'other/file.txt'), 'unrelated\n');
  git(repo, 'add', '-A');
  git(repo, 'commit', '-q', '-m', 'init');
  return repo;
}

function makeConfig(repo: string, ref = 'main'): Config {
  return {
    site: { title: 'T', description: 'D', url: '' },
    nav: [],
    specs: [{ name: 'alpha', refName: 'Alpha', repo, path: 'specs/alpha', ref }],
    legacyLinks: [],
    gitBase: 'https://example.invalid/',
    baseSpec: 'alpha',
  };
}

/** Config with alpha and beta from the same repo; beta at `betaRef` (default: the same ref). */
function makeConfig2(repo: string, betaRef = 'main'): Config {
  const config = makeConfig(repo);
  config.specs.push({ name: 'beta', refName: 'Beta', repo, path: 'specs/beta', ref: betaRef });
  return config;
}

test('local mode returns sha, dir and a clean working tree', (t) => {
  const repo = makeRepo(t);
  const root = tempDir(t, 'lingodata-root-');
  cpSync(repo, join(root, 'o/r'), { recursive: true });
  const d = new Diagnostics();
  const config = makeConfig('o/r');
  const [s] = resolveSources(config, { sourceRoot: root, cacheDir: join(root, '.cache') }, d);
  assert.deepEqual(d.list(), []);
  assert.equal(s.mode, 'local');
  assert.equal(s.dirty, false);
  assert.equal(s.sha, git(join(root, 'o/r'), 'rev-parse', 'HEAD'));
  assert.equal(s.dir, join(root, 'o/r/specs/alpha'));
  assert.equal(s.ref, 'main');
  assert.equal(s.name, 'alpha');
  assert.equal(s.repo, 'o/r');
  assert.equal(s.path, 'specs/alpha');
});

test('local mode marks the source dirty after an edit or a new file, but not for changes elsewhere', (t) => {
  const repo = makeRepo(t);
  const root = tempDir(t, 'lingodata-root-');
  cpSync(repo, join(root, 'o/r'), { recursive: true });
  const config = makeConfig('o/r');
  const opts = { sourceRoot: root, cacheDir: join(root, '.cache') };

  writeFileSync(join(root, 'o/r/other/file.txt'), 'changed\n');
  assert.equal(resolveSources(config, opts, new Diagnostics())[0].dirty, false);

  writeFileSync(join(root, 'o/r/specs/alpha/spec.yaml'), '# edited\n', { flag: 'a' });
  assert.equal(resolveSources(config, opts, new Diagnostics())[0].dirty, true);

  git(join(root, 'o/r'), 'checkout', '--', 'specs/alpha/spec.yaml');
  writeFileSync(join(root, 'o/r/specs/alpha/new.md'), 'x\n');
  assert.equal(resolveSources(config, opts, new Diagnostics())[0].dirty, true);
});

test('local mode expands a leading ~ in sourceRoot', (t) => {
  const repo = makeRepo(t);
  const home = tempDir(t, 'lingodata-home-');
  cpSync(repo, join(home, 'o/r'), { recursive: true });
  const saved = process.env.HOME;
  process.env.HOME = home;
  t.after(() => {
    process.env.HOME = saved;
  });
  const d = new Diagnostics();
  const [s] = resolveSources(makeConfig('o/r'), { sourceRoot: '~', cacheDir: join(home, '.cache') }, d);
  assert.deepEqual(d.list(), []);
  assert.equal(s.dir, join(home, 'o/r/specs/alpha'));
});

test('local mode reports a missing directory as an error naming the path', (t) => {
  const root = tempDir(t, 'lingodata-root-');
  const d = new Diagnostics();
  const out = resolveSources(makeConfig('o/missing'), { sourceRoot: root, cacheDir: join(root, '.cache') }, d);
  assert.deepEqual(out, []);
  const [e] = d.list();
  assert.equal(e.level, 'error');
  assert.ok(e.message.includes(join(root, 'o/missing/specs/alpha')), e.message);
});

test('cacheKey turns a repo into one directory name', () => {
  assert.equal(cacheKey('lingodata/crud'), 'lingodata_crud');
  assert.equal(cacheKey('/tmp/x y/repo'), 'tmp_x_y_repo');
  assert.equal(cacheKey('git@github.com:o/r.git'), 'git_github.com_o_r.git');
});

test('remote mode sparse clones only the spec path and reports mode remote', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const d = new Diagnostics();
  const [s] = resolveSources(makeConfig(repo), { cacheDir: cache }, d);
  assert.deepEqual(d.list(), []);
  const sha = git(repo, 'rev-parse', 'HEAD');
  const clone = join(cache, cacheKey(repo), sha);
  assert.equal(s.mode, 'remote');
  assert.equal(s.dirty, false);
  assert.equal(s.sha, sha);
  assert.equal(s.dir, join(clone, 'specs/alpha'));
  assert.ok(existsSync(join(s.dir, 'spec.yaml')));
  assert.ok(!existsSync(join(clone, 'other')));
  assert.ok(!existsSync(join(clone, 'specs/beta')));
  assert.deepEqual(readdirSync(cache), [cacheKey(repo)]);
  assert.deepEqual(readdirSync(join(cache, cacheKey(repo))), [sha]);
});

test('specs of the same repo and ref share one sparse clone with all their paths', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const d = new Diagnostics();
  const [a, b] = resolveSources(makeConfig2(repo), { cacheDir: cache }, d);
  assert.deepEqual(d.list(), []);
  const clone = join(cache, cacheKey(repo), git(repo, 'rev-parse', 'HEAD'));
  assert.deepEqual([a.name, b.name], ['alpha', 'beta']);
  assert.equal(a.dir, join(clone, 'specs/alpha'));
  assert.equal(b.dir, join(clone, 'specs/beta'));
  assert.ok(existsSync(join(b.dir, 'spec.yaml')));
  assert.ok(!existsSync(join(clone, 'other')));
  assert.deepEqual(readdirSync(join(cache, cacheKey(repo))), [a.sha]);
});

test('two refs of the same repo at the same commit share the clone; at different commits they do not', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  git(repo, 'tag', 'v1');
  const [a, b] = resolveSources(makeConfig2(repo, 'v1'), { cacheDir: cache }, new Diagnostics());
  assert.equal(join(a.dir, '..', '..'), join(b.dir, '..', '..'));
  writeFileSync(join(repo, 'specs/alpha/spec.yaml'), '# later\n', { flag: 'a' });
  git(repo, 'commit', '-q', '-am', 'later');
  const d = new Diagnostics();
  const [a2, b2] = resolveSources(makeConfig2(repo, 'v1'), { cacheDir: cache }, d);
  assert.deepEqual(d.list(), []);
  assert.notEqual(a2.sha, b2.sha);
  assert.equal(b2.sha, a.sha);
  assert.equal(b2.dir, b.dir);
  assert.deepEqual(readdirSync(join(cache, cacheKey(repo))).sort(), [a.sha, a2.sha].sort());
});

test('a cache entry is re-cloned when a configured spec adds a path it lacks', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const [first] = resolveSources(makeConfig(repo), { cacheDir: cache }, new Diagnostics());
  assert.ok(!existsSync(join(first.dir, '..', 'beta')));
  const d = new Diagnostics();
  const [a, b] = resolveSources(makeConfig2(repo), { cacheDir: cache }, d);
  assert.deepEqual(d.list(), []);
  assert.equal(a.dir, first.dir);
  assert.ok(existsSync(join(b.dir, 'spec.yaml')));
});

test('remote mode reuses a complete cache entry', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const config = makeConfig(repo);
  const [first] = resolveSources(config, { cacheDir: cache }, new Diagnostics());
  const marker = join(cache, cacheKey(repo), first.sha, '.lingodata-ok');
  const before = statSync(marker).mtimeMs;
  const d = new Diagnostics();
  const [second] = resolveSources(config, { cacheDir: cache }, d);
  assert.deepEqual(d.list(), []);
  assert.equal(second.dir, first.dir);
  assert.equal(statSync(marker).mtimeMs, before);
});

test('remote mode re-clones when the cache entry has no marker', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const config = makeConfig(repo);
  const [first] = resolveSources(config, { cacheDir: cache }, new Diagnostics());
  rmSync(join(cache, cacheKey(repo), first.sha, '.lingodata-ok'));
  const d = new Diagnostics();
  const [second] = resolveSources(config, { cacheDir: cache }, d);
  assert.deepEqual(d.list(), []);
  assert.ok(existsSync(join(cache, cacheKey(repo), first.sha, '.lingodata-ok')));
  assert.equal(second.dir, first.dir);
});

test('a new commit gives a new sha and a new cache dir', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const config = makeConfig(repo);
  const [first] = resolveSources(config, { cacheDir: cache }, new Diagnostics());
  writeFileSync(join(repo, 'specs/alpha/spec.yaml'), '# more\n', { flag: 'a' });
  git(repo, 'commit', '-q', '-am', 'second');
  const [second] = resolveSources(config, { cacheDir: cache }, new Diagnostics());
  assert.notEqual(second.sha, first.sha);
  assert.notEqual(second.dir, first.dir);
  assert.equal(second.sha, git(repo, 'rev-parse', 'HEAD'));
  assert.deepEqual(readdirSync(join(cache, cacheKey(repo))).sort(), [first.sha, second.sha].sort());
});

test('remote mode resolves a tag, preferring the peeled commit of an annotated tag', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const tagged = git(repo, 'rev-parse', 'HEAD');
  git(repo, 'tag', '-a', 'v1', '-m', 'v1');
  writeFileSync(join(repo, 'specs/alpha/spec.yaml'), '# later\n', { flag: 'a' });
  git(repo, 'commit', '-q', '-am', 'later');
  const d = new Diagnostics();
  const [s] = resolveSources(makeConfig(repo, 'v1'), { cacheDir: cache }, d);
  assert.deepEqual(d.list(), []);
  assert.equal(s.sha, tagged);
  assert.ok(existsSync(join(s.dir, 'spec.yaml')));
});

test('an unreachable repo is an error mentioning --source-root and leaves no cache debris', (t) => {
  const cache = tempDir(t, 'lingodata-cache-');
  const d = new Diagnostics();
  const out = resolveSources(makeConfig('/nonexistent/repo'), { cacheDir: cache }, d);
  assert.deepEqual(out, []);
  const [e] = d.list();
  assert.equal(e.level, 'error');
  assert.ok(e.message.startsWith('Cannot fetch alpha from /nonexistent/repo (ref main): '), e.message);
  assert.ok(e.message.includes('--source-root'), e.message);
  assert.deepEqual(readdirSync(cache), []);
});

test('an unknown ref is an error and the temp clone is not left behind', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const d = new Diagnostics();
  const out = resolveSources(makeConfig(repo, 'nope'), { cacheDir: cache }, d);
  assert.deepEqual(out, []);
  assert.equal(d.list().length, 1);
  assert.ok(d.list()[0].message.includes('--source-root'));
  assert.deepEqual(existsSync(join(cache, cacheKey(repo))) ? readdirSync(join(cache, cacheKey(repo))) : [], []);
});

test('an unreachable repo gives one error naming all its specs', (t) => {
  const cache = tempDir(t, 'lingodata-cache-');
  const d = new Diagnostics();
  assert.deepEqual(resolveSources(makeConfig2('/nonexistent/repo'), { cacheDir: cache }, d), []);
  assert.equal(d.list().length, 1);
  assert.ok(d.list()[0].message.startsWith('Cannot fetch alpha, beta from /nonexistent/repo (ref main): '), d.list()[0].message);
});

test('a path missing in the cloned repo is an error for that spec only', (t) => {
  const repo = makeRepo(t);
  const cache = tempDir(t, 'lingodata-cache-');
  const config = makeConfig2(repo);
  config.specs[0].path = 'specs/missing';
  const d = new Diagnostics();
  const out = resolveSources(config, { cacheDir: cache }, d);
  assert.deepEqual(out.map((s) => s.name), ['beta']);
  assert.equal(d.list().length, 1);
  assert.equal(d.list()[0].level, 'error');
  assert.match(d.list()[0].message, /^Cannot fetch alpha from .* path specs\/missing not found in main/);
});
