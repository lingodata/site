import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  movedSpecs,
  parseInternalUrl,
  prefixedGroups,
  relativeFileHref,
  relativeHref,
  sitePageUrl,
  specUrlPath,
} from '../src/generator/hrefs.ts';
import type { Config, SpecConfig } from '../src/generator/types.ts';

const spec = (name: string): SpecConfig => ({ name, refName: name, repo: 'r', path: name, ref: 'main' });
const flat: Pick<Config, 'nav' | 'specs'> = { nav: [{ label: 'A', specs: ['alpha'] }, { label: 'B', specs: ['beta'] }], specs: [spec('alpha'), spec('beta')] };
const prefixed: Pick<Config, 'nav' | 'specs'> = {
  nav: [
    { label: 'A', specs: ['alpha'] },
    { label: 'G', urlPrefix: 'grp', groups: [{ label: 'Sub', specs: ['beta'] }, { label: 'Deep', urlPrefix: 'x/y', specs: ['gamma'] }] },
  ],
  specs: [spec('alpha'), spec('beta'), spec('gamma')],
};

test('sitePageUrl: /<spec>/<page>/ plus #anchor', () => {
  assert.equal(sitePageUrl(flat, { spec: 'alpha', page: 'rules' }), '/alpha/rules/');
  assert.equal(sitePageUrl(flat, { spec: 'alpha', page: 'rules', anchor: 'X' }), '/alpha/rules/#X');
});

test('specUrlPath: urlPrefix of every enclosing nav group, outer first, then the spec name', () => {
  assert.equal(specUrlPath(prefixed, 'alpha'), '/alpha');
  assert.equal(specUrlPath(prefixed, 'beta'), '/grp/beta');
  assert.equal(specUrlPath(prefixed, 'gamma'), '/grp/x/y/gamma');
  assert.equal(specUrlPath(prefixed, 'outside'), '/outside');
  assert.equal(sitePageUrl(prefixed, { spec: 'beta', page: 'intro', anchor: 'x' }), '/grp/beta/intro/#x');
});

test('prefixedGroups: groups with a urlPrefix and their full paths', () => {
  assert.deepEqual(
    prefixedGroups(prefixed.nav).map((g) => [g.group.label, g.path]),
    [
      ['G', '/grp'],
      ['Deep', '/grp/x/y'],
    ],
  );
});

test('movedSpecs: old and new roots of the specs a urlPrefix moved', () => {
  assert.deepEqual(movedSpecs(flat), []);
  assert.deepEqual(movedSpecs(prefixed), [
    { spec: 'beta', from: '/beta/', to: '/grp/beta/' },
    { spec: 'gamma', from: '/gamma/', to: '/grp/x/y/gamma/' },
  ]);
});

test('relativeHref: same page -> #anchor', () => {
  assert.equal(relativeHref('/alpha/rules/', '/alpha/rules/#X'), '#X');
});

test('relativeHref: same spec -> ../page/', () => {
  assert.equal(relativeHref('/alpha/rules/', '/alpha/overview/'), '../overview/');
});

test('relativeHref: other spec -> ../../spec/page/#anchor', () => {
  assert.equal(relativeHref('/alpha/rules/', '/beta/intro/#11-terms'), '../../beta/intro/#11-terms');
});

test('relativeHref: across URL prefixes', () => {
  assert.equal(relativeHref('/grp/beta/intro/', '/alpha/rules/'), '../../../alpha/rules/');
  assert.equal(relativeHref('/grp/beta/intro/', '/grp/x/y/gamma/a/#b'), '../../x/y/gamma/a/#b');
});

test('relativeHref: from the root', () => {
  assert.equal(relativeHref('/', '/alpha/rules/'), 'alpha/rules/');
});

test('relativeHref: same page without anchor -> ./', () => {
  assert.equal(relativeHref('/alpha/rules/', '/alpha/rules/'), './');
});

test('relativeFileHref: between files of the site', () => {
  assert.equal(relativeFileHref('/alpha.md', '/beta.md#x'), './beta.md#x');
  assert.equal(relativeFileHref('/grp/beta.md', '/grp/other.md'), './other.md');
  assert.equal(relativeFileHref('/grp/beta.md', '/alpha.md#x'), '../alpha.md#x');
  assert.equal(relativeFileHref('/alpha.md', '/grp/beta.md'), './grp/beta.md');
  assert.equal(relativeFileHref('/llms-full.txt', '/grp/x/y/gamma.md'), './grp/x/y/gamma.md');
  assert.equal(relativeFileHref('/grp/x/y/gamma.md', '/grp/beta.md'), '../../beta.md');
});

test('parseInternalUrl accepts <spec URL path>/<page>/(#anchor)? of a configured spec only', () => {
  assert.deepEqual(parseInternalUrl(flat, '/alpha/rules/'), { spec: 'alpha', page: 'rules' });
  assert.deepEqual(parseInternalUrl(flat, '/alpha/rules/#21-ids'), { spec: 'alpha', page: 'rules', anchor: '21-ids' });
  assert.equal(parseInternalUrl(flat, '/alpha/rules'), undefined);
  assert.equal(parseInternalUrl(flat, '/alpha/'), undefined);
  assert.equal(parseInternalUrl(flat, '/alpha/rules/extra/'), undefined);
  assert.equal(parseInternalUrl(flat, '/nope/rules/'), undefined);
  assert.equal(parseInternalUrl(flat, 'https://example.com/a/b/'), undefined);
  assert.equal(parseInternalUrl(flat, '/alpha/rules/#'), undefined);
});

test('parseInternalUrl: specs under a urlPrefix', () => {
  assert.deepEqual(parseInternalUrl(prefixed, '/grp/beta/intro/#x'), { spec: 'beta', page: 'intro', anchor: 'x' });
  assert.deepEqual(parseInternalUrl(prefixed, '/grp/x/y/gamma/a/'), { spec: 'gamma', page: 'a' });
  assert.equal(parseInternalUrl(prefixed, '/beta/intro/'), undefined);
  assert.equal(parseInternalUrl(prefixed, '/grp/intro/'), undefined);
});
