// Browser tests of the built site (dist/): spec selector, redirects, titles and home page.
// test/browser/serve.ts builds dist/ when it is missing (honoring LINGODATA_SOURCE_ROOT) and serves it with
// `astro preview` on its own port, so several worktrees can run these tests at once.
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.LINGODATA_E2E_PORT ?? 4391);

export default defineConfig({
  testDir: 'test/browser',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://127.0.0.1:${port}` },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // Chromium with a phone viewport and touch: the tests need no WebKit download.
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: `node test/browser/serve.ts ${port}`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
