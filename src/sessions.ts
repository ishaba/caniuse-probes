import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ClientId } from './clients/index.ts';
import { clients } from './clients/index.ts';
import type { Measured } from './measure.ts';
import type { Counts } from './outcome.ts';
import { overall } from './outcome.ts';
import type { PairRow, WireRow } from './pairs.ts';
import type { ServerId } from './servers.ts';
import { same } from './verdict.ts';

const FOLDER = join(import.meta.dirname, '../results/pairs');

/**
 * Raise it when a mistake of the suite is corrected and a verdict can change. Older sessions then stay in the folder
 * and no longer count.
 */
export const SUITE = 1;

/** One full run, exactly as it was seen. It is written once and never changed, also if it shows no failure. */
export interface Session {
  suite: number;
  date: string;
  node: string;
  runs: number;
  versions: Record<string, string>;
  packages: Record<string, Record<string, string>>;
  wire: WireRow[];
  pairs: PairRow[];
}

/** What all sessions of the same versions say together. */
export interface Pooled extends PairRow {
  runs: number;
  sessions: number;
  /** Sessions that saw `outcome` at least once. */
  seenIn: number;
}

/** The oldest first. */
export const readSessions = (): Session[] =>
  readdirSync(FOLDER)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(join(FOLDER, name), 'utf8')) as Session)
    .sort((a, b) => a.date.localeCompare(b.date));

export function saveSession(session: Session): void {
  mkdirSync(FOLDER, { recursive: true });
  const name = `${session.date.slice(0, 19).replaceAll(':', '-')}Z.json`;
  writeFileSync(join(FOLDER, name), `${JSON.stringify(session, null, 1)}\n`, { flag: 'wx' });
}

const measuredIn = ({ suite, versions, packages }: Session, server: ServerId, client: ClientId) => ({
  suite,
  server: versions[server],
  client: versions[clients[client].package],
  packages: packages[server],
});

const total = (counts: Counts): number => Object.values(counts).reduce((sum, count) => sum + count, 0);

function together(rows: readonly Measured[]): Measured {
  const counts: Counts = {};
  for (const row of rows)
    for (const [outcome, count] of Object.entries(row.counts) as [keyof Counts, number][])
      counts[outcome] = (counts[outcome] ?? 0) + count;
  const outcome = overall(rows.map((row) => row.counts));
  const { detail } = rows.find((row) => row.outcome === outcome) ?? {};
  return { outcome, ...(detail ? { detail } : {}), counts };
}

/**
 * The verdict on every pair of the latest session: all runs in all sessions of the same versions. A session without
 * a failure cannot take back one that was seen, and a failure of one version says nothing about the next.
 */
export function pool(sessions: readonly Session[]): Pooled[] {
  const latest = sessions.at(-1);
  if (!latest) return [];
  return latest.pairs.map(({ server, client, case: id }) => {
    const measured = measuredIn(latest, server, client);
    const rows = sessions
      .filter((session) => same(measuredIn(session, server, client), measured))
      .flatMap(({ pairs }) => pairs.filter((row) => row.server === server && row.client === client && row.case === id));
    const remedies = rows.flatMap(({ remedy }) => remedy ?? []);
    const { outcome, detail, counts } = together(rows);
    const { expected } = rows.find((row) => row.outcome === outcome) ?? {};
    const row = {
      server,
      client,
      case: id,
      outcome,
      counts,
      ...(detail ? { detail } : {}),
      ...(expected ? { expected } : {}),
    };
    return {
      ...row,
      ...(remedies.length ? { remedy: together(remedies) } : {}),
      runs: total(row.counts),
      sessions: rows.length,
      seenIn: rows.filter(({ counts }) => counts[row.outcome]).length,
    };
  });
}

/** The sessions that count. Older ones were measured with a mistake of the suite that has been corrected since. */
export function current(sessions: readonly Session[]): Session[] {
  const counted = sessions.filter(({ suite }) => suite === SUITE);
  if (!counted.length) throw new Error(`no session of suite ${SUITE} in results/pairs: run \`npm run pairs\` first`);
  return counted;
}

/** What the latest session changed. A difference is news to look at, and never a reason to drop the session. */
export function changes(sessions: readonly Session[]): { before: Pooled; after: Pooled }[] {
  const earlier = pool(sessions.slice(0, -1));
  return pool(sessions).flatMap((after) => {
    const before = earlier.find(
      (row) => row.server === after.server && row.client === after.client && row.case === after.case,
    );
    return before && before.outcome !== after.outcome ? [{ before, after }] : [];
  });
}
