import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cases } from '../cases.ts';
import { LONGEST_MESSAGE } from '../clients/collect.ts';
import type { ClientId } from '../clients/index.ts';
import { clientIds, clients } from '../clients/index.ts';
import type { FixRow, Variant } from '../fix.ts';
import type { Outcome } from '../outcome.ts';
import { isRight } from '../outcome.ts';
import type { Request, WireRow } from '../pairs.ts';
import type { ServerId } from '../servers.ts';
import { serverIds, specOf } from '../servers.ts';
import type { Pooled } from '../sessions.ts';
import { current, pool, readSessions } from '../sessions.ts';
import type { Answered, Asked, Part } from '../wire.ts';
import type { Json } from './json.ts';

interface Features {
  caniuse: string;
  totals: Record<string, number>;
  results: {
    server: ServerId;
    version: string;
    features: Record<string, { verdict: string; detail?: string; since?: string; result?: string }>;
  }[];
}
interface Fix {
  commit: string;
  rows: FixRow[];
}
interface Since {
  rows: {
    server: ServerId;
    feature: string;
    caniuse?: string;
    caniuseVersionExists: boolean;
    range: [string, string];
    change?: { last: string; first: string };
    tried: Record<string, string>;
  }[];
}

const RESULTS = join(import.meta.dirname, '../../results');
const read = <T>(name: string): T => JSON.parse(readFileSync(join(RESULTS, `${name}.json`), 'utf8')) as T;

/** The format each client setup asks for, as named in the captured responses. `test/clients.test.ts` reads it off the real requests. */
export const ASKS: Record<ClientId, Request> = {
  urql: 'unnamed',
  'apollo-2022': 'v0.1',
  'apollo-v0.2': 'v0.2',
  relay: 'either',
};

const REQUESTED: Request[] = ['v0.2', 'v0.1', 'either', 'renamed', 'unnamed'];
const FORMAT_NAMES: Record<Answered, string> = {
  'v0.2': 'v0.2',
  'v0.1': '2022 format',
  older: 'an older format',
  whole: 'all at once',
};

export type PageData = ReturnType<typeof pageData>;
export type Row = PageData['pairs'][number];

/** Everything the page shows, and nothing else: this is embedded in it. */
export function pageData(sessions = current(readSessions())) {
  const { date, versions, wire } = sessions.at(-1)!;
  const pairs = pool(sessions);
  return {
    date: date.slice(0, 10),
    measured: new Date(date).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    /** Every query of every pair had at least this many. */
    runs: Math.min(...pairs.map((row) => row.runs)),
    cases: cases.map(({ id, checks, directive, query, data, first }) => ({
      id,
      checks,
      directive,
      query,
      data: data as Json,
      first: first as Json,
    })),
    servers: serverIds
      .filter((id) => !specOf(id).control)
      .map((id) => ({ id, name: specOf(id).name, version: versions[id]!, speaks: spokenBy(id, wire) })),
    clients: clientIds.map((id) => {
      const { name, package: source, setup, remedy } = clients[id];
      return { id, name, version: versions[source]!, setup, asks: ASKS[id], accept: remedy.accept };
    }),
    pairs: pairs.map((row) => pairForPage(row, wire)),
    /** `parameters` are those of `multipart/mixed` in the request. */
    formats: {
      parameters: ['incrementalSpec=v0.2', 'deferSpec=20220824', 'both of these', 'incrementalSpec=v0.1', 'no version'],
      rows: formatsOf(wire),
    },
    caniuse: comparison(),
    fix: urqlFixes(),
  };
}

function pairForPage(row: Pooled, wire: WireRow[]) {
  const { server, client, case: id, outcome, counts, detail, remedy, runs, sessions, seenIn } = row;
  const captured = wire.find((one) => one.server === server && one.case === id && one.asked === ASKS[client]);
  // Only one response was captured. A failure that comes and goes may have had another one.
  const isRefused = outcome === 'refused';
  const isSteady = isRight(row) || (!isRefused && Object.keys(counts).length === 1);
  const isCut = isRefused && detail?.length === LONGEST_MESSAGE;
  return {
    server,
    client,
    case: id,
    outcome,
    counts,
    runs,
    sessions,
    seenIn,
    detail: isCut ? `${detail}…` : detail,
    parts: isSteady ? readableParts(captured?.parts) : undefined,
    answered: isSteady ? captured?.answered[0] : undefined,
    refusal: isRefused ? refusalOf(captured, detail) : undefined,
    remedy: remedy && { outcome: remedy.outcome },
  };
}

