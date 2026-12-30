import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cases } from './cases.ts';
import { clientIds, clients } from './clients/index.ts';
import type { FixRow, Variant } from './fix.ts';
import type { PairRow } from './pairs.ts';
import type { ServerId } from './servers.ts';
import { serverIds, specOf } from './servers.ts';
import type { Outcome } from './verdict.ts';

const ROOT = join(import.meta.dirname, '..');
const read = <T>(path: string): T => JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as T;

interface Pairs {
  date: string;
  runs: number;
  versions: Record<string, string>;
  pairs: PairRow[];
}
interface Features {
  caniuse: string;
  totals: Record<string, number>;
  results: { server: ServerId; version: string; features: Record<string, { verdict: string; detail?: string; since?: string; result?: string }> }[];
}
interface Fix {
  commit: string;
  rows: FixRow[];
}

interface Since {
  rows: { server: ServerId; feature: string; caniuse?: string; caniuseVersionExists: boolean; range: [string, string]; change?: { last: string; first: string }; tried: Record<string, string> }[];
}

const wrongVersions = ({ rows }: Since) =>
  rows
    .filter(({ caniuse, change, tried }) => {
      const appeared = change && tried[change.last] === 'no' ? change.first : undefined;
      return caniuse?.split(' ')[0] !== appeared;
    })
    .map(({ server, feature, caniuse, caniuseVersionExists, range, change, tried }) => ({
      server: specOf(server).name,
      feature,
      site: `since ${caniuse}`,
      measured: change
        ? `worked in ${change.last}, stopped in ${change.first}`
        : `${tried[range[0]] === 'no' ? 'does not work in any release tested from' : 'already works in the oldest release tested,'} ${range[0]}${caniuseVersionExists ? '' : `; ${caniuse} is not among the releases`}`,
      ran: Object.keys(tried).length,
    }));

export function pageData() {
  const { date, runs, versions, pairs } = read<Pairs>('results/pairs.json');
  const features = read<Features>('results/features.json');
  const fix = existsSync(join(ROOT, 'results/fix.json')) ? read<Fix>('results/fix.json') : undefined;
  const since = read<Since>('results/since.json');
  return {
    date: date.slice(0, 10),
    runs,
    cases: cases.map(({ id, checks, directive, query }) => ({ id, checks, directive, query })),
    servers: serverIds
      .filter((id) => !specOf(id).control)
      .map((id) => ({ id, name: specOf(id).name, version: versions[id] })),
    clients: clientIds.map((id) => {
      const { name, package: source, setup, remedy } = clients[id];
      return { id, name, version: versions[source], setup, accept: remedy.accept };
    }),
    pairs: pairs.map(({ server, client, case: id, outcome, counts, detail, expected, remedy }) => ({
      server, client, case: id, outcome, counts, detail, expected,
      remedy: remedy && { outcome: remedy.outcome, counts: remedy.counts },
    })),
    caniuse: {
      commit: features.caniuse,
      totals: features.totals,
      wrongVersions: wrongVersions(since),
      versionsChecked: since.rows.length,
      notable: features.results.flatMap(({ server, version, features: found }) =>
        Object.entries(found)
          .filter(([, { result }]) => result === 'differs' || result === 'fills a gap')
          .map(([feature, { verdict, detail, since, result }]) => ({
            server: specOf(server).name, version, feature, verdict, detail, since, result,
          })),
      ),
    },
    fix: fix && {
      commit: fix.commit,
      rows: fix.rows.map(({ server, case: id, variants }) => ({
        server, case: id,
        ...(Object.fromEntries(Object.entries(variants).map(([name, { outcome }]) => [name, outcome])) as Record<Variant, Outcome>),
      })),
    },
  };
}

if (import.meta.main) {
  // `<` is escaped, so a server's answer can never close the script element.
  const data = JSON.stringify(pageData()).replaceAll('<', '\\u003c');
  const template = readFileSync(join(ROOT, 'src/page.html'), 'utf8');
  writeFileSync(join(ROOT, 'page/index.html'), template.replace('/*DATA*/null', () => data));
  console.log('page/index.html');
}
