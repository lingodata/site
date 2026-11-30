// Runs the `*.test.ts` files of a directory (default: test) with the runtime's own runner: `node --test` under Node,
// `bun test` under Bun. Lets `bun run test` work on a machine with only Bun, where `node` is Bun itself.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'test';
// `bun test` reads an argument without `./` as a name filter, not a path.
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.test.ts'))
  .sort()
  .map((f) => `./${join(dir, f)}`);
const args = process.versions.bun === undefined ? ['--test', ...files] : ['test', ...files];
const r = spawnSync(process.execPath, args, { stdio: 'inherit' });
process.exitCode = r.status ?? 1;
