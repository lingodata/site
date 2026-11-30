import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Diagnostics } from './diagnostics.ts';
import type { Config, SpecConfig, SpecSource } from './types.ts';

export interface SourceOptions {
  /** Directory holding local checkouts (`<sourceRoot>/<repo>`); when set, working trees are read instead of cloning. */
  sourceRoot?: string;
  /** Directory of the remote clone cache (`<cacheDir>/<cacheKey(repo)>/<sha>`). */
  cacheDir: string;
}

const OK_MARKER = '.lingodata-ok';
const CONFIG_FILE = 'specs.config.yaml';

class GitError extends Error {}

/** Runs git without a shell and without credential prompts; throws GitError with the first stderr line. */
function git(args: string[], cwd?: string): string {
  const r = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
  if (r.error) throw new GitError(r.error.message);
  if (r.status !== 0) {
    const first = r.stderr.split('\n').find((l) => l.trim() !== '');
    throw new GitError(first?.trim() ?? `git ${args[0]} exited with status ${r.status}`);
  }
  return r.stdout;
}

/** `HOME` first, as Node's `homedir()` does on POSIX; Bun's `homedir()` ignores a `HOME` changed at run time. */
function home(): string {
  return process.env.HOME || homedir();
}

function expandHome(p: string): string {
  if (p === '~') return home();
  if (p.startsWith('~/')) return join(home(), p.slice(2));
  return p;
}

function repoUrl(spec: SpecConfig, gitBase: string): string {
  return spec.repo.includes(':') || spec.repo.startsWith('/') ? spec.repo : `${gitBase}${spec.repo}.git`;
}

/** `git clone --depth` is ignored for plain paths; `file://` makes a local origin behave like a remote one. */
function cloneUrl(url: string): string {
  return url.startsWith('/') ? `file://${url}` : url;
}

/** Commit of `ref` on the remote: peeled annotated tag, then lightweight tag, then branch. */
function remoteSha(url: string, ref: string): string {
  const out = git(['ls-remote', url, `refs/tags/${ref}^{}`, `refs/tags/${ref}`, `refs/heads/${ref}`]);
  const shas = new Map<string, string>();
  for (const line of out.split('\n')) {
    const [sha, name] = line.split('\t');
    if (sha && name) shas.set(name, sha);
  }
  const sha = shas.get(`refs/tags/${ref}^{}`) ?? shas.get(`refs/tags/${ref}`) ?? shas.get(`refs/heads/${ref}`);
  if (!sha) throw new GitError(`ref ${ref} not found`);
  return sha;
}

function localSource(spec: SpecConfig, sourceRoot: string, d: Diagnostics): SpecSource | undefined {
  const repoDir = resolve(expandHome(sourceRoot), spec.repo);
  const dir = resolve(repoDir, spec.path);
  if (!existsSync(dir)) {
    d.error({ file: `${spec.repo}/${spec.path}`, message: `Spec directory not found: ${dir} (spec ${spec.name}, --source-root ${sourceRoot}).` });
    return undefined;
  }
  try {
    const sha = git(['-C', repoDir, 'rev-parse', 'HEAD']).trim();
    const dirty = git(['-C', repoDir, 'status', '--porcelain', '--', spec.path]).trim() !== '';
    return { name: spec.name, repo: spec.repo, path: spec.path, ref: spec.ref, dir, sha, mode: 'local', dirty };
  } catch (e) {
    d.error({ file: `${spec.repo}/${spec.path}`, message: `Cannot read git state of ${repoDir} (spec ${spec.name}): ${(e as Error).message}` });
    return undefined;
  }
}

/** One directory name for a repo (`lingodata/crud` becomes `lingodata_crud`). */
export function cacheKey(repo: string): string {
  return repo.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
}

/** Paths listed in a cache marker (first line: sha; then one path per line), or undefined without a marker. */
function markerPaths(clone: string): string[] | undefined {
  const marker = join(clone, OK_MARKER);
  if (!existsSync(marker)) return undefined;
  return readFileSync(marker, 'utf8').split('\n').slice(1).filter((l) => l !== '');
}

/**
 * Sparse clone of `url` at `sha` with `paths` checked out, cached in `<repoCache>/<sha>`. A cached clone is reused
 * when its marker lists every path; otherwise it is cloned again with these paths.
 */
