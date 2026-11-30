import type { Target } from './types.ts';

/** Root-relative site URL of a target: `/<spec>/<page>/` plus `#anchor` when present. */
export function sitePageUrl(t: Target): string {
  return `/${t.spec}/${t.page}/${t.anchor ? `#${t.anchor}` : ''}`;
}

function segments(url: string): string[] {
  return url.split('#')[0]!.split('/').filter((s) => s !== '');
}

/**
 * Relative href from a page URL (a directory URL such as `/alpha/rules/` or `/`) to a target:
 * `#X` on the same page, `../overview/` in the same spec, `../../beta/intro/#x` across specs.
 */
export function relativeHref(fromPageUrl: string, t: Target): string {
  const from = segments(fromPageUrl);
  const to = [t.spec, t.page];
  const hash = t.anchor ? `#${t.anchor}` : '';
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common++;
  if (common === from.length && common === to.length) return hash || './';
  const path = '../'.repeat(from.length - common) + to.slice(common).map((s) => `${s}/`).join('');
  return path + hash;
}

const INTERNAL_URL = /^\/([^/#?\s]+)\/([^/#?\s]+)\/(?:#(.+))?$/;

/** Parses a canonical internal URL `/<spec>/<page>/(#anchor)?`. Anything else returns undefined. */
export function parseInternalUrl(url: string): Target | undefined {
  const m = INTERNAL_URL.exec(url);
  if (!m) return undefined;
  const t: Target = { spec: m[1]!, page: m[2]! };
  if (m[3] !== undefined) {
    let anchor = m[3];
    try {
      anchor = decodeURIComponent(anchor);
    } catch {
      // keep the anchor as written
    }
    t.anchor = anchor;
  }
  return t;
}
