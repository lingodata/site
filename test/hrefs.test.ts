import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInternalUrl, relativeHref, sitePageUrl } from '../src/generator/hrefs.ts';

test('sitePageUrl: /<spec>/<page>/ plus #anchor', () => {
  assert.equal(sitePageUrl({ spec: 'alpha', page: 'rules' }), '/alpha/rules/');
  assert.equal(sitePageUrl({ spec: 'alpha', page: 'rules', anchor: 'X' }), '/alpha/rules/#X');
});

test('relativeHref: same page -> #anchor', () => {
  assert.equal(relativeHref('/alpha/rules/', { spec: 'alpha', page: 'rules', anchor: 'X' }), '#X');
});

test('relativeHref: same spec -> ../page/', () => {
  assert.equal(relativeHref('/alpha/rules/', { spec: 'alpha', page: 'overview' }), '../overview/');
});

test('relativeHref: other spec -> ../../spec/page/#anchor', () => {
  assert.equal(
    relativeHref('/alpha/rules/', { spec: 'beta', page: 'intro', anchor: '11-terms' }),
    '../../beta/intro/#11-terms',
  );
});

test('relativeHref: from the root', () => {
  assert.equal(relativeHref('/', { spec: 'alpha', page: 'rules' }), 'alpha/rules/');
});

test('relativeHref: same page without anchor -> ./', () => {
  assert.equal(relativeHref('/alpha/rules/', { spec: 'alpha', page: 'rules' }), './');
});

test('parseInternalUrl accepts /<spec>/<page>/(#anchor)? only', () => {
  assert.deepEqual(parseInternalUrl('/alpha/rules/'), { spec: 'alpha', page: 'rules' });
  assert.deepEqual(parseInternalUrl('/alpha/rules/#21-ids'), { spec: 'alpha', page: 'rules', anchor: '21-ids' });
  assert.equal(parseInternalUrl('/alpha/rules'), undefined);
  assert.equal(parseInternalUrl('/alpha/'), undefined);
  assert.equal(parseInternalUrl('/alpha/rules/extra/'), undefined);
  assert.equal(parseInternalUrl('https://example.com/a/b/'), undefined);
  assert.equal(parseInternalUrl('/alpha/rules/#'), undefined);
});
