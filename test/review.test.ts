import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewHead } from '../src/site/review.ts';

const CONFIG = '{"openSidebar":true,"showHighlights":"always","group":"myRNybBr","groupsAllowlist":["myRNybBr"]}';

test('review mode off: no head entries and no warning when LINGODATA_REVIEW is unset, empty or 0', () => {
  for (const env of [{}, { LINGODATA_REVIEW: '' }, { LINGODATA_REVIEW: '0', LINGODATA_HYPOTHESIS_GROUP: 'myRNybBr' }]) {
    assert.deepEqual(reviewHead(env, 'https://x.test/'), { head: [], warnings: [] }, JSON.stringify(env));
  }
});

test('review mode on: the Hypothesis config (single focused group) and the embed script', () => {
  const r = reviewHead({ LINGODATA_REVIEW: '1', LINGODATA_HYPOTHESIS_GROUP: 'myRNybBr' }, 'https://x.test/');
  assert.deepEqual(r, {
    head: [
      { tag: 'script', attrs: { type: 'application/json', class: 'js-hypothesis-config' }, content: CONFIG },
      { tag: 'script', attrs: { async: true, src: 'https://hypothes.is/embed.js' } },
    ],
    warnings: [],
  });
});

test('review mode without a group stays off, with a warning', () => {
  const r = reviewHead({ LINGODATA_REVIEW: '1', LINGODATA_HYPOTHESIS_GROUP: '' }, 'https://x.test/');
  assert.deepEqual(r.head, []);
  assert.match(r.warnings.join('\n'), /LINGODATA_HYPOTHESIS_GROUP is empty/);
});

test('review mode without a site URL warns that annotations bind to the serving host', () => {
  const r = reviewHead({ LINGODATA_REVIEW: '1', LINGODATA_HYPOTHESIS_GROUP: 'g1' }, '');
  assert.equal(r.head.length, 2);
  assert.match(r.warnings.join('\n'), /no site URL/);
});

test('invalid LINGODATA_REVIEW or group id is an error', () => {
  assert.throws(() => reviewHead({ LINGODATA_REVIEW: 'yes' }, ''), /LINGODATA_REVIEW must be 1, 0 or empty/);
  assert.throws(() => reviewHead({ LINGODATA_REVIEW: '1', LINGODATA_HYPOTHESIS_GROUP: 'a"</script>' }, ''), /LINGODATA_HYPOTHESIS_GROUP/);
});
