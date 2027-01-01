import { WORDS, isRight } from '../outcome.ts';
import type { PageData, Row } from './data.ts';
import type { Json } from './json.ts';
import { fillIn, leaves } from './json.ts';

/** `stray` is in a wrong place, `wrong` has a wrong value. */
export type Mark = 'late' | 'missing' | 'stray' | 'wrong';
export interface Tree {
  value: Json;
  marks: Partial<Record<string, Mark>>;
}
export interface Evidence {
  /** What the server sent, if that explains the outcome. */
  parts?: Json[] | undefined;
  expected: Tree;
  /** What the client ended with, if that is known. */
  shown?: Tree;
  /** What it said, if it did not get that far. */
  message?: string;
  missing: string[];
  stray: string[];
  wrong: string[];
}

const mark = (paths: string[], as: Mark): Tree['marks'] => Object.fromEntries(paths.map((path) => [path, as]));

export function evidence(
  { outcome, detail, parts }: Row,
  { data, first }: Pick<PageData['cases'][number], 'data' | 'first'>,
): Evidence {
  const right = leaves(data);
  const early = leaves(first);
  const late = Object.keys(right).filter((path) => !(path in early));
  const expected: Tree = { value: data, marks: mark(late, 'late') };
  const nothingLost = { parts, expected, missing: [], stray: [], wrong: [] };
  if (isRight({ outcome })) return { ...nothingLost, shown: expected };

  const ending = outcome === 'wrong data' ? /^ended with ([[{].*)$/s.exec(detail ?? '')?.[1] : undefined;
  if (!ending) return { ...nothingLost, message: detail ?? WORDS[outcome] };

  const value = JSON.parse(ending) as Json;
  const got = leaves(value);
  const missing = Object.keys(right).filter((path) => !(path in got));
  const stray = Object.keys(got).filter((path) => !(path in right));
  const wrong = Object.keys(got).filter((path) => path in right && right[path] !== got[path]);
  const shown: Tree = {
    value: fillIn(data, value),
    marks: { ...mark(missing, 'missing'), ...mark(stray, 'stray'), ...mark(wrong, 'wrong') },
  };
  // The captured response has these fields, so a client that lost them must have received a different response.
  const isOther = missing.some((path) => path in early);
  return { parts: isOther ? undefined : parts, expected, shown, missing, stray, wrong };
}
