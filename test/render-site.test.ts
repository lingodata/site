import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { loadConfig } from '../src/generator/config.ts';
import { parseSpec } from '../src/generator/parse.ts';
import { Diagnostics } from '../src/generator/diagnostics.ts';
import { buildIndex } from '../src/generator/site-index.ts';
import { HOME_SPECS_MARKER, renderSitePages, type HomeTemplate } from '../src/generator/render-site.ts';
import type { Model, NavGroup, ParsedSpec, ReferenceRow } from '../src/generator/types.ts';

const SHA = 'abcdef1234567';
const config = loadConfig(resolve('test/fixtures/specs.config.yaml'));

function model(specsRoot = resolve('test/fixtures/specs')): Model {
  const d = new Diagnostics();
  const specs = config.specs.map((s) =>
    parseSpec(
      {
        name: s.name,
        repo: s.repo,
        path: s.path,
        ref: s.ref,
        dir: join(specsRoot, s.path),
        sha: SHA,
        mode: 'local',
        dirty: false,
      },
      d,
    ),
  ) as ParsedSpec[];
  assert.deepEqual(d.list(), []);
  return { config, specs, index: buildIndex(specs, config), d };
}

function render(m = model()): { files: Map<string, string>; references: ReferenceRow[]; m: Model } {
  const out = renderSitePages(m);
  const files = new Map<string, string>();
  for (const f of out.files) {
    assert.equal(typeof f.content, 'string', f.path);
    files.set(f.path, f.content as string);
  }
  return { files, references: out.references, m };
}

const { files, references, m: fixtureModel } = render();

function page(path: string): string {
  const p = files.get(path);
  assert.ok(p !== undefined, `missing ${path}; have ${[...files.keys()].join(', ')}`);
  return p;
}

const astroJson = (m: Model) => JSON.parse(renderSitePages(m).files.find((f) => f.path === 'src/generated/astro.json')!.content as string);

test('one page per section, plus home, the Astro settings and the spec summaries', () => {
  assert.deepEqual([...files.keys()].sort(), [
    'src/content/docs/alpha/overview.md',
    'src/content/docs/alpha/rules.md',
    'src/content/docs/beta/intro.md',
    'src/content/docs/index.md',
    'src/generated/astro.json',
    'src/generated/specs.json',
  ]);
});

