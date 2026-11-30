import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { movedSpecs, prefixedGroups, specUrlPath } from './hrefs.ts';
import type { Config, NavGroup, SpecConfig } from './types.ts';

export class ConfigError extends Error {
  override name = 'ConfigError';
}

const DEFAULT_GIT_BASE = 'https://github.com/';
const DEFAULT_BASE_SPEC = 'base';
/** `urlPrefix`: one or more lowercase URL path segments, without leading or trailing slash (`crud`, `api/v1`). */
const URL_PREFIX = /^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*$/;

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(problems: string[], obj: Obj, key: string, where: string, allowEmpty = false): string {
  const v = obj[key];
  if (typeof v !== 'string' || (!allowEmpty && v.trim() === '')) {
    problems.push(`${where}: "${key}" must be ${allowEmpty ? 'a string' : 'a non-empty string'}`);
    return '';
  }
  return v;
}

/** Problem with a site URL, or undefined when it is empty or an absolute http(s) URL. */
export function checkSiteUrl(url: string): string | undefined {
  if (url === '') return undefined;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `must be empty or an absolute http(s) URL (got "${url}")`;
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? undefined : `must be empty or an absolute http(s) URL (got "${url}")`;
}

function specsIn(g: NavGroup): string[] {
  return [...(g.specs ?? []), ...(g.groups ?? []).flatMap(specsIn)];
}

function parseNav(problems: string[], raw: unknown, where: string, used: string[]): NavGroup[] {
  if (!Array.isArray(raw)) {
    problems.push(`${where} must be a list`);
    return [];
  }
  return raw.map((item, i): NavGroup => {
    const at = `${where}[${i}]`;
    if (!isObj(item)) {
      problems.push(`${at} must be a mapping`);
      return { label: '' };
    }
    const group: NavGroup = { label: str(problems, item, 'label', at) };
    if (item.specs !== undefined) {
      if (Array.isArray(item.specs) && item.specs.every((s) => typeof s === 'string')) {
        group.specs = item.specs as string[];
        used.push(...group.specs);
      } else problems.push(`${at}: "specs" must be a list of spec names`);
    }
    if (item.groups !== undefined) group.groups = parseNav(problems, item.groups, `${at}.groups`, used);
    if (item.collapsed !== undefined) {
      if (typeof item.collapsed === 'boolean') group.collapsed = item.collapsed;
      else problems.push(`${at}: "collapsed" must be a boolean`);
    }
    if (item.urlPrefix !== undefined) {
      if (typeof item.urlPrefix === 'string' && URL_PREFIX.test(item.urlPrefix)) group.urlPrefix = item.urlPrefix;
      else problems.push(`${at}: "urlPrefix" must be lowercase URL path segments without leading or trailing "/" (got ${JSON.stringify(item.urlPrefix)})`);
    }
    if (group.specs === undefined && group.groups === undefined) {
      problems.push(`${at}: needs "specs" or "groups"`);
    }
    return group;
  });
}

function underOrAt(path: string, root: string): boolean {
  return path === root || path.startsWith(`${root}/`);
}

/**
 * URL layout problems: every spec owns its URL path and everything under it, and so does the old root of a spec
 * moved by a `urlPrefix` (its redirect pages live there). A group prefix path is a redirect page of its own, so it
 * must be unique and outside every spec path and old root.
 */
function urlProblems(config: Pick<Config, 'nav' | 'specs'>): string[] {
  const problems: string[] = [];
  const owned = [
    ...config.specs.filter((s) => s.name !== '').map((s) => ({ path: specUrlPath(config, s.name), what: `spec "${s.name}"` })),
    ...movedSpecs(config).map((m) => ({ path: m.from.slice(0, -1), what: `old URL path of spec "${m.spec}"` })),
  ];
  owned.forEach((a, i) => {
    for (const b of owned.slice(i + 1)) {
      if (underOrAt(a.path, b.path) || underOrAt(b.path, a.path)) problems.push(`URL path ${a.path} of ${a.what} overlaps ${b.path} of ${b.what}`);
    }
  });
  const groups = prefixedGroups(config.nav);
  groups.forEach((g, i) => {
    const what = `nav group "${g.group.label}"`;
    for (const o of owned) if (underOrAt(g.path, o.path)) problems.push(`URL path ${g.path} of ${what} is inside ${o.path} of ${o.what}`);
    for (const other of groups.slice(i + 1)) if (other.path === g.path) problems.push(`URL path ${g.path} of ${what} is also the path of nav group "${other.group.label}"`);
  });
  return problems;
}

