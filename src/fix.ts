import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { cases } from './cases.ts';
import type { ClientModule } from './clients/urql.ts';
import { urql } from './clients/urql.ts';
import { withServer } from './lab.ts';
import type { Measured } from './measure.ts';
import { RUNS, expectedFrom, measurePair, show } from './measure.ts';
import type { ServerId } from './servers.ts';
import { serverIds, specOf } from './servers.ts';

const ROOT = join(import.meta.dirname, '..');
const REPOSITORY = 'https://github.com/urql-graphql/urql.git';
const COMMIT = 'e8c80b4609f30e74f32cb312cace691f3336f53b';
/** Every patch alone and both together, so that it is known what each of them does. */
const VARIANTS = {
  none: [],
  accept: ['2-urql-accept.patch'],
  items: ['1-urql-streamed-items.patch'],
  both: ['1-urql-streamed-items.patch', '2-urql-accept.patch'],
} as const;
export type Variant = keyof typeof VARIANTS;

export interface FixRow {
  server: ServerId;
  case: string;
  variants: Record<Variant, Measured>;
}

async function urqlFrom(variant: Variant): Promise<ClientModule> {
  const dir = join(ROOT, 'installs/urql', variant);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, stdio: 'pipe' });
  if (!existsSync(join(dir, '.git'))) {
    mkdirSync(dir, { recursive: true });
    git('clone', '--quiet', '--no-checkout', '--filter=blob:none', REPOSITORY, '.');
  }
  git('checkout', '--quiet', '--force', COMMIT);
  // The patches add new files, and checkout leaves those behind from the previous run.
  git('clean', '--quiet', '--force', '-d');
  for (const patch of VARIANTS[variant]) git('apply', join(ROOT, 'fixes', patch));
  const outfile = join(dir, 'core.mjs');
  await build({
    entryPoints: [join(dir, 'packages/core/src/index.ts')],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    // The dependencies of the released package, so that only urql's own code differs.
    nodePaths: [join(ROOT, 'node_modules')],
    logLevel: 'error',
  });
  return (await import(outfile)) as ClientModule;
}

async function main(): Promise<void> {
  const variants = Object.keys(VARIANTS) as Variant[];
  const modules = await Promise.all(
    variants.map(async (variant) => [variant, urql(fetch, await urqlFrom(variant))] as const),
  );
  const rows: FixRow[] = [];
  const versions: Record<string, string> = {};
  const packages: Record<string, Record<string, string>> = {};
  for (const server of serverIds.filter((id) => !specOf(id).control))
    await withServer(server, async (running) => {
      versions[server] = running.version;
      if (running.packages) packages[server] = running.packages;
      console.log(`\n${specOf(server).name} ${running.version}`);
      for (const query of cases) {
        const expected = await expectedFrom(running.url, query);
        const measured: [Variant, Measured][] = [];
        for (const [variant, run] of modules)
          measured.push([variant, await measurePair(run, running.url, query, expected)]);
        rows.push({ server, case: query.id, variants: Object.fromEntries(measured) as Record<Variant, Measured> });
        console.log(
          `  ${query.id.padEnd(20)} ${measured.map(([variant, row]) => `${variant}: ${show(row)}`.padEnd(22)).join(' ')}`,
        );
      }
    });
  const result = {
    date: new Date().toISOString(),
    node: process.version,
    runs: RUNS,
    commit: COMMIT,
    versions,
    packages,
    rows,
  };
  writeFileSync(join(ROOT, 'results/fix.json'), `${JSON.stringify(result, null, 1)}\n`);
}

await main();
// urql keeps timers alive.
process.exit(0);
