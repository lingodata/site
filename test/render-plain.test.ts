import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import GithubSlugger from 'github-slugger';
import { loadConfig } from '../src/generator/config.ts';
import { parseSpec } from '../src/generator/parse.ts';
import { Diagnostics } from '../src/generator/diagnostics.ts';
import { buildIndex } from '../src/generator/site-index.ts';
import { renderPlainOutputs, renderPlainSpec } from '../src/generator/render-plain.ts';
import { renderLlmsFull, renderLlmsTxt } from '../src/generator/render-llms.ts';
import type { Model, ParsedSpec } from '../src/generator/types.ts';

const SHA = 'abcdef1234567';
const config = loadConfig(resolve('test/fixtures/specs.config.yaml'));

function model(specsRoot = resolve('test/fixtures/specs'), siteUrl = config.site.url): Model {
  const d = new Diagnostics();
  const specs = config.specs.map((s) =>
    parseSpec(
      { name: s.name, repo: s.repo, path: s.path, ref: s.ref, dir: join(specsRoot, s.path), sha: SHA, mode: 'local', dirty: false },
      d,
    ),
  ) as ParsedSpec[];
  assert.deepEqual(d.list(), []);
  const cfg = { ...config, site: { ...config.site, url: siteUrl } };
  return { config: cfg, specs, index: buildIndex(specs, cfg), d };
}

function plain(m: Model, name: string): string {
  return renderPlainSpec(m.specs.find((s) => s.name === name)!, m);
}