function sparseClone(url: string, ref: string, sha: string, paths: string[], repoCache: string): string {
  const final = join(repoCache, sha);
  const cached = markerPaths(final);
  if (cached && paths.every((p) => cached.includes(p))) return final;

  mkdirSync(repoCache, { recursive: true });
  const tmp = join(mkdtempSync(join(repoCache, '.tmp-')), 'clone');
  try {
    git(['clone', '--filter=blob:none', '--depth', '1', '--no-checkout', '--branch', ref, cloneUrl(url), tmp]);
    git(['-C', tmp, 'sparse-checkout', 'set', '--no-cone', ...paths.map((p) => `/${p}/`)]);
    git(['-C', tmp, 'checkout']);
    const head = git(['-C', tmp, 'rev-parse', 'HEAD']).trim();
    if (head !== sha) throw new GitError(`ref ${ref} moved during clone (expected ${sha}, got ${head})`);
    writeFileSync(join(tmp, OK_MARKER), `${[sha, ...paths].join('\n')}\n`);
    rmSync(final, { recursive: true, force: true });
    renameSync(tmp, final);
  } finally {
    rmSync(join(tmp, '..'), { recursive: true, force: true });
  }
  return final;
}

function fetchError(specs: SpecConfig[], url: string, ref: string, reason: string): Parameters<Diagnostics['error']>[0] {
  return {
    file: CONFIG_FILE,
    message:
      `Cannot fetch ${specs.map((s) => s.name).join(', ')} from ${url} (ref ${ref}): ${reason}. ` +
      'Check git authentication (gh auth setup-git or SSH keys), or build from local checkouts with --source-root <dir> (for example --source-root ~/repos).',
  };
}

/** Groups items by a key, keeping the order of first appearance. */
function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()];
}

/**
 * Remote mode: one `ls-remote` per repo and ref, then one sparse clone per repo and commit holding the paths of all
 * its specs. A repo that cannot be fetched gives one error naming its specs; a missing path is an error of its spec.
 */
function remoteSources(specs: SpecConfig[], gitBase: string, cacheDir: string, d: Diagnostics): Map<string, SpecSource> {
  const out = new Map<string, SpecSource>();
  const resolved: { spec: SpecConfig; url: string; sha: string }[] = [];
  for (const group of groupBy(specs, (s) => `${repoUrl(s, gitBase)}\n${s.ref}`)) {
    const url = repoUrl(group[0]!, gitBase);
    try {
      const sha = remoteSha(url, group[0]!.ref);
      for (const spec of group) resolved.push({ spec, url, sha });
    } catch (e) {
      d.error(fetchError(group, url, group[0]!.ref, (e as Error).message));
    }
  }
  for (const group of groupBy(resolved, (r) => `${r.url}\n${r.sha}`)) {
    const { url, sha, spec: first } = group[0]!;
    const paths = [...new Set(group.map((r) => r.spec.path))];
    let clone: string;
    try {
      clone = sparseClone(url, first.ref, sha, paths, resolve(cacheDir, cacheKey(first.repo)));
    } catch (e) {
      d.error(fetchError(group.map((r) => r.spec), url, first.ref, (e as Error).message));
      continue;
    }
    for (const { spec } of group) {
      const dir = join(clone, spec.path);
      if (!existsSync(dir)) {
        d.error(fetchError([spec], url, spec.ref, `path ${spec.path} not found in ${spec.ref}`));
        continue;
      }
      out.set(spec.name, { name: spec.name, repo: spec.repo, path: spec.path, ref: spec.ref, dir, sha, mode: 'remote', dirty: false });
    }
  }
  return out;
}

/**
 * Resolves every configured spec to a directory on disk, in config order. Local mode reads `<sourceRoot>/<repo>`;
 * remote mode makes sparse clones cached by repo and commit. Specs that fail are reported as error diagnostics and
 * left out of the result.
 */
export function resolveSources(config: Config, opts: SourceOptions, d: Diagnostics): SpecSource[] {
  if (opts.sourceRoot !== undefined) {
    const sourceRoot = opts.sourceRoot;
    return config.specs.map((spec) => localSource(spec, sourceRoot, d)).filter((s): s is SpecSource => s !== undefined);
  }
  const remote = remoteSources(config.specs, config.gitBase, opts.cacheDir, d);
  return config.specs.map((spec) => remote.get(spec.name)).filter((s): s is SpecSource => s !== undefined);
}