test('page frontmatter has the numbered title and the sidebar order; the H1 and source frontmatter are gone', () => {
  const rules = page('src/content/docs/alpha/rules.md');
  assert.ok(rules.startsWith('---\ntitle: "2. Rules"\nhead:\n  - tag: title\n    content: "Alpha · 2. Rules | Fixture Site"\n  - tag: meta\n    attrs:\n      property: og:title\n      content: "Alpha · 2. Rules"\nsidebar:\n  order: 2\n---\n\n<div hidden data-pagefind-ignore data-pagefind-meta="title">Alpha · 2. Rules</div>\n\n'), rules.slice(0, 400));
  assert.doesNotMatch(rules, /^# 2\. Rules$/m);
  assert.doesNotMatch(rules, /reviewed:/);
  assert.doesNotMatch(rules, /^spec: alpha$/m);
  assert.match(rules, /^## 2\.1 IDs$/m);
  const overview = page('src/content/docs/alpha/overview.md');
  assert.ok(
    overview.startsWith('---\ntitle: "1. Overview"\nhead:\n  - tag: title\n    content: "Alpha · 1. Overview | Fixture Site"\n  - tag: meta\n    attrs:\n      property: og:title\n      content: "Alpha · 1. Overview"\nsidebar:\n  order: 1\n---\n\n<div hidden data-pagefind-ignore data-pagefind-meta="title">Alpha · 1. Overview</div>\n\n<a id="1-overview"></a>\n\nThis section gives'),
    overview.slice(0, 400),
  );
});

test('the <title>, og:title and the search title name the spec; the page title (H1) does not', () => {
  const m = model();
  m.config = { ...config, site: { ...config.site, title: 'Site "quoted"' } };
  const { files: out } = render(m);
  const rules = out.get('src/content/docs/alpha/rules.md')!;
  assert.match(rules, /^title: "2\. Rules"$/m);
  assert.match(rules, /^    content: "Alpha · 2\. Rules \| Site \\"quoted\\""$/m);
  const escaped = { ...config, specs: config.specs.map((s) => (s.name === 'alpha' ? { ...s, refName: 'A<&>' } : s)) };
  const m2 = model();
  m2.config = escaped;
  const rules2 = render(m2).files.get('src/content/docs/alpha/rules.md')!;
  assert.match(rules2, /data-pagefind-meta="title">A&lt;&amp;&gt; · 2\. Rules<\/div>/);
});

test('the dropped H1 keeps its anchor, so /<spec>/<page>/#<h1-slug> links resolve on the site', () => {
  const rules = page('src/content/docs/alpha/rules.md');
  assert.ok(rules.startsWith('---\ntitle: "2. Rules"\nhead:\n  - tag: title\n    content: "Alpha · 2. Rules | Fixture Site"\n  - tag: meta\n    attrs:\n      property: og:title\n      content: "Alpha · 2. Rules"\nsidebar:\n  order: 2\n---\n\n<div hidden data-pagefind-ignore data-pagefind-meta="title">Alpha · 2. Rules</div>\n\n<a id="2-rules"></a>\n\n## 2.1 IDs\n'), rules.slice(0, 400));
  assert.ok(page('src/content/docs/beta/intro.md').startsWith('---\ntitle: "1. Intro"\nhead:\n  - tag: title\n    content: "Beta · 1. Intro | Fixture Site"\n  - tag: meta\n    attrs:\n      property: og:title\n      content: "Beta · 1. Intro"\nsidebar:\n  order: 1\n---\n\n<div hidden data-pagefind-ignore data-pagefind-meta="title">Beta · 1. Intro</div>\n\n<a id="1-intro"></a>\n\n'));
  const root = mkdtempSync(join(tmpdir(), 'render-site-'));
  try {
    cpSync(resolve('test/fixtures/specs'), root, { recursive: true });
    const f = join(root, 'beta/sections/01-intro.md');
    writeFileSync(f, `${readFileSync(f, 'utf8')}\nBack to [the top](/alpha/rules/#2-rules).\n`);
    const { files: out, m } = render(model(root));
    assert.deepEqual(m.d.list().filter((x) => x.level === 'error'), []);
    assert.ok(out.get('src/content/docs/beta/intro.md')!.includes('[the top](../../alpha/rules/#2-rules)'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('rule fences become rule HTML blocks with blank lines around the text', () => {
  const rules = page('src/content/docs/alpha/rules.md');
  assert.ok(
    rules.includes(
      '<div class="ld-rule" id="ALPHA_TWO" data-requirement="SHOULD">\n' +
        '<p class="ld-rule-head"><a class="ld-rule-code" href="#ALPHA_TWO"><code>ALPHA_TWO</code></a> ' +
        '<span class="ld-badge ld-req-should">SHOULD</span> <span class="ld-since">since 0.1.0</span></p>\n' +
        '\n' +
        'Identifiers SHOULD be stable across versions.\n' +
        '\n' +
        '</div>',
    ),
    rules,
  );
  assert.match(rules, /id="ALPHA_THREE"/);
  assert.match(rules, /ld-req-may/);
  assert.match(rules, /<span class="ld-since">since 0\.2\.0<\/span> <span class="ld-extra">implements: x<\/span><\/p>/);
  assert.doesNotMatch(rules, /```yaml rule/);
});

test('a rule without since has no since in its head', () => {
  const intro = page('src/content/docs/beta/intro.md');
  assert.ok(
    intro.includes(
      '<p class="ld-rule-head"><a class="ld-rule-code" href="#BETA_ONE"><code>BETA_ONE</code></a> <span class="ld-badge ld-req-must">MUST</span></p>',
    ),
    intro,
  );
  assert.doesNotMatch(intro, /since/);
});

test('rule-ref fences become a reference block linking to the rule', () => {
  const rules = page('src/content/docs/alpha/rules.md');
  const block =
    '<div class="ld-rule-ref">\n' +
    '<p class="ld-rule-head">Rule <a href="../overview/#ALPHA_ONE"><code>ALPHA_ONE</code></a> ' +
    '<span class="ld-badge ld-req-must">MUST</span> defined in section 1.1</p>\n' +
    '\n' +
    'Implementations MUST follow the [IDs](#21-ids) conventions and SHOULD honor [`ALPHA_TWO`](#ALPHA_TWO).\n' +
    '\n' +
    '</div>';
  assert.ok(rules.includes(block), rules);
  assert.doesNotMatch(rules, /```yaml rule-ref/);
});

test('code definitions get an anchor and no link; mentions link to the definition, in any spec', () => {
  const rules = page('src/content/docs/alpha/rules.md');
  assert.ok(rules.includes('| <a id="NOT_FOUND"></a>`NOT_FOUND` | The identified thing does not exist |'), rules);
  assert.ok(rules.includes('| <a id="ALPHA_IGNORED"></a>`ALPHA_IGNORED` | A value was ignored instead of failing with [`NOT_FOUND`](#NOT_FOUND) |'));
  assert.ok(rules.includes('| [`NOT_FOUND`](#NOT_FOUND) | 404 |'), 'a table not headed "Code" only mentions codes');
  const intro = page('src/content/docs/beta/intro.md');
  assert.ok(
    intro.includes(
      '<a id="BETA_SKIPPED"></a>`BETA_SKIPPED` is a Warning code of this specification. It differs from [`NOT_FOUND`](../../alpha/rules/#NOT_FOUND), ' +
        'and [Alpha `ALPHA_IGNORED`](../../alpha/rules/#ALPHA_IGNORED) and [`ALPHA_TWO`](../../alpha/rules/#ALPHA_TWO) still apply.',
    ),
    intro,
  );
});

test('codes in rule text link to the definition', () => {
  const root = mkdtempSync(join(tmpdir(), 'render-site-'));
  try {
    cpSync(resolve('test/fixtures/specs'), root, { recursive: true });
    const f = join(root, 'beta/sections/01-intro.md');
    writeFileSync(f, readFileSync(f, 'utf8').replace('Beta implementations MUST build on Alpha.', 'Beta implementations MUST fail with `NOT_FOUND`.'));
    const intro = render(model(root)).files.get('src/content/docs/beta/intro.md')!;
    assert.ok(intro.includes('Beta implementations MUST fail with [`NOT_FOUND`](../../alpha/rules/#NOT_FOUND).'), intro);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('prose references become relative Markdown links; other text is untouched', () => {
  const rules = page('src/content/docs/alpha/rules.md');
  assert.ok(rules.includes('See [Beta `BETA_ONE`](../../beta/intro/#BETA_ONE) and [Beta section 1.1](../../beta/intro/#11-terms) for'));
  assert.ok(rules.includes('Within this spec, [section 1.1](../overview/#11-scope) defines the scope.'));
  assert.ok(rules.includes('The [`NOT_FOUND`](#NOT_FOUND) token is not a rule.'));
  assert.ok(rules.includes('As stated in [RFC 1, section 9.9](https://example.com), links stay untouched.'));
  assert.ok(rules.includes('Read sections 1 and 2 first.'));
  assert.ok(rules.includes('```mermaid\ngraph TD\n  A[Alpha] --> B[Beta]\n```'));
  const intro = page('src/content/docs/beta/intro.md');
  assert.ok(intro.includes('Alpha `ALPHA_MISSING` is not defined anywhere.'));
});

test('overview keeps the aside verbatim and rewrites references inside rule text', () => {
  const overview = page('src/content/docs/alpha/overview.md');
  assert.ok(overview.includes(':::note[Rationale]\nThe scope is kept tiny on purpose.\n:::'));
  assert.ok(
    overview.includes(
      '\n\nImplementations MUST follow the [IDs](../rules/#21-ids) conventions and SHOULD honor [`ALPHA_TWO`](../rules/#ALPHA_TWO).\n\n</div>',
    ),
    overview,
  );
  assert.match(overview, /<div class="ld-rule" id="ALPHA_ONE" data-requirement="MUST">/);
  assert.match(overview, /ld-badge ld-req-must">MUST</);
});

test('footer names the source repo, sha, file and spec version', () => {
  const rules = page('src/content/docs/alpha/rules.md');
  assert.ok(
    rules.endsWith(
      '\n\n<p class="ld-source">Source: fixtures/specs@abcdef1 · alpha/sections/02-rules.md · alpha 0.2.0 (draft)</p>\n',
    ),
    rules.slice(-200),
  );
  assert.match(page('src/content/docs/beta/intro.md'), /Source: fixtures\/specs@abcdef1 · beta\/sections\/01-intro\.md · beta 0\.1\.0 \(draft\)/);
});

test('astro.json has the title, the site URL, one sidebar topic per top-level nav item and the spec root redirects', () => {
  assert.deepEqual(JSON.parse(page('src/generated/astro.json')), {
    title: 'Fixture Site',
    site: 'https://example.test',
    topics: [
      {
        label: 'Alpha',
        link: '/alpha/overview/',
        items: [
          { label: '1. Overview', link: '/alpha/overview/' },
          { label: '2. Rules', link: '/alpha/rules/' },
        ],
      },
      {
        label: 'Group',
        link: '/beta/intro/',
        items: [{ label: 'Beta', collapsed: true, items: [{ label: '1. Intro', link: '/beta/intro/' }] }],
      },
    ],
    redirects: { '/alpha': '/alpha/overview/', '/beta': '/beta/intro/' },
    movedRedirects: {},
  });
});

test('a topic with several specs gets one group per spec, labeled by refName, and links to its first page', () => {
  const m = model();
  m.config = { ...config, nav: [{ label: 'All', specs: ['beta', 'alpha'] }] };
  assert.deepEqual(astroJson(m).topics, [
    {
      label: 'All',
      link: '/beta/intro/',
      items: [
        { label: 'Beta', items: [{ label: '1. Intro', link: '/beta/intro/' }] },
        {
          label: 'Alpha',
          items: [
            { label: '1. Overview', link: '/alpha/overview/' },
            { label: '2. Rules', link: '/alpha/rules/' },
          ],
        },
      ],
    },
  ]);
});

test('a topic link follows the nav order into nested groups', () => {
  const m = model();
  m.config = { ...config, nav: [{ label: 'Nested', groups: [{ label: 'Inner', specs: ['beta'] }], specs: ['alpha'] }] };
  const [topic] = astroJson(m).topics;
  assert.equal(topic.link, '/alpha/overview/');
  m.config = { ...config, nav: [{ label: 'Nested', groups: [{ label: 'Inner', specs: ['beta'] }, { label: 'Other', specs: ['alpha'] }] }] };
  assert.equal(astroJson(m).topics[0].link, '/beta/intro/');
});

test('each spec root redirects to its first page, in config order', () => {
  assert.deepEqual(astroJson(model()).redirects, { '/alpha': '/alpha/overview/', '/beta': '/beta/intro/' });
});

test('a spec without sections gets no redirect', () => {
  const m = model();
  m.specs = m.specs.map((s) => (s.name === 'beta' ? { ...s, sections: [] } : s));
  assert.deepEqual(astroJson(m).redirects, { '/alpha': '/alpha/overview/' });
});

/** The fixture with the Group topic under the URL prefix `grp`: beta moves from `/beta/` to `/grp/beta/`. */
function prefixedModel(): Model {
  const m = model();
  m.config = { ...config, nav: [config.nav[0]!, { ...config.nav[1]!, urlPrefix: 'grp' }] };
  return m;
}

test('a urlPrefix moves the pages of its specs under it', () => {
  const { files: f, references: refs } = render(prefixedModel());
  assert.deepEqual([...f.keys()].filter((p) => p.startsWith('src/content/')).sort(), [
    'src/content/docs/alpha/overview.md',
    'src/content/docs/alpha/rules.md',
    'src/content/docs/grp/beta/intro.md',
    'src/content/docs/index.md',
  ]);
  const rules = f.get('src/content/docs/alpha/rules.md')!;
  assert.ok(rules.includes('See [Beta `BETA_ONE`](../../grp/beta/intro/#BETA_ONE) and [Beta section 1.1](../../grp/beta/intro/#11-terms) for'));
  const intro = f.get('src/content/docs/grp/beta/intro.md')!;
  assert.ok(intro.includes('[Alpha `ALPHA_IGNORED`](../../../alpha/rules/#ALPHA_IGNORED)'), intro);
  assert.ok(refs.some((r) => r.toUrl === '/grp/beta/intro/#BETA_ONE'));
  const settings = JSON.parse(f.get('src/generated/astro.json')!);
  assert.deepEqual(settings.topics[1], {
    label: 'Group',
    link: '/grp/beta/intro/',
    items: [{ label: 'Beta', collapsed: true, items: [{ label: '1. Intro', link: '/grp/beta/intro/' }] }],
  });
  const home = f.get('src/content/docs/index.md')!;
  assert.ok(home.includes('](grp/beta/intro/) |'), home);
  assert.ok(home.includes('· [Markdown](grp/beta.md)'), home);
  assert.deepEqual(JSON.parse(f.get('src/generated/specs.json')!).map((s: { link: string; markdown: string }) => [s.link, s.markdown]), [
    ['/alpha/overview/', '/alpha.md'],
    ['/grp/beta/intro/', '/grp/beta.md'],
  ]);
});

test('a urlPrefix redirects the group root to its first page, and the old URLs of its specs to the new ones', () => {
  const { files: f } = render(prefixedModel());
  const settings = JSON.parse(f.get('src/generated/astro.json')!);
  assert.deepEqual(settings.redirects, { '/alpha': '/alpha/overview/', '/grp/beta': '/grp/beta/intro/', '/grp': '/grp/beta/intro/' });
  assert.deepEqual(settings.movedRedirects, { '/beta': '/grp/beta/intro/', '/beta/intro/': '/grp/beta/intro/' });
  assert.deepEqual([...f.keys()].filter((p) => p.startsWith('public/')).sort(), ['public/beta/index.html', 'public/beta/intro/index.html']);
  assert.equal(
    f.get('public/beta/intro/index.html'),
    [
      '<!doctype html>',
      '<title>Redirecting to: /grp/beta/intro/</title>',
      '<script>location.replace("/grp/beta/intro/" + location.hash)</script>',
      '<meta http-equiv="refresh" content="0;url=/grp/beta/intro/">',
      '<meta name="robots" content="noindex">',
      '<link rel="canonical" href="https://example.test/grp/beta/intro/">',
      '<body>',
      '\t<a href="/grp/beta/intro/">Redirecting from <code>/beta/intro/</code> to <code>/grp/beta/intro/</code></a>',
      '</body>',
      '',
    ].join('\n'),
  );
});

test('without a site URL the redirect page canonical link is root-relative', () => {
  const m = prefixedModel();
  m.config = { ...m.config, site: { ...m.config.site, url: '' } };
  assert.match(render(m).files.get('public/beta/index.html')!, /<link rel="canonical" href="\/grp\/beta\/intro\/">/);
});

test('an empty site URL is written as an empty string', () => {
  const m = model();
  m.config = { ...config, site: { ...config.site, url: '' } };
  assert.equal(astroJson(m).site, '');
});

test('home page lists the specs grouped by topic and nav group, with version, status and source', () => {
  const head = '| Spec | Version | Status | Source |\n| --- | --- | --- | --- |\n';
  assert.equal(
    page('src/content/docs/index.md'),
    '---\ntitle: "Fixture Site"\ndescription: "Fixture description."\ntemplate: splash\n---\n\nFixture description.\n\n' +
      `## Alpha\n\n${head}| [Alpha Fixture Specification](alpha/overview/) | 0.2.0 | draft | fixtures/specs@abcdef1 · [Markdown](alpha.md) |\n\n` +
      `## Group\n\n### Beta\n\n${head}| [Beta Fixture Specification](beta/intro/) | 0.1.0 | draft | fixtures/specs@abcdef1 · [Markdown](beta.md) |\n`,
  );
});

test('home: direct specs come before subgroups, and headings stop at level 6', () => {
  const m = model();
  const deep = (n: number): NavGroup => (n === 0 ? { label: 'Leaf', specs: ['beta'] } : { label: `L${n}`, groups: [deep(n - 1)] });
  m.config = { ...config, nav: [{ label: 'Top', specs: ['alpha'], groups: [deep(5)] }] };
  const home = render(m).files.get('src/content/docs/index.md')!;
  const headings = home.split('\n').filter((l) => l.startsWith('#'));
  assert.deepEqual(headings, ['## Top', '### L5', '#### L4', '##### L3', '###### L2', '###### L1', '###### Leaf']);
  assert.ok(home.indexOf('[Alpha') < home.indexOf('### L5'));
});

test('reference rows: one per resolved reference and rule-ref, none for the embedded rule-ref text', () => {
  const rows = references.map((r) => `${r.kind} ${r.fromSpec}/${r.fromSection}${r.fromRule ? `:${r.fromRule}` : ''} ${r.raw} -> ${r.toUrl} ${r.toCode ?? '-'} ${r.toSection ?? '-'}`);
  assert.deepEqual(rows, [
    'link alpha/1:ALPHA_ONE /alpha/general/#21-ids -> /alpha/rules/#21-ids - 2.1',
    'rule alpha/1:ALPHA_ONE `ALPHA_TWO` -> /alpha/rules/#ALPHA_TWO ALPHA_TWO 2.1',
    'rule-ref alpha/2 ```yaml rule-ref\ncode: ALPHA_ONE\n``` -> /alpha/overview/#ALPHA_ONE ALPHA_ONE 1.1',
    'rule alpha/2 Beta `BETA_ONE` -> /beta/intro/#BETA_ONE BETA_ONE 1.1',
    'section alpha/2 Beta section 1.1 -> /beta/intro/#11-terms - 1.1',
    'section alpha/2 section 1.1 -> /alpha/overview/#11-scope - 1.1',
    'code alpha/2 `NOT_FOUND` -> /alpha/rules/#NOT_FOUND NOT_FOUND 2.2',
    'code alpha/2 `NOT_FOUND` -> /alpha/rules/#NOT_FOUND NOT_FOUND 2.2',
    'code alpha/2 `NOT_FOUND` -> /alpha/rules/#NOT_FOUND NOT_FOUND 2.2',
    'code beta/1 `NOT_FOUND` -> /alpha/rules/#NOT_FOUND NOT_FOUND 2.2',
    'code beta/1 Alpha `ALPHA_IGNORED` -> /alpha/rules/#ALPHA_IGNORED ALPHA_IGNORED 2.2',
    'rule beta/1 `ALPHA_TWO` -> /alpha/rules/#ALPHA_TWO ALPHA_TWO 2.1',
  ]);
  const toBeta = references.find((r) => r.toCode === 'BETA_ONE')!;
  assert.equal(toBeta.toSpec, 'beta');
  assert.equal(toBeta.fromRule, undefined);
});

test('rendering reports the unresolved prose reference once', () => {
  const diags = fixtureModel.d.list();
  assert.equal(diags.length, 1, JSON.stringify(diags));
  assert.equal(diags[0]!.level, 'warning');
  assert.equal(diags[0]!.code, 'ALPHA_MISSING');
  assert.match(diags[0]!.file, /beta\/sections\/01-intro\.md$/);
  assert.equal(diags[0]!.line, 19);
});

test('extra fields are escaped, MUST NOT gets its class, cross-spec rule-refs and rule-text diagnostic lines', () => {
  const root = mkdtempSync(join(tmpdir(), 'render-site-'));
  try {
    cpSync(resolve('test/fixtures/specs'), root, { recursive: true });
    const intro = join(root, 'beta/sections/01-intro.md');
    const before = readFileSync(intro, 'utf8');
    const fenceLine = before.replace(/\n*$/, '').split('\n').length + 2; // last line, blank line, fence
    writeFileSync(
      intro,
      before.replace(/\n*$/, '\n\n') +
        '```yaml rule\ncode: BETA_TWO\nrequirement: MUST NOT\ntext: >\n  Beta MUST NOT cite Alpha `ALPHA_NOPE`.\n' +
        'since: 0.1.0\nnote: "<b>&\\"x\\""\ntags: [a, b]\n```\n\n' +
        '```yaml rule-ref\ncode: ALPHA_TWO\nspec: alpha\n```\n',
    );
    const { files: f, m } = render(model(root));
    const beta = f.get('src/content/docs/beta/intro.md')!;
    assert.match(beta, /<div class="ld-rule" id="BETA_TWO" data-requirement="MUST NOT">/);
    assert.match(beta, /<span class="ld-badge ld-req-must-not">MUST NOT<\/span>/);
    assert.match(beta, /<span class="ld-extra">note: &lt;b&gt;&amp;&quot;x&quot;<\/span> <span class="ld-extra">tags: a, b<\/span><\/p>/);
    assert.ok(
      beta.includes(
        '<div class="ld-rule-ref">\n<p class="ld-rule-head">Rule <a href="../../alpha/rules/#ALPHA_TWO"><code>ALPHA_TWO</code></a> ' +
          '<span class="ld-badge ld-req-should">SHOULD</span> defined in section 2.1 of Alpha</p>\n\n' +
          'Identifiers SHOULD be stable across versions.\n\n</div>',
      ),
      beta,
    );
    const nope = m.d.list().find((x) => x.code === 'ALPHA_NOPE');
    assert.ok(nope, JSON.stringify(m.d.list()));
    assert.equal(nope.line, fenceLine + 4);
    assert.match(nope.file, /beta\/sections\/01-intro\.md$/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('relative section file links are rewritten to site hrefs and stored as link rows', () => {
  const root = mkdtempSync(join(tmpdir(), 'render-site-'));
  try {
    cpSync(resolve('test/fixtures/specs'), root, { recursive: true });
    const f = join(root, 'alpha/sections/01-overview.md');
    writeFileSync(f, `${readFileSync(f, 'utf8')}\nSee [IDs](02-rules.md#21-ids) and [rules](./02-rules.md).\n`);
    const { files: out, references: rows, m } = render(model(root));
    assert.deepEqual(m.d.list().filter((x) => x.level === 'error'), []);
    const overview = out.get('src/content/docs/alpha/overview.md')!;
    assert.ok(overview.includes('See [IDs](../rules/#21-ids) and [rules](../rules/).'), overview);
    const links = rows.filter((r) => r.kind === 'link' && r.fromSection === '1' && r.fromRule === undefined);
    assert.deepEqual(links.map((r) => `${r.raw} -> ${r.toUrl} ${r.toSection}`), [
      '02-rules.md#21-ids -> /alpha/rules/#21-ids 2.1',
      './02-rules.md -> /alpha/rules/ 2',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('the spec.yaml mcp revision is shown in the page footer and the home version cell, only when present', () => {
  const root = mkdtempSync(join(tmpdir(), 'render-site-'));
  try {
    cpSync(resolve('test/fixtures/specs'), root, { recursive: true });
    const y = join(root, 'beta/spec.yaml');
    writeFileSync(y, `${readFileSync(y, 'utf8')}mcp: "2026-07-28"\n`);
    const { files: out } = render(model(root));
    const intro = out.get('src/content/docs/beta/intro.md')!;
    assert.ok(intro.endsWith('beta 0.1.0 (draft) · MCP revision 2026-07-28</p>\n'), intro.slice(-200));
    const home = out.get('src/content/docs/index.md')!;
    assert.ok(home.includes('| [Beta Fixture Specification](beta/intro/) | 0.1.0 (MCP revision 2026-07-28) | draft |'), home);
    assert.ok(home.includes('| [Alpha Fixture Specification](alpha/overview/) | 0.2.0 | draft |'), home);
    assert.doesNotMatch(out.get('src/content/docs/alpha/rules.md')!, /MCP revision/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('specs.json has version, status and first page of every spec, in config order', () => {
  assert.deepEqual(JSON.parse(page('src/generated/specs.json')), [
    { name: 'alpha', refName: 'Alpha', title: 'Alpha Fixture Specification', version: '0.2.0', status: 'draft', link: '/alpha/overview/', markdown: '/alpha.md' },
    { name: 'beta', refName: 'Beta', title: 'Beta Fixture Specification', version: '0.1.0', status: 'draft', link: '/beta/intro/', markdown: '/beta.md' },
  ]);
});

// The fixture specs carry one known warning (ALPHA_MISSING); only the home template's diagnostics matter here.
const homeDiagnostics = (m: Model) => m.d.list().filter((d) => d.file === 'src/home/index.mdx');

function renderHomeTemplate(content: string): { home: string; m: Model } {
  const m = model();
  const home: HomeTemplate = { file: 'src/home/index.mdx', content };
  const out = renderSitePages(m, home).files;
  assert.equal(out.find((f) => f.path === 'src/content/docs/index.md'), undefined);
  return { home: out.find((f) => f.path === 'src/content/docs/index.mdx')!.content as string, m };
}

test('a home template becomes index.mdx, with the specs marker replaced by the spec tables', () => {
  const { home, m } = renderHomeTemplate(`---\ntitle: Home\n---\n\n## All specifications\n\n${HOME_SPECS_MARKER}\n\nEnd.\n`);
  assert.ok(home.startsWith('---\ntitle: Home\n---\n\n## All specifications\n\n### Alpha\n\n| Spec | Version | Status | Source |'), home);
  assert.ok(home.includes('#### Beta\n'), home);
  assert.ok(home.includes('| [Alpha Fixture Specification](alpha/overview/) | 0.2.0 | draft |'), home);
  assert.ok(home.endsWith('[Markdown](beta.md) |\n\nEnd.\n'), home);
  assert.deepEqual(homeDiagnostics(m), []);
});

test('home examples (indented fences too) must appear in a spec, whitespace aside; others are warnings', () => {
  const { m } = renderHomeTemplate(
    [
      '<Tabs>',
      '  <TabItem label="ok">',
      '    ```md',
      '    This section gives an overview',
      '       of the Alpha fixture.',
      '    ```',
      '  </TabItem>',
      '</Tabs>',
      '',
      '```json',
      '{ "not": "in any spec" }',
      '```',
      '',
    ].join('\n'),
  );
  assert.deepEqual(
    homeDiagnostics(m).map((d) => [d.level, d.file, d.line, d.message]),
    [['warning', 'src/home/index.mdx', 10, 'home example not found in any spec: "{ "not": "in any spec" }"']],
  );
});

test('MDX-sensitive characters in the spec tables are escaped', () => {
  const m = model();
  m.specs = m.specs.map((s) => (s.name === 'alpha' ? { ...s, meta: { ...s.meta, title: 'A {b} <c>' } } : s));
  const out = renderSitePages(m, { file: 'h.mdx', content: HOME_SPECS_MARKER }).files;
  const home = out.find((f) => f.path === 'src/content/docs/index.mdx')!.content as string;
  assert.ok(home.includes('[A &#123;b&#125; &#60;c>](alpha/overview/)'), home);
});
