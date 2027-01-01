// Usage: node src/pairs.ts [server ...]
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Case } from './cases.ts';
import { cases } from './cases.ts';
import { LONGEST_MESSAGE } from './clients/collect.ts';
import type { ClientId } from './clients/index.ts';
import { clientIds, clients } from './clients/index.ts';
import { send } from './http.ts';
import type { Target } from './lab.ts';
import { withServer } from './lab.ts';
import type { Measured } from './measure.ts';
import { RUNS, expectedFrom, measurePair, repeat, show } from './measure.ts';
import { WORDS, isRight, isWorse } from './outcome.ts';
import type { ServerId } from './servers.ts';
import { parseTarget, serverIds, specOf } from './servers.ts';
import { SUITE, changes, readSessions, saveSession } from './sessions.ts';
import type { Expected } from './verdict.ts';
import { judge, plain, worst } from './verdict.ts';
import type { Answered, Part } from './wire.ts';
import { EITHER, FORMATS, RENAMED, assemble, errorsOf, formatOf, isCutOff, splitParts } from './wire.ts';

const ROOT = join(import.meta.dirname, '..');

/** What the servers are asked for. `renamed` is `v0.1` by its other name, `either` is `v0.2` or `v0.1`. */
export const REQUESTS = { ...FORMATS, renamed: RENAMED, either: EITHER };
export type Request = keyof typeof REQUESTS;

export interface WireRow extends Measured {
  server: ServerId;
  case: string;
  asked: Request;
  answered: Answered[];
  /** One response, as evidence for the worst outcome. */
  parts: Part[] | string;
}
export interface PairRow extends Measured {
  server: ServerId;
  client: ClientId;
  case: string;
  expected?: unknown;
  /** The same pair with another `Accept` header: for every query, as soon as one of them is not right. */
  remedy?: Measured;
}

/** The server alone, read by the reference client in `wire.ts`. */
export async function readWire(url: string, query: string, asked: Request, expected: Expected) {
  const refused = (detail: string, parts: Part[] | string) => ({
    outcome: 'refused' as const,
    detail: detail.slice(0, LONGEST_MESSAGE),
    parts,
  });
  let answer;
  try {
    answer = await send(url, { body: { query }, accept: `${REQUESTS[asked]}, application/json;q=0.1` });
  } catch (error) {
    return refused(`the server broke the connection: ${String(error)}`, '');
  }
  const { status, type, text, arrivals } = answer;
  if (status >= 400) return refused(text, `HTTP ${status}`);
  try {
    const parts = splitParts(type, text);
    if (isCutOff(parts)) return refused('the response was cut off', parts);
    const snapshots = parts.map((part, i) => ({
      at: (arrivals.find((arrival) => splitParts(type, arrival.text, false).length > i) ?? arrivals.at(-1))?.at ?? 0,
      data: assemble(parts.slice(0, i + 1)),
      errors: errorsOf(part),
    }));
    return { ...judge({ snapshots, finished: true }, expected), answered: formatOf(parts), parts };
  } catch (error) {
    return refused(`the response cannot be read: ${String(error)}`, text);
  }
}

export async function measure(id: ServerId, target: Target = {}, only: readonly Case[] = cases) {
  return withServer(
    id,
    async ({ url, version, packages }) => {
      const wire: WireRow[] = [];
      const pairs: PairRow[] = [];
      const known = new Map<string, { one: Case; expected: Expected }>();
      for (const one of only) {
        const expected = await expectedFrom(url, one);
        known.set(one.id, { one, expected });
        const at = { server: id, case: one.id };
        for (const asked of Object.keys(REQUESTS) as Request[]) {
          const { runs, measured } = await repeat(() => readWire(url, one.query, asked, expected));
          const answered = [...new Set(runs.flatMap((run) => ('answered' in run ? [run.answered] : [])))];
          wire.push({ ...at, asked, ...measured, answered, parts: worst(runs).parts });
        }
        for (const client of clientIds) {
          const { run } = clients[client];
          const row: PairRow = { ...at, client, ...(await measurePair(run, url, one, expected)) };
          if (!isRight(row)) row.expected = plain(expected.data);
          pairs.push(row);
        }
      }
      for (const client of clientIds) {
        const rows = pairs.filter((row) => row.client === client);
        if (rows.every(isRight)) continue;
        for (const row of rows) {
          const { one, expected } = known.get(row.case)!;
          row.remedy = await measurePair(clients[client].remedy.run, url, one, expected);
        }
      }
      return { version, packages, wire, pairs };
    },
    target,
  );
}

async function main(wanted: string[]): Promise<void> {
  const versions: Record<string, string> = {};
  const packages: Record<string, Record<string, string>> = {};
  const wire: WireRow[] = [];
  const pairs: PairRow[] = [];
  const pinned = serverIds.filter((server) => !specOf(server).control);
  for (const [id, target] of (wanted.length ? wanted : pinned).map(parseTarget)) {
    const measured = await measure(id, target);
    versions[id] = measured.version;
    if (measured.packages) packages[id] = measured.packages;
    wire.push(...measured.wire);
    pairs.push(...measured.pairs);
    console.log(`\n${specOf(id).name} ${measured.version}`);
    for (const row of measured.wire.filter(({ asked, answered }) =>
      answered.some(
        (format) => format !== 'whole' && asked !== 'unnamed' && format !== (asked === 'renamed' ? 'v0.1' : asked),
      ),
    ))
      console.log(`  ${row.case}: asked for ${row.asked}, answered in ${row.answered.join(', ')}`);
    for (const row of measured.pairs)
      if (!isRight(row) || (row.remedy && isWorse(row.remedy, row)))
        console.log(
          `  ${row.client.padEnd(12)} ${row.case.padEnd(14)} ${show(row).padEnd(34)} with another Accept: ${row.remedy ? show(row.remedy) : ''}`,
        );
  }
  for (const { package: name } of Object.values(clients))
    versions[name] = (
      JSON.parse(readFileSync(join(ROOT, 'node_modules', name, 'package.json'), 'utf8')) as { version: string }
    ).version;
  if (wanted.length) return;
  const date = new Date().toISOString();
  saveSession({ suite: SUITE, date, node: process.version, runs: RUNS, versions, packages, wire, pairs });
  for (const { before, after } of changes(readSessions()))
    console.log(
      `\nCHANGED ${after.client} ${after.server} ${after.case}: was ${WORDS[before.outcome]} in ${before.counts[before.outcome]} of ${before.runs} runs, now ${WORDS[after.outcome]} in ${after.counts[after.outcome]} of ${after.runs}`,
    );
}

if (import.meta.main) {
  await main(process.argv.slice(2));
  // urql and Relay keep timers alive.
  process.exit(0);
}
