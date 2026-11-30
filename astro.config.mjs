// @ts-check
import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import mermaid from 'astro-mermaid';
import starlightSidebarTopics from 'starlight-sidebar-topics';
import { parse } from 'yaml';
import { reviewHead } from './src/site/review.ts';

const root = new URL('./', import.meta.url);

/**
 * Settings written by the generator: title, resolved site URL and one sidebar topic per family. Absent when the
 * generator has not run yet, so `astro dev` still starts (with the config's title and URL, and no topics).
 * @type {{ title: string, site: string, topics: import('starlight-sidebar-topics').StarlightSidebarTopicsUserConfig, redirects: Record<string, string> } | undefined}
 */
const generated = (() => {
  const file = new URL('src/generated/astro.json', root);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
})();

const config = generated ? {} : (parse(readFileSync(new URL('specs.config.yaml', root), 'utf8')) ?? {});

// The generator resolves the URL (--site-url, then LINGODATA_SITE_URL, then site.url) and llms.txt uses it, so the
// Astro `site` takes the same value. A different LINGODATA_SITE_URL here would make the two disagree.
const envSite = process.env.LINGODATA_SITE_URL;
if (generated && envSite !== undefined && envSite !== generated.site) {
  throw new Error(
    `LINGODATA_SITE_URL is "${envSite}" but the generator used "${generated.site}" (src/generated/astro.json). ` +
      'Run the generator again with the same URL (bun run generate, or bun run build).',
  );
}
const site = generated ? generated.site : (envSite ?? config.site?.url ?? '');
const topics = generated?.topics ?? [];

// Review build (LINGODATA_REVIEW=1 with LINGODATA_HYPOTHESIS_GROUP): Hypothesis on every page; otherwise nothing.
const review = reviewHead(process.env, site);
for (const w of review.warnings) console.warn(`[lingodata] ${w}`);

export default defineConfig({
  ...(site ? { site } : {}),
  // Spec roots (/ecson, /crud/base) and urlPrefix group roots (/crud) to their first page: a static page with meta
  // refresh and canonical link. The old URLs of moved specs are redirect pages the generator writes to public/.
  redirects: generated?.redirects ?? {},
  integrations: [
    mermaid(),
    starlight({
      title: generated?.title ?? config.site?.title ?? 'LingoData',
      // The home page uses the splash template (no sidebar), so it belongs to no topic and needs no `exclude`.
      plugins: topics.length > 0 ? [starlightSidebarTopics(topics)] : [],
      components: {
        Footer: './src/components/Footer.astro',
        // Spec selector in the header (and at the top of the mobile menu); it reads the plugin's data, so only with topics.
        ...(topics.length > 0 ? { Header: './src/components/Header.astro', Sidebar: './src/components/Sidebar.astro' } : {}),
      },
      head: review.head,
      customCss: ['./src/styles/lingodata.css'],
    }),
  ],
});
