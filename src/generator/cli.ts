// Command line entry point. Runs under `node` (type stripping) and `bun`.
//   generate [--root <dir>] [--config <file>] [--source-root <dir>] [--site-url <url>]
//   check-links [dist]
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { checkDistLinks } from './check-links.ts';
import { formatReport, generate } from './generate.ts';

const USAGE = `Usage:
  cli.ts generate [--root <dir>] [--config <file>] [--source-root <dir>] [--site-url <url>]
      --root         site repo root to write into (default: current dir)
      --config       config file (default: <root>/specs.config.yaml)
      --source-root  read specs from local checkouts <dir>/<repo> (env LINGODATA_SOURCE_ROOT); default: sparse clones
      --site-url     override site.url of the config (env LINGODATA_SITE_URL)
  cli.ts check-links [dist]   check internal links of the built site (default: dist)`;

class UsageError extends Error {}

const GENERATE_FLAGS = new Set(['--root', '--config', '--source-root', '--site-url']);

function parseFlags(args: string[]): Map<string, string> {
  const flags = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    const eq = arg.indexOf('=');
    const name = eq === -1 ? arg : arg.slice(0, eq);
    if (!GENERATE_FLAGS.has(name)) throw new UsageError(`unknown argument ${arg}`);
    const value = eq === -1 ? args[++i] : arg.slice(eq + 1);
    // An empty --site-url is meaningful: root-relative URLs in llms.txt.
    if (value === undefined || (value === '' && name !== '--site-url')) throw new UsageError(`${name} needs a value`);
    flags.set(name, value);
  }
  return flags;
}

async function runGenerate(args: string[]): Promise<number> {
  const flags = parseFlags(args);
  const rootDir = resolve(flags.get('--root') ?? process.cwd());
  const sourceRoot = flags.get('--source-root') ?? (process.env.LINGODATA_SOURCE_ROOT || undefined);
  // Same precedence as astro.config.mjs, so llms.txt and the Astro `site` always agree.
  const siteUrl = flags.get('--site-url') ?? process.env.LINGODATA_SITE_URL;
  const result = await generate({
    configPath: resolve(flags.get('--config') ?? join(rootDir, 'specs.config.yaml')),
    rootDir,
    sourceRoot,
    siteUrl,
  });
  console.log(formatReport(result));
  if (!result.ok) console.log('generate failed: no outputs written (see src/generated/report.json)');
  return result.ok ? 0 : 1;
}

function runCheckLinks(args: string[]): number {
  if (args.length > 1) throw new UsageError(`unexpected argument ${args[1]}`);
  const dist = resolve(args[0] ?? 'dist');
  if (!existsSync(dist)) {
    console.error(`dist dir not found: ${dist} (run astro build first)`);
    return 1;
  }
  const broken = checkDistLinks(dist);
  for (const b of broken) console.log(`${b.file}: ${b.href} (${b.reason})`);
  console.log(`${broken.length} broken link(s) in ${dist}`);
  return broken.length === 0 ? 0 : 1;
}

async function main(argv: string[]): Promise<number> {
  const [command, ...args] = argv;
  try {
    if (command === 'generate') return await runGenerate(args);
    if (command === 'check-links') return runCheckLinks(args);
    if (command === '--help' || command === '-h') {
      console.log(USAGE);
      return 0;
    }
    throw new UsageError(command === undefined ? 'missing command' : `unknown command ${command}`);
  } catch (e) {
    if (e instanceof UsageError) {
      console.error(`${e.message}\n\n${USAGE}`);
      return 2;
    }
    console.error(e instanceof Error ? (e.stack ?? e.message) : String(e));
    return 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
