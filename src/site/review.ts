// Review build: the Hypothesis client on every page, limited to one private group. Read by astro.config.mjs; kept
// apart (and free of Astro imports) so it runs under the unit tests.

/** A Starlight `head` entry. */
export interface HeadEntry {
  tag: 'script';
  attrs: Record<string, string | boolean>;
  content?: string;
}

const EMBED = 'https://hypothes.is/embed.js';
const GROUP_ID = /^[A-Za-z0-9_-]+$/;

/**
 * Head entries for the review build. On only with `LINGODATA_REVIEW=1` and a group in `LINGODATA_HYPOTHESIS_GROUP`;
 * otherwise no third-party script at all. Annotations bind to the page URL, which Hypothesis takes from the canonical
 * link (Starlight writes it when `site` is set), so a build without a site URL gets a warning.
 */
export function reviewHead(env: Record<string, string | undefined>, site: string): { head: HeadEntry[]; warnings: string[] } {
  const review = env.LINGODATA_REVIEW ?? '';
  if (!['', '0', '1'].includes(review)) throw new Error(`LINGODATA_REVIEW must be 1, 0 or empty (got "${review}")`);
  if (review !== '1') return { head: [], warnings: [] };

  const group = env.LINGODATA_HYPOTHESIS_GROUP ?? '';
  if (group === '') {
    return { head: [], warnings: ['LINGODATA_REVIEW=1 but LINGODATA_HYPOTHESIS_GROUP is empty: review mode is off (no Hypothesis).'] };
  }
  if (!GROUP_ID.test(group)) throw new Error(`LINGODATA_HYPOTHESIS_GROUP must be a Hypothesis group id (letters, digits, - and _; got "${group}")`);

  const warnings =
    site === ''
      ? ['Review build with no site URL: there is no canonical link, so annotations bind to the URL of whatever host serves the pages. Set LINGODATA_SITE_URL.']
      : [];
  // `group` opens the sidebar on the group (the client's direct-linked group); `groupsAllowlist` hides every other one.
  const config = { openSidebar: true, showHighlights: 'always', group, groupsAllowlist: [group] };
  return {
    head: [
      { tag: 'script', attrs: { type: 'application/json', class: 'js-hypothesis-config' }, content: JSON.stringify(config) },
      { tag: 'script', attrs: { async: true, src: EMBED } },
    ],
    warnings,
  };
}