/** What the server says when it refuses, if the client keeps that to itself. */
export function refusalOf(captured?: WireRow, reported = ''): { status: string; message: string } | undefined {
  if (typeof captured?.parts !== 'string' || !captured.parts.startsWith('HTTP ')) return undefined;
  let errors: { message: string }[] | undefined;
  try {
    ({ errors } = JSON.parse(captured.detail ?? '') as { errors?: { message: string }[] });
  } catch {
    return undefined;
  }
  const message = errors?.map((error) => error.message).join(' ');
  return message && !reported.includes(message) ? { status: captured.parts, message } : undefined;
}

/** Without `hasNext`, without `completed` entries that hold no errors, and without parts that are then empty. */
export function readableParts(parts?: Part[] | string): Json[] | undefined {
  if (!Array.isArray(parts)) return undefined;
  return parts
    .map(({ hasNext, completed, ...part }) => {
      const failed = completed?.filter(({ errors }) => errors);
      return JSON.parse(JSON.stringify(failed?.length ? { ...part, completed: failed } : part)) as Json;
    })
    .filter((part) => Object.keys(part as object).length > 0);
}

/** The formats in which the server sent late data, whatever it was asked for. */
const spokenBy = (id: ServerId, wire: WireRow[]): Answered[] =>
  [...new Set(wire.filter(({ server }) => server === id).flatMap(({ answered }) => answered))].filter(
    (format) => format !== 'whole',
  );

/** What each server answers to the queries with @defer, by the format it was asked for. */
function formatsOf(wire: WireRow[]) {
  const deferred = new Set(
    cases.filter(({ id, directive }) => directive === 'defer' && id !== 'defer-off').map(({ id }) => id),
  );
  return serverIds
    .filter((id) => !specOf(id).control)
    .map((server) => {
      const answerTo = (asked: Request): string => {
        const rows = wire.filter((row) => row.server === server && row.asked === asked && deferred.has(row.case));
        const errors = rows.filter(({ outcome }) => outcome === 'refused').length;
        if (errors === rows.length) return 'error';
        const formats = [...new Set(rows.flatMap(({ answered }) => answered))].map((format) => FORMAT_NAMES[format]);
        return `${formats.join(', ')}${errors ? ` (error in ${errors} of ${rows.length} queries)` : ''}`;
      };
      return { name: specOf(server).name, answers: REQUESTED.map(answerTo) };
    });
}

function comparison() {
  const { caniuse, totals, results } = read<Features>('features');
  const { rows } = read<Since>('since');
  return {
    commit: caniuse,
    checks: Object.values(totals).reduce((sum, n) => sum + n, 0),
    agrees: totals.agrees,
    versionsChecked: rows.length,
    wrongVersions: rows.filter(isWrongVersion).map((row) => ({
      server: specOf(row.server).name,
      feature: row.feature,
      site: row.caniuse ? `since ${row.caniuse}` : 'unknown',
      measured: measuredVersion(row),
    })),
    notable: results.flatMap(({ server, version, features }) =>
      Object.entries(features)
        .filter(([, { result }]) => result === 'differs' || result === 'fills a gap')
        .map(([feature, { verdict, detail, since }]) => ({
          server: specOf(server).name,
          version,
          feature,
          measured: verdict === 'partial' && detail ? `works only for ${detail}` : verdict,
          since,
        })),
    ),
  };
}

function isWrongVersion({ caniuse, change, tried }: Since['rows'][number]): boolean {
  const appeared = change && tried[change.last] === 'no' ? change.first : undefined;
  return caniuse?.split(' ')[0] !== appeared;
}

export function measuredVersion({
  caniuse,
  caniuseVersionExists,
  range: [oldest],
  change,
  tried,
}: Omit<Since['rows'][number], 'server' | 'feature'>): string {
  if (change)
    return tried[change.last] === 'no'
      ? `first works in ${change.first}`
      : `worked in ${change.last}, stopped in ${change.first}`;
  const found =
    tried[oldest] === 'no'
      ? `does not work in any release tested from ${oldest}`
      : `already works in the oldest release tested, ${oldest}`;
  return caniuseVersionExists ? found : `${found}; ${caniuse} is not among the releases`;
}

function urqlFixes() {
  const { commit, rows } = read<Fix>('fix');
  return {
    commit,
    /** Queries that lose data when only the header is changed. */
    worse: rows
      .filter(({ variants }) => variants.accept.outcome === 'wrong data' && variants.none.outcome !== 'wrong data')
      .map(({ server, case: id }) => ({ server, case: id })),
    rows: rows.map(({ server, case: id, variants }) => ({
      server,
      case: id,
      outcomes: Object.fromEntries(Object.entries(variants).map(([name, { outcome }]) => [name, outcome])) as Record<
        Variant,
        Outcome
      >,
    })),
  };
}
