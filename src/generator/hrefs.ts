import type { Config, NavGroup, Target } from './types.ts';

/** A nav group with a `urlPrefix` and its full URL path (`/crud`). */
export interface PrefixedGroup {
  path: string;
  group: NavGroup;
}

/** Nav groups with a `urlPrefix`, outer groups first, each with its full URL path (its own prefix after its parents'). */
export function prefixedGroups(nav: NavGroup[]): PrefixedGroup[] {
  const out: PrefixedGroup[] = [];
  const walk = (groups: NavGroup[], parent: string): void => {
    for (const g of groups) {
      const path = g.urlPrefix === undefined ? parent : `${parent}/${g.urlPrefix}`;
      if (g.urlPrefix !== undefined) out.push({ path, group: g });
      walk(g.groups ?? [], path);
    }
  };
  walk(nav, '');
  return out;
}

const urlPaths = new WeakMap<NavGroup[], Map<string, string>>();

/** URL path of every spec in the nav: the `urlPrefix` of its enclosing nav groups, outer first, then its name. */
export function specUrlPaths(nav: NavGroup[]): Map<string, string> {
  let paths = urlPaths.get(nav);
  if (paths) return paths;
  paths = new Map();
  const walk = (groups: NavGroup[], parent: string): void => {
    for (const g of groups) {
      const path = g.urlPrefix === undefined ? parent : `${parent}/${g.urlPrefix}`;
      for (const name of g.specs ?? []) if (!paths!.has(name)) paths!.set(name, `${path}/${name}`);
      walk(g.groups ?? [], path);
    }
  };
  walk(nav, '');
  urlPaths.set(nav, paths);
  return paths;
}

/** Root-relative URL path of a spec, without trailing slash (`/ecson`, `/crud/base`); `/<spec>` for a spec outside the nav. */
export function specUrlPath(config: Pick<Config, 'nav'>, spec: string): string {
  return specUrlPaths(config.nav).get(spec) ?? `/${spec}`;
}

/**
 * Specs whose URL path is not `/<spec>` (a `urlPrefix` moved them): their old root (`/base/`) and new root
 * (`/crud/base/`). Old URLs keep working: as links in the spec sources and as redirect pages on the site.
 */
export function movedSpecs(config: Pick<Config, 'nav' | 'specs'>): { spec: string; from: string; to: string }[] {
  return config.specs.flatMap((s) => {
    const path = specUrlPath(config, s.name);
    return path === `/${s.name}` ? [] : [{ spec: s.name, from: `/${s.name}/`, to: `${path}/` }];
  });
}

/** Root-relative site URL of a target: `<spec URL path>/<page>/` plus `#anchor` when present. */
export function sitePageUrl(config: Pick<Config, 'nav'>, t: Target): string {
  return `${specUrlPath(config, t.spec)}/${t.page}/${t.anchor ? `#${t.anchor}` : ''}`;
}

function segments(url: string): string[] {
  return url.split('#')[0]!.split('/').filter((s) => s !== '');
}

/**
 * Relative href from a page URL (a directory URL such as `/alpha/rules/` or `/`) to another root-relative URL
 * (`/beta/intro/#x`): `#X` on the same page, `../overview/` in the same spec, `../../beta/intro/#x` across specs.
 */
export function relativeHref(fromPageUrl: string, toUrl: string): string {
  const from = segments(fromPageUrl);
  const to = segments(toUrl);
  const hashAt = toUrl.indexOf('#');
  const hash = hashAt === -1 ? '' : toUrl.slice(hashAt);
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common++;
  if (common === from.length && common === to.length) return hash || './';
  const path = '../'.repeat(from.length - common) + to.slice(common).map((s) => `${s}/`).join('');
  return path + hash;
}

/** Relative href between two files of the site (`/crud/http.md` to `/ecson.md` is `../ecson.md`), keeping a `#hash`. */
export function relativeFileHref(fromFile: string, toFile: string): string {
  const from = segments(fromFile).slice(0, -1);
  const to = segments(toFile);
  const hashAt = toFile.indexOf('#');
  const hash = hashAt === -1 ? '' : toFile.slice(hashAt);
  let common = 0;
  while (common < from.length && common < to.length - 1 && from[common] === to[common]) common++;
  const up = from.length - common;
  return (up === 0 ? './' : '../'.repeat(up)) + to.slice(common).join('/') + hash;
}

const INTERNAL_URL = /^(\/(?:[^/#?\s]+\/)+)(?:#(.+))?$/;

/**
 * Parses a canonical internal URL `<spec URL path>/<page>/(#anchor)?` (`/ecson/introduction/`,
 * `/crud/base/overview/#x`). Anything else returns undefined.
 */
export function parseInternalUrl(config: Pick<Config, 'nav' | 'specs'>, url: string): Target | undefined {
  const m = INTERNAL_URL.exec(url);
  if (!m) return undefined;
  const path = segments(m[1]!);
  const spec = config.specs.find((s) => {
    const base = segments(specUrlPath(config, s.name));
    return path.length === base.length + 1 && base.every((seg, i) => seg === path[i]);
  });
  if (!spec) return undefined;
  const t: Target = { spec: spec.name, page: path[path.length - 1]! };
  if (m[2] !== undefined) {
    let anchor = m[2];
    try {
      anchor = decodeURIComponent(anchor);
    } catch {
      // keep the anchor as written
    }
    t.anchor = anchor;
  }
  return t;
}
