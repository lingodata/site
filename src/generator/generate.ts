import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { checkSiteUrl, ConfigError, loadConfig } from './config.ts';
import { Diagnostics, formatDiagnostic } from './diagnostics.ts';
import { parseSpec } from './parse.ts';
import { specUrlPath } from './hrefs.ts';
import { plainSpecUrl, renderPlainOutputs } from './render-plain.ts';
import { HOME_TEMPLATE, renderSitePages, type HomeTemplate } from './render-site.ts';
import { renderSqliteOutput } from './render-sqlite.ts';
import { buildIndex } from './site-index.ts';
import { resolveSources } from './sources.ts';
import { validateSpecs } from './validate.ts';
import type { Config, Diagnostic, GeneratedFile, Model, ParsedSpec, ReferenceRow } from './types.ts';

export interface GenerateOptions {
  configPath: string;
  /** Site repo root: every generated path is written under it. */
  rootDir: string;
  /** Local checkouts root (`<sourceRoot>/<repo>`); remote sparse clones when absent. */
  sourceRoot?: string;
  /** Remote clone cache; defaults to `<rootDir>/.cache/sources`. */
  cacheDir?: string;
  /** Overrides `site.url` of the config. */
  siteUrl?: string;
}

export interface GenerateStats {
  specs: number;
  sections: number;
  rules: number;
  ruleRefs: number;
  references: number;
}

export interface GenerateResult {
  diagnostics: Diagnostic[];
  ok: boolean;
  stats: GenerateStats;
}

/**
 * Generated directories, removed before each successful run. `public/` is fully generated (git-ignored): hand-written
 * static files (the favicon) live in `static/` and are copied into it.
 */
const GENERATED_DIRS = ['src/content/docs', 'src/generated', 'public'];
const STATIC_DIR = 'static';
const REPORT = 'src/generated/report.json';
const MANIFEST = 'public/manifest.json';

function statsOf(specs: ParsedSpec[], references: ReferenceRow[]): GenerateStats {
  const sections = specs.flatMap((s) => s.sections);
  return {
    specs: specs.length,
    sections: sections.length,
    rules: sections.reduce((n, s) => n + s.rules.length, 0),
    ruleRefs: sections.reduce((n, s) => n + s.ruleRefs.length, 0),
    references: references.length,
  };
}

/** Absolute path of a generated file; throws when it would land outside the root dir. */
function targetPath(rootDir: string, file: GeneratedFile): string {
  const path = resolve(rootDir, file.path);
  const rel = relative(rootDir, path);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`generated path escapes the root dir: ${file.path}`);
  return path;
}

function writeAt(path: string, content: GeneratedFile['content']): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function manifest(model: Model, generatedAt: string): GeneratedFile {
  const content = {
    generatedAt,
    specs: model.specs.map((s) => ({
      name: s.name,
      version: s.meta.version,
      status: s.meta.status,
      url: `${specUrlPath(model.config, s.name)}/`,
      markdown: plainSpecUrl(model, s.name),
      repo: s.source.repo,
      path: s.source.path,
      ref: s.source.ref,
      sha: s.source.sha,
      mode: s.source.mode,
      dirty: s.source.dirty,
    })),
  };
  return { path: MANIFEST, content: `${JSON.stringify(content, null, 2)}\n` };
}

/** Every file under `static/`, as a file of `public/` with the same relative path. */
function staticFiles(rootDir: string): { source: string; file: GeneratedFile }[] {
  const dir = join(rootDir, STATIC_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => relative(dir, join(e.parentPath, e.name)).split('\\').join('/'))
    .sort()
    .map((rel) => ({ source: `${STATIC_DIR}/${rel}`, file: { path: `public/${rel}`, content: readFileSync(join(dir, rel)) } }));
}

/** Static files added to the generated ones; a static file that would overwrite a generated one is an error. */
function withStatic(rootDir: string, files: GeneratedFile[], d: Diagnostics): GeneratedFile[] {
  const generated = new Set(files.map((f) => f.path));
  const out = [...files];
  for (const s of staticFiles(rootDir)) {
    if (generated.has(s.file.path)) d.error({ file: s.source, message: `${s.file.path} is generated; remove or rename ${s.source}` });
    else out.push(s.file);
  }
  return out;
}

