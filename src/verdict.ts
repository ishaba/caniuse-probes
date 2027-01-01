import { isDeepStrictEqual } from 'node:util';
import type { Outcome } from './outcome.ts';
import { isWorse } from './outcome.ts';
import type { Path } from './wire.ts';
import { isObject } from './wire.ts';

export interface SeenError {
  message: string;
  /** Only an error of a field has one: a broken connection or a refused request does not. */
  path?: Path | undefined;
}
export interface Snapshot {
  /** Milliseconds since the request. */
  at: number;
  data: unknown;
  errors: readonly SeenError[];
}
export interface Observation {
  snapshots: readonly Snapshot[];
  finished: boolean;
}
export interface Expected {
  data: unknown;
  /** What a client may show early: everything that is neither deferred nor streamed. */
  first: unknown;
  errorPaths: readonly Path[];
}
export interface Verdict {
  outcome: Outcome;
  detail?: string;
}

export const SLOW_FIELD_MS = 100;
/** Two results closer than this came together: the slow field alone takes four times longer. */
const EARLY_MS = SLOW_FIELD_MS / 4;

/** Key order, prototypes and `__typename` differ between clients and mean nothing here. */
export const plain = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(plain);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, item]) => key !== '__typename' && item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => [key, plain(item)]),
  );
};
export const same = (a: unknown, b: unknown): boolean => isDeepStrictEqual(plain(a), plain(b));
const isEmpty = (data: unknown): boolean => Object.keys((plain(data) as object | null | undefined) ?? {}).length === 0;

/** Is `part` the same data with nothing but fields, or items at the end of a list, left out? */
export function contains(whole: unknown, part: unknown): boolean {
  if (Array.isArray(whole) && Array.isArray(part))
    return part.length <= whole.length && Array.from(part).every((item, i) => contains(whole[i], item));
  if (!isObject(whole) || !isObject(part)) return same(whole, part);
  return Object.entries(plain(part) as object).every(([key, item]) => key in whole && contains(whole[key], item));
}

export function judge({ snapshots, finished }: Observation, expected: Expected): Verdict {
  const last = snapshots.at(-1);
  const errors = snapshots.flatMap((snapshot) => snapshot.errors);
  const isExpected = ({ path }: SeenError): boolean => expected.errorPaths.some((one) => same(one, path));
  const got = last ? `ended with ${JSON.stringify(plain(last.data))}` : 'ended with no result at all';

  const news = errors.find((error) => !isExpected(error));
  if (news) return { outcome: 'refused', detail: news.message };
  if (!finished) return { outcome: 'unfinished', detail: got };
  if (!last || !same(last.data, expected.data)) return { outcome: 'wrong data', detail: got };
  if (!expected.errorPaths.every((path) => errors.some((error) => same(error.path, path))))
    return { outcome: 'wrong data', detail: 'lost the field error' };

  const began = snapshots.findIndex(({ data }) => !isEmpty(data));
  const shown = began < 0 ? [] : snapshots.slice(began);
  const wrong = shown.find(
    ({ data }, i) => !contains(data, shown[i - 1]?.data ?? expected.first) || !contains(expected.data, data),
  );
  if (wrong) return { outcome: 'wrong data', detail: `showed ${JSON.stringify(plain(wrong.data))} before the end` };

  // Not the last result: a client may repeat complete data when the connection closes.
  const complete = shown.find(({ data }) => same(data, expected.data));
  const lead = complete && shown[0] ? complete.at - shown[0].at : 0;
  return { outcome: lead >= EARLY_MS ? 'works' : 'whole' };
}

export function worst<T extends Verdict>(runs: readonly T[]): T {
  return runs.reduce((a, b) => (isWorse(b, a) ? b : a));
}
