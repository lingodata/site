// End-to-end run of the generator against the real spec checkouts in ~/repos (local mode).
// Skipped when the checkouts are not present on this machine.
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { formatReport, generate } from '../../src/generator/generate.ts';
import { loadConfig } from '../../src/generator/config.ts';

// LINGODATA_SOURCE_ROOT points the test at other checkouts (for example spec worktrees not yet merged).
const SOURCE_ROOT = process.env.LINGODATA_SOURCE_ROOT || join(homedir(), 'repos');
// The repos named in specs.config.yaml, so the test follows repo moves (ECSON and UnQuery now live in lingodata/).
const REPOS = [...new Set(loadConfig(resolve('specs.config.yaml')).specs.map((s) => join(SOURCE_ROOT, s.repo)))];
const missing = REPOS.filter((r) => !existsSync(r));

function makeRoot(t: TestContext): string {
  const root = mkdtempSync(join(tmpdir(), 'lingodata-e2e-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  copyFileSync(resolve('specs.config.yaml'), join(root, 'specs.config.yaml'));
  mkdirSync(join(root, 'src/home'), { recursive: true });
  copyFileSync(resolve('src/home/index.mdx'), join(root, 'src/home/index.mdx'));
  return root;
}

/**
 * Rule and rule-ref fences of the configured specs, counted with a plain line scan of the section files, independent
 * of the generator's Markdown parser: the generator must find exactly these.
 */
function sourceCounts(): { specs: number; rules: number; ruleRefs: number } {
  const config = loadConfig(resolve('specs.config.yaml'));
  let rules = 0;
  let ruleRefs = 0;
  for (const s of config.specs) {
    const dir = join(SOURCE_ROOT, s.repo, s.path, 'sections');
    for (const f of readdirSync(dir).filter((x) => /^\d+-.+\.md$/.test(x))) {
      for (const line of readFileSync(join(dir, f), 'utf8').split('\n')) {
        if (/^\s*```yaml rule\s*$/.test(line)) rules++;
        else if (/^\s*```yaml rule-ref\s*$/.test(line)) ruleRefs++;
      }
    }
  }
  return { specs: config.specs.length, rules, ruleRefs };
}

function hasBun(): boolean {
  const r = spawnSync('bun', ['--version'], { encoding: 'utf8' });
  return r.status === 0;
}

test('real specs generate without errors', async (t) => {
  if (missing.length > 0) {
    t.skip(`local spec checkouts not found: ${missing.join(', ')}`);
    return;
  }
  const root = makeRoot(t);
  const r = await generate({ configPath: join(root, 'specs.config.yaml'), rootDir: root, sourceRoot: SOURCE_ROOT });
  assert.equal(r.ok, true, formatReport(r));
  assert.equal(r.diagnostics.filter((d) => d.level === 'error').length, 0);
  // Every home example is still in its spec.
  assert.deepEqual(r.diagnostics.filter((d) => d.message.startsWith('home example')), []);
  const expected = sourceCounts();
  assert.equal(expected.specs, loadConfig(resolve('specs.config.yaml')).specs.length);
  assert.ok(expected.rules > 0 && expected.ruleRefs > 0, JSON.stringify(expected));
  assert.equal(r.stats.specs, expected.specs);
  assert.equal(r.stats.rules, expected.rules);
  assert.equal(r.stats.ruleRefs, expected.ruleRefs);

  const manifest = JSON.parse(readFileSync(join(root, 'public/manifest.json'), 'utf8'));
  assert.equal(manifest.specs.length, expected.specs);
  assert.ok(manifest.specs.every((s: { mode: string; sha: string }) => s.mode === 'local' && /^[0-9a-f]{40}$/.test(s.sha)));
  for (const p of ['public/llms.txt', 'public/llms-full.txt', 'public/lingodata.sqlite', 'src/content/docs/index.mdx', 'src/generated/specs.json']) {
    assert.ok(existsSync(join(root, p)), `${p} missing`);
  }
  // The CRUD API specs live under /crud (urlPrefix of their nav topic); the others keep /<spec>.
  const crud = ['base', 'async', 'metadata', 'relationships', 'schema', 'views', 'http', 'mcp'];
  for (const s of manifest.specs as { name: string; url: string; markdown: string }[]) {
    const url = crud.includes(s.name) ? `/crud/${s.name}/` : `/${s.name}/`;
    assert.deepEqual([s.url, s.markdown], [url, `${url.slice(0, -1)}.md`], s.name);
    assert.ok(existsSync(join(root, 'public', s.markdown)), `${s.markdown} missing`);
    assert.ok(existsSync(join(root, 'src/content/docs', url)), `pages of ${s.name} missing`);
  }
  for (const name of crud) assert.ok(existsSync(join(root, 'public', name, 'index.html')), `redirect page /${name}/ missing`);
});

test('the CLI also runs under bun', (t) => {
  if (missing.length > 0) {
    t.skip(`local spec checkouts not found: ${missing.join(', ')}`);
    return;
  }
  if (!hasBun()) {
    t.skip('bun not found on PATH');
    return;
  }
  const root = makeRoot(t);
  const r = spawnSync('bun', [resolve('src/generator/cli.ts'), 'generate', '--root', root], {
    encoding: 'utf8',
    env: { ...process.env, LINGODATA_SOURCE_ROOT: SOURCE_ROOT },
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const { specs, rules, ruleRefs } = sourceCounts();
  assert.match(r.stdout, new RegExp(`${specs} specs, \\d+ sections, ${rules} rules, ${ruleRefs} rule-refs, \\d+ references`));
  assert.doesNotMatch(r.stdout + r.stderr, /error\(s\):/);
  assert.ok(existsSync(join(root, 'public/lingodata.sqlite')));
});
