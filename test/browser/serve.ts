// Web server of the browser tests: builds the site when dist/ is missing, then serves dist/ with `astro preview`.
// Usage: node test/browser/serve.ts <port>. Runs the same steps as `bun run build`, with the current runtime.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const port = process.argv[2] ?? '4391';
const astro = 'node_modules/.bin/astro';
const run = (cmd: string, args: string[]): void => {
  const r = spawnSync(cmd, args, { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (!existsSync('dist/index.html') || !existsSync('src/generated/astro.json')) {
  console.log('[e2e] dist/ missing: building the site first.');
  run(process.execPath, ['src/generator/cli.ts', 'generate']);
  run(astro, ['build']);
  run(process.execPath, ['src/generator/cli.ts', 'check-links', 'dist']);
}
// `--ignore-lock`: a foreground server, not tracked by Astro's preview lock (Astro moves `preview` to the background
// when it detects an AI agent), so Playwright can stop it and several worktrees can serve at once.
run(astro, ['preview', '--ignore-lock', '--host', '127.0.0.1', '--port', port]);