/**
 * Runs the whole pipeline: config, sources, parse, validate, index, site pages, plain outputs, SQLite. Stops at the
 * first stage that reports an error; then only `src/generated/report.json` is written. On success the generated
 * dirs are cleaned and rewritten, with `public/manifest.json`, the files of `static/` and the report.
 */
export async function generate(opts: GenerateOptions): Promise<GenerateResult> {
  const rootDir = resolve(opts.rootDir);
  const d = new Diagnostics();
  let specs: ParsedSpec[] = [];
  let references: ReferenceRow[] = [];

  const finish = (files: GeneratedFile[] | undefined): GenerateResult => {
    const ok = files !== undefined && !d.hasErrors();
    const result: GenerateResult = { diagnostics: d.list(), ok, stats: statsOf(specs, references) };
    if (ok) {
      // Resolve every path before touching the disk, so a bad path never leaves half-cleaned outputs.
      const targets = files.map((f) => ({ path: targetPath(rootDir, f), content: f.content }));
      for (const dir of GENERATED_DIRS) rmSync(join(rootDir, dir), { recursive: true, force: true });
      for (const t of targets) writeAt(t.path, t.content);
    }
    writeAt(join(rootDir, REPORT), `${JSON.stringify(result, null, 2)}\n`);
    return result;
  };

  let config: Config;
  try {
    config = loadConfig(opts.configPath);
  } catch (e) {
    if (!(e instanceof ConfigError)) throw e;
    d.error({ file: opts.configPath, message: e.message });
    return finish(undefined);
  }
  if (opts.siteUrl !== undefined) {
    const problem = checkSiteUrl(opts.siteUrl);
    if (problem) {
      d.error({ file: opts.configPath, message: `site URL ${problem} (from --site-url or LINGODATA_SITE_URL)` });
      return finish(undefined);
    }
    config = { ...config, site: { ...config.site, url: opts.siteUrl } };
  }

  const sources = resolveSources(config, { sourceRoot: opts.sourceRoot, cacheDir: opts.cacheDir ?? join(rootDir, '.cache/sources') }, d);
  if (d.hasErrors()) return finish(undefined);

  specs = sources.map((s) => parseSpec(s, d)).filter((s): s is ParsedSpec => s !== undefined);
  validateSpecs(specs, config, d);
  if (d.hasErrors()) return finish(undefined);

  const model: Model = { config, specs, index: buildIndex(specs, config), d };
  const homePath = join(rootDir, HOME_TEMPLATE);
  const home: HomeTemplate | undefined = existsSync(homePath) ? { file: HOME_TEMPLATE, content: readFileSync(homePath, 'utf8') } : undefined;
  const site = renderSitePages(model, home);
  references = site.references;
  if (d.hasErrors()) return finish(undefined);

  const generatedAt = new Date().toISOString();
  const generated = [...site.files, ...renderPlainOutputs(model), await renderSqliteOutput(model, references, generatedAt), manifest(model, generatedAt)];
  const files = withStatic(rootDir, generated, d);
  return finish(d.hasErrors() ? undefined : files);
}

/** First words of a warning message, up to the first quote, colon or parenthesis: the warning's kind. */
export function warningKind(message: string): string {
  const head = message.split(/[:"`(]/)[0]!.trim();
  return head.split(/\s+/).slice(0, 3).join(' ') || 'other';
}

/** Human-readable report: errors, then warnings grouped by kind, then one stats line. */
export function formatReport(r: GenerateResult): string {
  const lines: string[] = [];
  const errors = r.diagnostics.filter((d) => d.level === 'error');
  const warnings = r.diagnostics.filter((d) => d.level === 'warning');
  if (errors.length > 0) {
    lines.push(`${errors.length} error(s):`);
    for (const e of errors) lines.push(`  ${formatDiagnostic(e)}`);
  }
  if (warnings.length > 0) {
    const groups = new Map<string, Diagnostic[]>();
    for (const w of warnings) {
      const k = warningKind(w.message);
      groups.set(k, [...(groups.get(k) ?? []), w]);
    }
    lines.push(`${warnings.length} warning(s):`);
    for (const [kind, list] of groups) {
      lines.push(`  ${kind} (${list.length}):`);
      for (const w of list) lines.push(`    ${formatDiagnostic(w)}`);
    }
  }
  const s = r.stats;
  lines.push(`${s.specs} specs, ${s.sections} sections, ${s.rules} rules, ${s.ruleRefs} rule-refs, ${s.references} references`);
  return lines.join('\n');
}