/** Heading slugs of a Markdown output (outside code fences), one slugger over the whole output, plus `id=` anchors. */
function anchorsOf(md: string): Set<string> {
  const slugger = new GithubSlugger();
  const out = new Set<string>();
  let fence: string | undefined;
  for (const line of md.split('\n')) {
    const f = /^(`{3,}|~{3,})/.exec(line);
    if (f) {
      if (fence === undefined) fence = f[1]![0]!;
      else if (f[1]![0] === fence) fence = undefined;
      continue;
    }
    if (fence !== undefined) continue;
    const h = /^#{1,6}\s+(.+?)\s*$/.exec(line);
    if (h) out.add(slugger.slug(h[1]!));
    for (const m of line.matchAll(/<a id="([^"]+)"><\/a>/g)) out.add(m[1]!);
  }
  return out;
}

const m0 = model();
const alpha = plain(m0, 'alpha');
const beta = plain(m0, 'beta');

test('header: title, version/status/license and source', () => {
  assert.ok(
    alpha.startsWith(
      '# Alpha Fixture Specification\n\nVersion: 0.2.0 · Status: draft · License: Apache-2.0\n\nSource: fixtures/specs@abcdef1\n\n',
    ),
    alpha.slice(0, 200),
  );
  assert.ok(alpha.endsWith('\n') && !alpha.endsWith('\n\n'));
});

test('sections: frontmatter gone, headings demoted by one level', () => {
  assert.doesNotMatch(alpha, /^spec: alpha$/m);
  assert.doesNotMatch(alpha, /reviewed:/);
  assert.match(alpha, /^## 1\. Overview$/m);
  assert.match(alpha, /^### 1\.1 Scope$/m);
  assert.match(alpha, /^## 2\. Rules$/m);
  assert.match(alpha, /^### 2\.1 IDs$/m);
  assert.doesNotMatch(alpha, /^# (1|2)\. /m);
});

test('rules: anchor, code, requirement and since, then a blank line and the text', () => {
  assert.ok(
    alpha.includes('<a id="ALPHA_TWO"></a>**Rule `ALPHA_TWO`**: SHOULD · since 0.1.0\n\nIdentifiers SHOULD be stable across versions.\n'),
    alpha,
  );
  assert.ok(alpha.includes('<a id="ALPHA_ONE"></a>**Rule `ALPHA_ONE`**: MUST · since 0.1.0\n\n'));
  assert.ok(alpha.includes('<a id="ALPHA_THREE"></a>**Rule `ALPHA_THREE`**: MAY · since 0.2.0 · implements: x\n\n'));
  assert.doesNotMatch(alpha, /yaml rule/);
});

test('a rule without since has no since in the plain markdown nor in llms-full.txt', () => {
  assert.ok(beta.includes('<a id="BETA_ONE"></a>**Rule `BETA_ONE`**: MUST\n\nBeta implementations MUST build on Alpha.'), beta);
  assert.doesNotMatch(beta, /since/);
  const full = renderPlainOutputs(m0).find((f) => f.path === 'public/llms-full.txt')!.content as string;
  assert.ok(full.includes('**Rule `BETA_ONE`**: MUST\n\n'));
  assert.ok(full.includes('**Rule `ALPHA_TWO`**: SHOULD · since 0.1.0\n\n'));
});

test('rule text references are plain links', () => {
  assert.ok(
    alpha.includes('Implementations MUST follow the [IDs](#21-ids) conventions and SHOULD honor [`ALPHA_TWO`](#ALPHA_TWO).'),
    alpha,
  );
});

test('rule-ref: a pointer without a copy of the text', () => {
  assert.ok(alpha.includes('**See rule [`ALPHA_ONE`](#ALPHA_ONE)** (MUST, section 1.1)\n\n'), alpha);
  assert.equal(alpha.split('Implementations MUST follow the').length - 1, 1);
});

test('prose references: same spec and other spec', () => {
  assert.ok(alpha.includes('See [Beta `BETA_ONE`](./beta.md#BETA_ONE) and [Beta section 1.1](./beta.md#11-terms) for'), alpha);
  assert.ok(alpha.includes('Within this spec, [section 1.1](#11-scope) defines the scope.'));
  assert.ok(alpha.includes('The [`NOT_FOUND`](#NOT_FOUND) token is not a rule.'));
  assert.ok(alpha.includes('| <a id="NOT_FOUND"></a>`NOT_FOUND` | The identified thing does not exist |'));
  assert.ok(beta.includes('<a id="BETA_SKIPPED"></a>`BETA_SKIPPED` is a Warning code of this specification. It differs from [`NOT_FOUND`](./alpha.md#NOT_FOUND)'), beta);
  assert.ok(alpha.includes('[RFC 1, section 9.9](https://example.com)'));
  assert.ok(alpha.includes('```mermaid\ngraph TD\n  A[Alpha] --> B[Beta]\n```'));
  assert.ok(beta.includes('Alpha `ALPHA_MISSING` is not defined anywhere.'));
});

test('under a urlPrefix, the Markdown file moves and links to and from it are relative to each file', () => {
  const m = model();
  m.config = { ...m.config, nav: [m.config.nav[0]!, { ...m.config.nav[1]!, urlPrefix: 'grp' }] };
  const outputs = new Map(renderPlainOutputs(m).map((f) => [f.path, f.content as string]));
  assert.deepEqual([...outputs.keys()], ['public/alpha.md', 'public/grp/beta.md', 'public/llms.txt', 'public/llms-full.txt']);
  assert.ok(outputs.get('public/alpha.md')!.includes('See [Beta `BETA_ONE`](./grp/beta.md#BETA_ONE)'));
  assert.ok(outputs.get('public/grp/beta.md')!.includes('[`NOT_FOUND`](../alpha.md#NOT_FOUND)'));
  assert.ok(outputs.get('public/llms.txt')!.includes('](https://example.test/grp/beta.md)'));
  const full = outputs.get('public/llms-full.txt')!;
  assert.ok(full.includes('See [Beta `BETA_ONE`](./grp/beta.md#BETA_ONE)'));
  assert.ok(full.includes('[`NOT_FOUND`](./alpha.md#NOT_FOUND)'));
});

test('legacy link in rule text maps to the new anchor', () => {
  assert.match(alpha, /\[IDs\]\(#21-ids\)/);
  assert.doesNotMatch(alpha, /\/alpha\/general/);
});

test('asides become blockquotes', () => {
  assert.ok(alpha.includes('> **Note (non-normative): Rationale**\n>\n> The scope is kept tiny on purpose.\n'), alpha);
  assert.doesNotMatch(alpha, /:::/);
});

test('every #anchor link matches an id or a heading slug of the same output', () => {
  for (const [name, md] of [['alpha', alpha], ['beta', beta]] as const) {
    const anchors = anchorsOf(md);
    const links = [...md.matchAll(/\]\(#([^)]+)\)/g)].map((x) => x[1]!);
    if (name === 'alpha') assert.ok(links.length > 0, name);
    for (const a of links) assert.ok(anchors.has(a), `${name}: #${a} not in ${[...anchors].join(', ')}`);
  }
});

test('cross-spec links point to anchors that exist in the other output', () => {
  const anchors = anchorsOf(beta);
  for (const m of alpha.matchAll(/\]\(\.\/beta\.md#([^)]+)\)/g)) assert.ok(anchors.has(m[1]!), m[1]);
});

function edited(fn: (root: string) => void): { m: Model; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'render-plain-'));
  cpSync(resolve('test/fixtures/specs'), root, { recursive: true });
  fn(root);
  return { m: model(root), root };
}

