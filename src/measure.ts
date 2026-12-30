import type { Case } from './cases.ts';
import { withoutDirectives } from './cases.ts';
import type { Run } from './clients/index.ts';
import { send } from './http.ts';
import type { Expected, Outcome, Verdict } from './verdict.ts';
import { judge, same, worst } from './verdict.ts';

/** Some failures depend on how the server happens to group its parts, so one run proves nothing. */
export const RUNS = Number(process.env['RUNS'] ?? 10);

export type Counts = Partial<Record<Outcome, number>>;
export interface Measured extends Verdict {
  /** Every outcome that was seen; `outcome` is the worst of them. */
  counts: Counts;
}

export async function repeat<T extends Verdict>(once: () => Promise<T>): Promise<{ runs: T[]; measured: Measured }> {
  const runs: T[] = [];
  for (let i = 0; i < RUNS; i++) runs.push(await once());
  const counts: Counts = {};
  for (const { outcome } of runs) counts[outcome] = (counts[outcome] ?? 0) + 1;
  const { outcome, detail } = worst(runs);
  return { runs, measured: { outcome, ...(detail ? { detail } : {}), counts } };
}

/** The server has to know the right answer without the directive, or a difference later would mean nothing. */
export async function expectedFrom(url: string, { query, data, first, errorPaths = [] }: Case): Promise<Expected> {
  const { json, text } = await send(url, { body: { query: withoutDirectives(query) } });
  const plainAnswer = (json ?? {}) as { data?: unknown; errors?: { path?: unknown }[] };
  const paths = (plainAnswer.errors ?? []).map(({ path }) => path);
  if (!same(plainAnswer.data, data) || !same(paths, errorPaths))
    throw new Error(`wrong answer without the directive to ${query}: ${text.slice(0, 300)}`);
  return { data, first, errorPaths };
}

export const measurePair = async (run: Run, url: string, { query }: Case, expected: Expected): Promise<Measured> =>
  (await repeat(async () => judge(await run(url, query), expected))).measured;

export const show = ({ outcome, counts }: Measured): string =>
  Object.keys(counts).length > 1
    ? Object.entries(counts).map(([name, count]) => `${name} ${count}/${RUNS}`).join(', ')
    : outcome;
