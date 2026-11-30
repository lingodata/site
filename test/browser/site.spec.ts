/// <reference lib="dom" />
// Browser tests of the built site. Projects: `desktop` (1280×800) and `mobile` (Pixel 7, touch).
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const settings = JSON.parse(readFileSync('src/generated/astro.json', 'utf8')) as {
  title: string;
  site: string;
  topics: { label: string; link: string }[];
  redirects: Record<string, string>;
  movedRedirects: Record<string, string>;
};
const specs = JSON.parse(readFileSync('src/generated/specs.json', 'utf8')) as { name: string; version: string; status: string; link: string; markdown: string }[];

const headerMenu = (page: Page) => page.locator('[data-topics-menu="ld-topics-header"]');
const mobileMenu = (page: Page) => page.locator('[data-topics-menu="ld-topics-mobile"]');
/** Links of the current topic's sidebar (the selector inside the mobile menu left out). */
const sidebarLinks = (page: Page) => page.locator('#starlight__sidebar ul.top-level a');

test.describe('spec selector, desktop', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'desktop only'));

  test('sits in the header next to the site title, not in the sidebar', async ({ page }) => {
    await page.goto('/ecson/introduction/');
    const menu = headerMenu(page);
    await expect(menu).toBeVisible();
    await expect(page.locator('header .title-group .site-title')).toHaveText('LingoData');
    await expect(page.locator('header .title-group [data-topics-menu]')).toHaveCount(1);
    await expect(mobileMenu(page)).toBeHidden();
    const button = menu.getByRole('button', { name: 'Specification: ECSON' });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(button).toHaveAttribute('aria-controls', 'ld-topics-header-list');
  });

  test('opens with a click, lists every topic, marks the current one and closes on outside click', async ({ page }) => {
    await page.goto('/ecson/introduction/');
    const menu = headerMenu(page);
    await menu.getByRole('button').click();
    await expect(menu.getByRole('button')).toHaveAttribute('aria-expanded', 'true');
    const links = menu.getByRole('link');
    await expect(links).toHaveText(settings.topics.map((t) => t.label));
    for (const [i, t] of settings.topics.entries()) await expect(links.nth(i)).toHaveAttribute('href', t.link);
    await expect(menu.locator('a[aria-current="true"]')).toHaveText('ECSON');
    await page.locator('main h1').click();
    await expect(menu.getByRole('list')).toBeHidden();
    await expect(menu.getByRole('button')).toHaveAttribute('aria-expanded', 'false');
  });

  test('works with the keyboard: arrows, Home/End, Escape, Tab out', async ({ page }) => {
    await page.goto('/ecson/introduction/');
    const menu = headerMenu(page);
    const button = menu.getByRole('button');
    await button.focus();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('list')).toBeVisible();
    await expect(menu.getByRole('link', { name: 'ECSON' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('link', { name: 'ESType' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(menu.getByRole('link', { name: 'CRUD API' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('link', { name: 'ECSON' })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(menu.getByRole('link', { name: 'ECSON' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu.getByRole('list')).toBeHidden();
    await expect(button).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(menu.getByRole('list')).toBeVisible();
    for (let i = 0; i <= settings.topics.length; i++) await page.keyboard.press('Tab');
    await expect(menu.getByRole('list')).toBeHidden();
  });

  test('choosing a topic with the keyboard opens it, and the sidebar lists only its sections', async ({ page }) => {
    await page.goto('/ecson/introduction/');
    await headerMenu(page).getByRole('button').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/estype\/introduction\/$/);
    await expect(headerMenu(page).getByRole('button')).toHaveText(/ESType/);
    const hrefs = await sidebarLinks(page).evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThan(1);
    for (const h of hrefs) expect(h).toMatch(/^\/estype\//);
  });

  test('the CRUD API topic keeps its groups in the sidebar', async ({ page }) => {
    await page.goto('/crud/http/overview/');
    await expect(headerMenu(page).getByRole('button')).toHaveText(/CRUD API/);
    for (const group of ['Base', 'Extensions', 'Protocols']) {
      await expect(page.locator('#starlight__sidebar ul.top-level summary').getByText(group, { exact: true })).toBeVisible();
    }
    await expect(page.locator('#starlight__sidebar ul.top-level a[href^="/ecson/"]')).toHaveCount(0);
    const hrefs = await sidebarLinks(page).evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(hrefs.length).toBeGreaterThan(8);
    for (const h of hrefs) expect(h).toMatch(/^\/crud\/(base|async|metadata|relationships|schema|views|http|mcp)\/[^/]+\/$/);
  });

  test('on the home page it shows "Specs", with no current topic', async ({ page }) => {
    await page.goto('/');
    const button = headerMenu(page).getByRole('button');
    await expect(button).toHaveText(/Specs/);
    await button.click();
    await expect(headerMenu(page).getByRole('link')).toHaveCount(settings.topics.length);
    await expect(headerMenu(page).locator('a[aria-current]')).toHaveCount(0);
  });
});

test.describe('spec selector, mobile', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'mobile', 'mobile only'));

  test('on a spec page it lives at the top of the menu, not in the header', async ({ page }) => {
    await page.goto('/ecson/introduction/');
    await expect(headerMenu(page)).toBeHidden();
    await page.locator('.sl-menu-button').click();
    const menu = mobileMenu(page);
    await expect(menu).toBeVisible();
    await menu.getByRole('button', { name: 'Specification: ECSON' }).click();
    await expect(menu.locator('a[aria-current="true"]')).toHaveText('ECSON');
    await menu.getByRole('link', { name: 'CRUD API' }).click();
    await expect(page).toHaveURL(/\/crud\/base\/overview\/$/);
  });

  test('Escape closes the selector, not the whole menu', async ({ page }) => {
    await page.goto('/unquery/introduction/');
    await page.locator('.sl-menu-button').click();
    const button = mobileMenu(page).getByRole('button');
    await button.click();
    await expect(mobileMenu(page).getByRole('list')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(mobileMenu(page).getByRole('list')).toBeHidden();
    await expect(button).toBeVisible();
    await expect(button).toBeFocused();
  });

  test('on the home page (no menu) it is in the header', async ({ page }) => {
    await page.goto('/');
    const menu = headerMenu(page);
    await expect(menu).toBeVisible();
    await menu.getByRole('button').click();
    await menu.getByRole('link', { name: 'UnQuery' }).click();
    await expect(page).toHaveURL(/\/unquery\/introduction\/$/);
  });
});

test.describe('redirects', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'one project is enough'));

  test('every spec root and urlPrefix group has a redirect, generated from the config', () => {
    expect(Object.keys(settings.redirects)).toEqual([...specs.map((s) => s.markdown.replace(/\.md$/, '')), '/crud']);
    expect(settings.redirects['/crud']).toBe(specs.find((s) => s.name === 'base')!.link);
  });

  for (const [from, to] of Object.entries(settings.redirects)) {
    for (const path of [from, `${from}/`]) {
      test(`${path} goes to ${to}`, async ({ page }) => {
        await page.goto(path);
        await page.waitForURL((u) => u.pathname === to);
        await expect(page.locator('main h1')).toBeVisible();
      });
    }
  }

  test('the redirect page has a canonical link to the target on the site URL', async ({ request }) => {
    const html = await (await request.get('/ecson/')).text();
    expect(html).toContain('<meta http-equiv="refresh" content="0;url=/ecson/introduction/">');
    expect(html).toContain(`<link rel="canonical" href="${settings.site}/ecson/introduction/">`);
  });
});

test.describe('old URLs of the CRUD API specs', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'one project is enough'));

  const crud = specs.filter((s) => s.link.startsWith('/crud/'));

  test('every CRUD API spec moved under /crud, with its old root and pages redirected', () => {
    expect(crud.map((s) => s.name)).toEqual(['base', 'async', 'metadata', 'relationships', 'schema', 'views', 'http', 'mcp']);
    for (const s of crud) {
      expect(settings.movedRedirects[`/${s.name}`]).toBe(s.link);
      expect(settings.movedRedirects[`/${s.name}${s.link.slice(`/crud/${s.name}`.length)}`]).toBe(s.link);
    }
    for (const [from, to] of Object.entries(settings.movedRedirects)) if (from.endsWith('/')) expect(to).toBe(`/crud${from}`);
  });

  for (const [from, to] of Object.entries(settings.movedRedirects)) {
    test(`${from} goes to ${to}`, async ({ page }) => {
      await page.goto(from);
      await page.waitForURL((u) => u.pathname === to);
      await expect(page.locator('main h1')).toBeVisible();
    });
  }

  test('an old link to a heading keeps its #hash', async ({ page }) => {
    await page.goto('/base/general-rules/#312-fields');
    await page.waitForURL((u) => u.pathname === '/crud/base/general-rules/');
    expect(new URL(page.url()).hash).toBe('#312-fields');
    await expect(page.locator('[id="312-fields"]')).toBeInViewport();
  });

  test('an old spec root without slash goes to the first page', async ({ page }) => {
    await page.goto('/http');
    await page.waitForURL((u) => u.pathname === '/crud/http/overview/');
  });

  test('the redirect page is not indexed and has a canonical link on the site URL', async ({ request }) => {
    const html = await (await request.get('/base/terminology/')).text();
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain(`<link rel="canonical" href="${settings.site}/crud/base/terminology/">`);
  });
});