/** Loads and validates the config. Collects every problem, then throws one ConfigError. */
export function loadConfig(path: string): Config {
  let doc: unknown;
  try {
    doc = parse(readFileSync(path, 'utf8'));
  } catch (e) {
    throw new ConfigError(`Cannot read config ${path}: ${(e as Error).message}`);
  }
  if (!isObj(doc)) throw new ConfigError(`Invalid config ${path}: root must be a mapping`);

  const problems: string[] = [];

  const siteRaw = isObj(doc.site) ? doc.site : (problems.push('site must be a mapping'), {});
  const site = {
    title: str(problems, siteRaw, 'title', 'site'),
    description: str(problems, siteRaw, 'description', 'site'),
    url: str(problems, siteRaw, 'url', 'site', true),
  };

  const urlProblem = checkSiteUrl(site.url);
  if (urlProblem) problems.push(`site: "url" ${urlProblem}`);

  const used: string[] = [];
  const nav = parseNav(problems, doc.nav, 'nav', used);
  // Each top-level nav item is a sidebar topic: it always shows its own sidebar, so it cannot collapse or be empty.
  nav.forEach((topic, i) => {
    if (topic.collapsed !== undefined) problems.push(`nav[${i}]: "collapsed" is not allowed on a topic (a top-level nav item); set it on a group`);
    if ((topic.specs !== undefined || topic.groups !== undefined) && specsIn(topic).length === 0) problems.push(`nav[${i}]: topic "${topic.label}" has no spec`);
  });

  const specs: SpecConfig[] = [];
  if (!Array.isArray(doc.specs)) problems.push('specs must be a list');
  else {
    doc.specs.forEach((item, i) => {
      const at = `specs[${i}]`;
      if (!isObj(item)) {
        problems.push(`${at} must be a mapping`);
        return;
      }
      specs.push({
        name: str(problems, item, 'name', at),
        refName: str(problems, item, 'refName', at),
        repo: str(problems, item, 'repo', at),
        path: str(problems, item, 'path', at),
        ref: str(problems, item, 'ref', at),
      });
    });
  }

  const names = new Set<string>();
  for (const s of specs) {
    if (s.name === '') continue;
    if (names.has(s.name)) problems.push(`duplicate spec name "${s.name}"`);
    names.add(s.name);
  }
  for (const name of names) {
    if (!used.includes(name)) problems.push(`spec "${name}" is missing from nav`);
  }
  for (const name of new Set(used)) {
    if (!names.has(name)) problems.push(`nav references unknown spec "${name}"`);
  }
  for (const name of new Set(used.filter((n, i) => used.indexOf(n) !== i))) {
    problems.push(`spec "${name}" appears more than once in nav`);
  }

  problems.push(...urlProblems({ nav, specs }));

  const legacyLinks: { from: string; to: string }[] = [];
  if (doc.legacyLinks !== undefined) {
    if (!Array.isArray(doc.legacyLinks)) problems.push('legacyLinks must be a list');
    else {
      doc.legacyLinks.forEach((item, i) => {
        const at = `legacyLinks[${i}]`;
        if (!isObj(item)) {
          problems.push(`${at} must be a mapping`);
          return;
        }
        legacyLinks.push({ from: str(problems, item, 'from', at), to: str(problems, item, 'to', at) });
      });
    }
  }

  const gitBase = doc.gitBase === undefined ? DEFAULT_GIT_BASE : str(problems, doc, 'gitBase', 'config');
  if (gitBase !== '' && !/[/:]$/.test(gitBase)) {
    problems.push(`config: "gitBase" must end with "/" or ":" (got "${gitBase}"): repo paths are appended to it`);
  }
  const baseSpec = doc.baseSpec === undefined ? DEFAULT_BASE_SPEC : str(problems, doc, 'baseSpec', 'config');
  // An explicit baseSpec must name a configured spec; a typo would silently disable the `base` range check.
  // The default (`base`) may be absent: a config without a Base spec has no range to check.
  if (doc.baseSpec !== undefined && baseSpec !== '' && !names.has(baseSpec)) {
    problems.push(`config: "baseSpec" names unknown spec "${baseSpec}"`);
  }

  if (problems.length > 0) {
    throw new ConfigError(`Invalid config ${path}:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  }
  return { site, nav, specs, legacyLinks, gitBase, baseSpec };
}
