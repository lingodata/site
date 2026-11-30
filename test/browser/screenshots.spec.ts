// Screenshots for review, only when LINGODATA_SCREENSHOTS names a directory (for example /tmp/ld-home):
// home in light and dark themes, spec page with the selector open, on desktop and mobile.
import { join } from 'node:path';
import { test } from '@playwright/test';

const dir = process.env.LINGODATA_SCREENSHOTS;

test.describe('screenshots', () => {
  test.skip(!dir, 'set LINGODATA_SCREENSHOTS to a directory to take screenshots');
  // No transitions caught halfway (the selector's caret turns when it opens).
  test.use({ reducedMotion: 'reduce' });

  for (const scheme of ['light', 'dark'] as const) {
    test(`home, ${scheme}`, async ({ page }, info) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      await page.screenshot({ path: join(dir!, `home-${info.project.name}-${scheme}.png`), fullPage: true });
    });
  }

  test('spec page with the selector open', async ({ page }, info) => {
    await page.goto('/ecson/introduction/');
    if (info.project.name === 'mobile') await page.locator('.sl-menu-button').click();
    const id = info.project.name === 'mobile' ? 'ld-topics-mobile' : 'ld-topics-header';
    await page.locator(`[data-topics-menu="${id}"] button`).click();
    await page.screenshot({ path: join(dir!, `selector-${info.project.name}.png`) });
  });
});
