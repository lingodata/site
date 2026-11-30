import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkDistLinks } from '../src/generator/check-links.ts';

function page(body: string): string {
  return `<!doctype html><html><head><link rel="stylesheet" href="/_astro/missing.css"></head><body>${body}</body></html>`;
}

/** Hand-made dist dir: `{ relative path: content }`. */
function makeDist(t: TestContext, files: Record<string, string>): string {
  const dist = mkdtempSync(join(tmpdir(), 'lingodata-dist-'));
  t.after(() => rmSync(dist, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dist, path)), { recursive: true });
    writeFileSync(join(dist, path), content);
  }
  return dist;
}

function hrefs(broken: { href: string }[]): string[] {
  return broken.map((b) => b.href);
}

test('good relative and root-relative links, with and without hash', (t) => {
  const dist = makeDist(t, {
    'index.html': page('<a href="alpha/rules/">r</a> <a href="./alpha/rules/#ALPHA_TWO">r</a> <a href="/alpha/rules/#_top">top</a>'),
    'alpha/rules/index.html': page(
      '<h2 id="ALPHA_TWO">x</h2><a id="_top"></a><a href="../overview/#21-ids">o</a> <a href="#ALPHA_TWO">self</a> <a href="#">hash</a> <a href="../../">home</a>',
    ),
    'alpha/overview/index.html': page('<h2 id="21-ids">IDs</h2><a href="../../alpha.md">md</a> <a href=\'/llms.txt\'>llms</a>'),
    'alpha.md': '# Alpha\n',
    'llms.txt': 'x\n',
  });
  assert.deepEqual(checkDistLinks(dist), []);
});

test('missing page is reported with file, href and reason', (t) => {
  const dist = makeDist(t, {
    'index.html': page('<a href="alpha/missing/">m</a>'),
    'alpha/rules/index.html': page('<a class="x" href="../../beta.md">md</a>'),
  });
  const broken = checkDistLinks(dist);
  assert.deepEqual(hrefs(broken), ['../../beta.md', 'alpha/missing/']);
  const missing = broken.find((b) => b.href === 'alpha/missing/')!;
  assert.equal(missing.file, 'index.html');
  assert.match(missing.reason, /not found/);
  assert.equal(broken.find((b) => b.href === '../../beta.md')!.file, join('alpha', 'rules', 'index.html'));
});

test('missing hash on an existing page is reported', (t) => {
  const dist = makeDist(t, {
    'index.html': page('<a href="alpha/rules/#NOPE">n</a> <a href="#nowhere">n</a>'),
    'alpha/rules/index.html': page('<h2 id="ALPHA_TWO">x</h2>'),
  });
  const broken = checkDistLinks(dist);
  assert.deepEqual(hrefs(broken), ['#nowhere', 'alpha/rules/#NOPE']);
  assert.ok(broken.every((b) => /#/.test(b.reason) || /anchor/.test(b.reason)));
});

test('external, scheme and protocol-relative links are ignored', (t) => {
  const dist = makeDist(t, {
    'index.html': page(
      '<a href="https://example.com/x/">e</a> <a href="http://example.com">e</a> <a href="mailto:a@b.c">m</a> ' +
        '<a href="//cdn.example.com/x">p</a> <a href="javascript:void(0)">j</a> <a href="">empty</a> <a>none</a>',
    ),
  });
  assert.deepEqual(checkDistLinks(dist), []);
});

test('percent-encoding is decoded in paths and hashes; entities in attributes', (t) => {
  const dist = makeDist(t, {
    'index.html': page('<a href="my%20page/#caf%C3%A9">ok</a> <a href="my%20page/?q=1&amp;r=2#a&amp;b">ok</a> <a href="my%20page/#caf">bad</a>'),
    'my page/index.html': page('<h2 id="café">x</h2><h3 id="a&amp;b">y</h3>'),
  });
  assert.deepEqual(hrefs(checkDistLinks(dist)), ['my%20page/#caf']);
});

test('page forms: directory index, .html file and plain files; anchors by name', (t) => {
  const dist = makeDist(t, {
    'index.html': page('<a href="404.html">a</a> <a href="/about">b</a> <a href="/data.json">c</a> <a href="/about#legacy">d</a> <a href="/_astro/app.js">e</a>'),
    '404.html': page(''),
    'about.html': page('<a name="legacy"></a>'),
    'data.json': '{}',
  });
  assert.deepEqual(hrefs(checkDistLinks(dist)), ['/_astro/app.js']);
});

test('links inside scripts, styles and comments are not checked', (t) => {
  const dist = makeDist(t, {
    'index.html': page('<script>const s = \'<a href="/nope/">\';</script><!-- <a href="/nope2/"> --><style>a{}</style><p>a "id=x"</p>'),
  });
  assert.deepEqual(checkDistLinks(dist), []);
});
