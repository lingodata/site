import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

export interface BrokenLink {
  /** HTML file holding the link, relative to the dist dir. */
  file: string;
  /** The `href` value as written (entities decoded). */
  href: string;
  reason: string;
}

/** Any element start tag: name and raw attribute text (quoted values may hold `>`). */
const TAG = /<([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
const ATTR = /([^\s=/"'>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
/** Content that is not markup: scripts, styles and comments. */
const NOT_MARKUP = /<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->/gi;
/** `http:`, `mailto:`, `javascript:`, `data:` and every other scheme. */
const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return ENTITIES[e] ?? m;
  });
}

function decodePercent(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

interface ParsedPage {
  hrefs: string[];
  ids: Set<string>;
}

function parsePage(html: string): ParsedPage {
  const hrefs: string[] = [];
  const ids = new Set<string>();
  for (const tag of html.replace(NOT_MARKUP, '').matchAll(TAG)) {
    const name = tag[1]!.toLowerCase();
    for (const a of tag[2]!.matchAll(ATTR)) {
      const attr = a[1]!.toLowerCase();
      const value = decodeEntities(a[2] ?? a[3] ?? a[4] ?? '');
      if (attr === 'id') ids.add(value);
      else if (name === 'a' && attr === 'name') ids.add(value);
      else if (name === 'a' && attr === 'href') hrefs.push(value.trim());
    }
  }
  return { hrefs, ids };
}

function htmlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...htmlFiles(p));
    else if (entry.isFile() && entry.name.endsWith('.html')) out.push(p);
  }
  return out;
}

/** URL path of a dist file: `a/b/index.html` -> `/a/b/`, `404.html` -> `/404.html`. */
function pageUrl(rel: string): string {
  const url = `/${rel.split(sep).join('/')}`;
  return url.endsWith('/index.html') ? url.slice(0, -'index.html'.length) : url;
}

function isFile(p: string): boolean {
  return existsSync(p) && statSync(p).isFile();
}

/** File serving a decoded URL path: `<p>/index.html`, the file `<p>` itself, or `<p>.html`. */
function targetFile(distDir: string, path: string): string | undefined {
  const p = join(distDir, ...path.split('/').filter((s) => s !== ''));
  if (path.endsWith('/')) return isFile(join(p, 'index.html')) ? join(p, 'index.html') : undefined;
  for (const c of [p, join(p, 'index.html'), `${p}.html`]) if (isFile(c)) return c;
  return undefined;
}

/**
 * Checks every `<a href>` of `dist/**\/*.html`: the target file must exist and, for a hash on an HTML target, an
 * element with that `id` (or an anchor with that `name`) must exist. External links (any scheme, or `//host`) are
 * skipped. Results are sorted by file, then href.
 */
export function checkDistLinks(distDir: string): BrokenLink[] {
  const pages = new Map<string, ParsedPage>();
  const load = (file: string): ParsedPage => {
    let p = pages.get(file);
    if (!p) {
      p = parsePage(readFileSync(file, 'utf8'));
      pages.set(file, p);
    }
    return p;
  };

  const broken: BrokenLink[] = [];
  for (const file of htmlFiles(distDir).sort()) {
    const rel = relative(distDir, file);
    const base = new URL(pageUrl(rel), 'http://dist.invalid');
    for (const href of load(file).hrefs) {
      if (href === '' || href.startsWith('//') || SCHEME.test(href)) continue;
      let url: URL;
      try {
        url = new URL(href, base);
      } catch {
        broken.push({ file: rel, href, reason: 'invalid URL' });
        continue;
      }
      const path = decodePercent(url.pathname);
      const target = targetFile(distDir, path);
      if (!target) {
        broken.push({ file: rel, href, reason: `target ${path} not found in dist` });
        continue;
      }
      const hash = decodePercent(url.hash.slice(1));
      if (hash === '' || !target.endsWith('.html')) continue;
      if (!load(target).ids.has(hash)) {
        broken.push({ file: rel, href, reason: `anchor #${hash} not found in ${relative(distDir, target)}` });
      }
    }
  }
  return broken.sort((a, b) => (a.file === b.file ? (a.href < b.href ? -1 : a.href > b.href ? 1 : 0) : a.file < b.file ? -1 : 1));
}