test.describe('title', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'one project is enough'));

  test('is LingoData everywhere', async ({ page, request }) => {
    expect(settings.title).toBe('LingoData');
    await page.goto('/');
    await expect(page).toHaveTitle('LingoData: open specifications for data interoperability');
    await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'LingoData');
    await page.goto('/crud/base/overview/');
    await expect(page).toHaveTitle('Base · 1. Overview | LingoData');
    const llms = await (await request.get('/llms.txt')).text();
    expect(llms.startsWith('# LingoData\n')).toBe(true);
    expect(llms).not.toContain('Lingo Data');
  });
});

test.describe('home page', () => {
  test('has the hero, the diagram, one card per family with version and status, examples and the license', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1, name: 'LingoData' })).toBeVisible();
    await expect(page.locator('.hero .tagline')).toContainText('any source, any client, the same language');
    await expect(page.locator('.ld-diagram .ld-node')).toHaveCount(4);
    for (const name of ['ecson', 'estype', 'unquery', 'base']) {
      const s = specs.find((x) => x.name === name)!;
      const card = page.locator(`.ld-spec-card[data-spec="${name}"]`);
      await expect(card).toContainText(`v${s.version}`);
      await expect(card).toContainText(s.status);
      await expect(card.locator('.ld-spec-link a')).toHaveAttribute('href', s.link);
    }
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveText(['ECSON value', 'ESType schema', 'UnQuery filter', 'CRUD over HTTP', 'CRUD over MCP']);
    await tabs.nth(3).click();
    await expect(page.getByRole('tabpanel')).toContainText('GET /orders?status=paid');
    await expect(page.getByRole('link', { name: /lingodata\/unquery/ })).toHaveAttribute('href', 'https://github.com/lingodata/unquery');
    await expect(page.getByRole('heading', { name: 'License' })).toBeVisible();
    await expect(page.locator('.ld-license')).toContainText('Apache License 2.0. Copyright 2026 Gustavo Gondim.');
  });

  test('links to the CRUD API point under /crud, never to the old URLs', async ({ page }) => {
    await page.goto('/');
    const hrefs = await page.locator('main a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href')!));
    const old = /^\/?(base|async|metadata|relationships|schema|views|http|mcp)(\/|\.md|$)/;
    expect(hrefs.filter((h) => old.test(h))).toEqual([]);
    expect(hrefs).toContain('/crud/base/overview/');
    expect(hrefs).toContain('/crud/http/parameters/');
    await expect(page.locator('.ld-diagram a.ld-node-top')).toHaveAttribute('href', '/crud/base/overview/');
  });

  test('does not scroll sideways', async ({ page }) => {
    await page.goto('/');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`text keeps its contrast in the ${scheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      await expect(page.locator('html')).toHaveAttribute('data-theme', scheme);
      // The diagram and the cards use Starlight colors: text and background must differ clearly in both themes.
      const ratio = await page.locator('.ld-diagram .ld-node strong').first().evaluate((el) => {
        const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
        const lum = (c: string) => {
          const [r, g, b] = rgb(c).map((v) => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        let bgEl: Element | null = el;
        let bg = 'rgba(0, 0, 0, 0)';
        while (bgEl && /rgba\(.*, 0\)$/.test(bg)) {
          bg = getComputedStyle(bgEl).backgroundColor;
          bgEl = bgEl.parentElement;
        }
        const [a, b] = [lum(getComputedStyle(el).color), lum(bg)].sort((x, y) => y - x);
        return (a! + 0.05) / (b! + 0.05);
      });
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    });
  }
});
