export type Outcome =
  /** A useful early result, then the right data. */
  | 'works'
  /** The data is right, but nothing came early. */
  | 'whole'
  /** The client had not finished when the time ran out, so nothing is known about its final data. */
  | 'unfinished'
  /** The client reported an error that the query without the directive does not have. */
  | 'refused'
  /** Without reporting such an error, the client ended with missing or wrong data, or showed some before the end. */
  | 'wrong data';

/** What a reader sees, on the page and in the terminal. */
export const WORDS: Record<Outcome, string> = {
  works: 'works',
  whole: 'all at once',
  refused: 'error',
  unfinished: 'unfinished',
  'wrong data': 'data lost',
};

/** The worst first. */
export const BY_HARM: readonly Outcome[] = ['wrong data', 'refused', 'unfinished', 'whole', 'works'];

export const isWorse = (a: { outcome: Outcome }, b: { outcome: Outcome }): boolean =>
  BY_HARM.indexOf(a.outcome) < BY_HARM.indexOf(b.outcome);

export type Counts = Partial<Record<Outcome, number>>;

/**
 * What the runs of all sessions say together. Lost data counts if it was seen once. An error or a timeout can also come
 * from this machine, so one that most runs do not have counts until another session fails to see it again. Whether data
 * comes early is what most runs did.
 */
export function overall(sessions: readonly Counts[]): Outcome {
  const seen = (outcome: Outcome): number => sessions.reduce((sum, counts) => sum + (counts[outcome] ?? 0), 0);
  const all = BY_HARM.reduce((sum, outcome) => sum + seen(outcome), 0);
  const isLasting = (outcome: Outcome): boolean =>
    sessions.length === 1 || seen(outcome) * 2 > all || sessions.filter((counts) => counts[outcome]).length > 1;
  if (seen('wrong data')) return 'wrong data';
  if (seen('refused') && isLasting('refused')) return 'refused';
  if (seen('unfinished') && isLasting('unfinished')) return 'unfinished';
  return seen('works') > seen('whole') ? 'works' : 'whole';
}

export const isRight = ({ outcome }: { outcome: Outcome }): boolean => outcome === 'works' || outcome === 'whole';
