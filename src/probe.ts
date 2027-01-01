// Usage: node src/probe.ts [server[@version] ...]
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Target } from './lab.ts';
import { withServer } from './lab.ts';
import type { Probe } from './probes.ts';
import { probes } from './probes.ts';
import type { ServerId } from './servers.ts';
import { parseTarget, serverIds, specOf } from './servers.ts';

const ROOT = join(import.meta.dirname, '..');

type Claim = 'yes' | 'no' | 'partial' | 'unknown' | 'not applicable';
interface Entry {
  since: string;
  note?: string;
}
type Agreement = 'agrees' | 'differs' | 'fills a gap' | 'not comparable';

/** The same reading of `since` as in caniuse's own `support.kt`: an empty string is "supported, version not given". */
export function claimOf(entry: Entry | undefined): Claim {
  if (!entry || entry.since === '?') return 'unknown';
  if (entry.since === '-') return 'no';
  if (entry.since === 'n/a') return entry.note?.includes('Provided by') ? 'yes' : 'not applicable';
  return entry.since.endsWith('(partial)') ? 'partial' : 'yes';
}
export function compare(claim: Claim, measured: Probe['verdict']): Agreement {
  if (claim === 'not applicable' || measured === 'error') return 'not comparable';
  if (claim === 'unknown') return 'fills a gap';
  return claim === measured ? 'agrees' : 'differs';
}

export const probeServer = (id: ServerId, target: Target = {}, names = Object.keys(probes)) =>
  withServer(
    id,
    async ({ url, version, packages }) => {
      const features: Record<string, Probe> = {};
      for (const name of names) {
        try {
          features[name] = await probes[name]!(url);
        } catch (error) {
          features[name] = { verdict: 'error', evidence: String(error) };
        }
      }
      return { server: id, version, ...(packages ? { packages } : {}), features };
    },
    target,
  );

function claimsFor(id: ServerId): Record<string, Entry> {
  if (specOf(id).control) return {};
  const file = readFileSync(join(ROOT, 'caniuse-data/projects', `${id}.json`), 'utf8');
  return (JSON.parse(file) as { features: Record<string, Entry> }).features;
}

async function main(wanted: string[]): Promise<void> {
  const results = [];
  const totals: Partial<Record<Agreement, number>> = {};
  for (const [id, target] of (wanted.length ? wanted : serverIds).map(parseTarget)) {
    const measured = await probeServer(id, target);
    const claims = claimsFor(id);
    const control = specOf(id).control === true;
    const features = Object.fromEntries(
      Object.entries(measured.features).map(([name, probe]) => {
        const claim = claimOf(claims[name]);
        return [
          name,
          {
            ...probe,
            ...(control ? {} : { claim, since: claims[name]?.since, result: compare(claim, probe.verdict) }),
          },
        ];
      }),
    );
    results.push({ ...measured, features });
    console.log(`\n${specOf(id).name} ${measured.version}${control ? ' (control: supports nothing new)' : ''}`);
    for (const [name, probe] of Object.entries(features)) {
      const { result, claim } = probe as { result?: Agreement; claim?: Claim };
      if (result) totals[result] = (totals[result] ?? 0) + 1;
      const mark = result === undefined || result === 'agrees' ? '' : `  <- caniuse: ${claim}, ${result}`;
      console.log(`  ${name.padEnd(34)} ${probe.verdict}${probe.detail ? ` (${probe.detail})` : ''}${mark}`);
    }
  }
  console.log('\n', totals);
  if (!wanted.length)
    writeFileSync(
      join(ROOT, 'results/features.json'),
      `${JSON.stringify({ date: new Date().toISOString(), node: process.version, caniuse: readFileSync(join(ROOT, 'caniuse-data/COMMIT'), 'utf8').trim(), totals, results }, null, 1)}\n`,
    );
}

if (import.meta.main) await main(process.argv.slice(2));