test('code fences keep their # lines; asides without label, other kinds, references inside asides, duplicate headings', () => {
  const { m, root } = edited((root) => {
    const f = join(root, 'alpha/sections/02-rules.md');
    writeFileSync(
      f,
      readFileSync(f, 'utf8') +
        '\n```sh\n# a comment, not a heading\n## still not\n```\n\n' +
        ':::tip\nSee `ALPHA_TWO` and section 1.1.\n\nSecond paragraph.\n:::\n\n' +
        ':::caution[Careful]\nBeware.\n:::\n\n' +
        '## 2.1 IDs\n\nDuplicate heading text.\n\n' +
        'Back to [IDs](#21-ids) and [the first](/alpha/rules/#21-ids).\n',
    );
  });
  try {
    const out = plain(m, 'alpha');
    assert.ok(out.includes('```sh\n# a comment, not a heading\n## still not\n```'), out);
    assert.ok(
      out.includes('> **Tip (non-normative)**\n>\n> See [`ALPHA_TWO`](#ALPHA_TWO) and [section 1.1](#11-scope).\n>\n> Second paragraph.\n'),
      out,
    );
    assert.ok(out.includes('> **Caution (non-normative): Careful**\n>\n> Beware.\n'), out);
    assert.match(out, /^### 2\.1 IDs$/gm);
    const anchors = anchorsOf(out);
    assert.ok(anchors.has('21-ids-1'), [...anchors].join(','));
    for (const a of [...out.matchAll(/\]\(#([^)]+)\)/g)].map((x) => x[1]!)) assert.ok(anchors.has(a), a);
    assert.doesNotMatch(out, /:::/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('setext headings are rewritten as ATX one level down', () => {
  const { m, root } = edited((root) => {
    const f = join(root, 'beta/sections/01-intro.md');
    writeFileSync(f, `${readFileSync(f, 'utf8')}\nSetext Top\n===========\n\nSetext Sub\n----------\n\nBody.\n`);
  });
  try {
    const out = plain(m, 'beta');
    assert.match(out, /^## Setext Top$/m);
    assert.match(out, /^### Setext Sub$/m);
    assert.doesNotMatch(out, /^===+$|^---+$/m);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('llms.txt with an empty site url uses root-relative paths', () => {
  const m = model(resolve('test/fixtures/specs'), '');
  assert.equal(
    renderLlmsTxt(m),
    '# Fixture Site\n\n' +
      '> Fixture description.\n\n' +
      'Each specification is available as a single Markdown file. Rules are marked with their code, requirement level (RFC 2119) and the version that introduced them.\n\n' +
      '## Alpha\n\n' +
      '- [Alpha Fixture Specification](/alpha.md): version 0.2.0, draft\n\n' +
      '## Group\n\n' +
      '- [Beta Fixture Specification](/beta.md): version 0.1.0, draft\n\n' +
      '## Optional\n\n' +
      '- [All specifications](/llms-full.txt)\n',
  );
});

test('llms.txt with a site url strips the trailing slash', () => {
  const txt = renderLlmsTxt(model(resolve('test/fixtures/specs'), 'https://example.org/'));
  assert.ok(txt.includes('- [Alpha Fixture Specification](https://example.org/alpha.md): version 0.2.0, draft\n'), txt);
  assert.ok(txt.includes('- [All specifications](https://example.org/llms-full.txt)\n'));
  assert.ok(txt.trimEnd().endsWith('(https://example.org/llms-full.txt)'));
});

test('llms.txt lists nested nav groups under their top level group, in nav order', () => {
  const m = model();
  m.config = { ...m.config, nav: [{ label: 'All', specs: ['beta'], groups: [{ label: 'Inner', specs: ['alpha'] }] }] };
  const txt = renderLlmsTxt(m);
  assert.match(txt, /## All\n\n- \[Beta[^\n]*\n- \[Alpha[^\n]*\n\n## Optional/);
  assert.doesNotMatch(txt, /## Inner/);
});

test('llms-full concatenates the plain specs in config order with a separator', () => {
  const full = renderLlmsFull(m0);
  assert.equal(full, `${alpha.trimEnd()}\n\n---\n\n${beta.trimEnd()}\n`);
});

test('renderPlainOutputs: per spec files, llms.txt and llms-full.txt', () => {
  const files = renderPlainOutputs(m0);
  assert.deepEqual(
    files.map((f) => f.path),
    ['public/alpha.md', 'public/beta.md', 'public/llms.txt', 'public/llms-full.txt'],
  );
  assert.equal(files[0]!.content, alpha);
  assert.equal(files[2]!.content, renderLlmsTxt(m0));
  assert.equal(files[3]!.content, renderLlmsFull(m0));
});

test('rendering does not report diagnostics', () => {
  const before = m0.d.list().length;
  renderPlainSpec(m0.specs[0]!, m0);
  assert.equal(m0.d.list().length, before);
});

test('relative section file links become anchors of the combined file', () => {
  const { m, root } = edited((root) => {
    const f = join(root, 'alpha/sections/01-overview.md');
    writeFileSync(f, `${readFileSync(f, 'utf8')}\nSee [IDs](02-rules.md#21-ids) and [rules](./02-rules.md).\n`);
  });
  try {
    const out = plain(m, 'alpha');
    assert.ok(out.includes('See [IDs](#21-ids) and [rules](#2-rules).'), out);
    const anchors = anchorsOf(out);
    assert.ok(anchors.has('21-ids') && anchors.has('2-rules'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the spec.yaml mcp revision is shown in the header line, only when present', () => {
  const { m, root } = edited((root) => {
    const y = join(root, 'beta/spec.yaml');
    writeFileSync(y, `${readFileSync(y, 'utf8')}mcp: "2026-07-28"\n`);
  });
  try {
    assert.match(plain(m, 'beta'), /^Version: 0\.1\.0 · Status: draft · License: Apache-2\.0 · MCP revision: 2026-07-28$/m);
    assert.doesNotMatch(plain(m, 'alpha'), /MCP revision/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
