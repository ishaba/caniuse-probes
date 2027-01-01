import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { probeServer } from './probe.ts';
import type { Probe } from './probes.ts';
import type { ServerId } from './servers.ts';
import { specOf } from './servers.ts';

const ROOT = join(import.meta.dirname, '..');

interface Search {
  server: ServerId;
  feature: string;
  from: string;
  before?: string;
  dependencies?: Record<string, string>;
}
const graphql16 = { graphql: '16' };
const graphql17 = { graphql: '17' };
const SEARCHES: Search[] = [
  { server: 'graphql-yoga', feature: 'graphql-response+json', from: '3.0.0', dependencies: graphql16 },
  { server: 'graphql-yoga', feature: 'http-query', from: '5.0.0', dependencies: graphql16 },
  { server: 'graphql-yoga', feature: 'on-error', from: '6.0.0', dependencies: graphql16 },
  // Apollo Server 6 needs GraphQL.js 17.
  {
    server: 'apollo-server',
    feature: 'graphql-response+json',
    from: '4.0.0',
    before: '6.0.0',
    dependencies: graphql16,
  },
  { server: 'mercurius', feature: 'http-query', from: '16.0.0', dependencies: graphql16 },
  { server: 'mercurius', feature: 'defer', from: '16.0.0', dependencies: graphql17 },
  { server: 'hot-chocolate', feature: 'stream', from: '15.1.23' },
];

export const isOlder = (a: string, b: string): boolean => {
  const [x, y] = [a, b].map((version) => version.split('.').map(Number)) as [number[], number[]];
  const i = x.findIndex((part, index) => part !== y[index]);
  return i >= 0 && x[i]! < y[i]!;
};

async function releasesOf(server: ServerId): Promise<string[]> {
  const spec = specOf(server);
  if (spec.runtime === 'node')
    return JSON.parse(
      execFileSync('npm', ['view', spec.package ?? server, 'versions', '--json'], {
        encoding: 'utf8',
        maxBuffer: 1 << 26,
      }),
    ) as string[];
  const index = await fetch('https://api.nuget.org/v3-flatcontainer/hotchocolate.aspnetcore/index.json');
  return ((await index.json()) as { versions: string[] }).versions;
}

/** Binary search, so it assumes that the answer changes at most once in the range. */
export async function findChange<T>(releases: readonly string[], ask: (release: string) => Promise<T>) {
  let [low, high] = [0, releases.length - 1];
  const oldest = await ask(releases[low]!);
  if ((await ask(releases[high]!)) === oldest) return undefined;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if ((await ask(releases[middle]!)) === oldest) low = middle;
    else high = middle;
  }
  return { last: releases[low]!, first: releases[high]! };
}

async function main(): Promise<void> {
  const rows = [];
  for (const { server, feature, from, before, dependencies } of SEARCHES) {
    const claims = JSON.parse(readFileSync(join(ROOT, `caniuse-data/projects/${server}.json`), 'utf8')) as {
      features: Record<string, { since: string } | undefined>;
    };
    const releases = (await releasesOf(server))
      .filter(
        (version) =>
          /^\d+\.\d+\.\d+$/.test(version) && !isOlder(version, from) && !(before && !isOlder(version, before)),
      )
      .sort((a, b) => (a === b ? 0 : isOlder(a, b) ? -1 : 1));
    const tried: Record<string, Probe['verdict']> = {};
    const installed: Record<string, Record<string, string>> = {};
    const change = await findChange(releases, async (version) => {
      const probed = await probeServer(server, { version, ...(dependencies ? { dependencies } : {}) }, [feature]);
      const { verdict, evidence } = probed.features[feature] as Probe;
      if (verdict === 'error') throw new Error(`${server} ${version} ${feature}: ${evidence}`);
      installed[version] = probed.packages ?? {};
      return (tried[version] = verdict);
    });
    const caniuse = claims.features[feature]?.since;
    rows.push({
      server,
      feature,
      caniuse,
      caniuseVersionExists: releases.includes(caniuse?.split(' ')[0] ?? ''),
      range: [releases[0], releases.at(-1)],
      change,
      tried,
      installed,
    });
    const answer = change
      ? `${tried[change.last]} in ${change.last}, ${tried[change.first]} in ${change.first}`
      : `${tried[releases[0]!]} everywhere from ${releases[0]}`;
    console.log(
      `${server} ${feature}: ${answer} (caniuse: ${caniuse}; ${Object.keys(tried).length} of ${releases.length} releases run)`,
    );
  }
  writeFileSync(
    join(ROOT, 'results/since.json'),
    `${JSON.stringify({ date: new Date().toISOString(), rows }, null, 1)}\n`,
  );
}

if (import.meta.main) await main();
