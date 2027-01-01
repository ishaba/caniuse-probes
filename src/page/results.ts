import type { Case } from '../cases.ts';
import type { ClientId } from '../clients/index.ts';
import type { Outcome } from '../outcome.ts';
import { BY_HARM, isRight, isWorse } from '../outcome.ts';
import type { ServerId } from '../servers.ts';
import type { PageData, Row } from './data.ts';
import { evidence } from './evidence.ts';

export type Directive = Case['directive'];
export const DIRECTIVES: readonly Directive[] = ['defer', 'stream'];
export interface Pair {
  client: ClientId;
  server: ServerId;
}
export interface Summary {
  rows: Row[];
  outcome: Outcome;
  /** The queries that have this outcome. */
  hit: Row[];
  /** None of them has it in every run. */
  isSometimes: boolean;
  /** Each of them ends without a field that belongs there. */
  isMissing: boolean;
}

export const isMixed = ({ counts }: Row): boolean => Object.keys(counts).length > 1;
/** `@defer(if: false)` asks for everything at once, so that is the right result there. */
const isAsAsked = ({ case: id, outcome }: Pick<Row, 'case' | 'outcome'>): boolean =>
  id === 'defer-off' && outcome === 'whole';
export const outcomeOf = (row: Pick<Row, 'case' | 'outcome'>): Outcome => (isAsAsked(row) ? 'works' : row.outcome);

export function results({ pairs, cases, clients, servers }: PageData) {
  const caseOf = new Map(cases.map((one) => [one.id, one]));
  const rowsOf = ({ client, server }: Pair): Row[] =>
    pairs.filter((row) => row.client === client && row.server === server);
  const rowsWith = (pair: Pair, directive: Directive): Row[] =>
    rowsOf(pair).filter((row) => caseOf.get(row.case)?.directive === directive);

  function summary(pair: Pair, directive: Directive): Summary {
    const rows = rowsWith(pair, directive);
    const counted = rows.filter((row) => !isAsAsked(row));
    const outcome = BY_HARM.find((one) => counted.some((row) => row.outcome === one)) ?? 'works';
    const hit = counted.filter((row) => row.outcome === outcome);
    const isMissing = hit.every((row) => evidence(row, caseOf.get(row.case)!).missing.length > 0);
    return { rows, outcome, hit, isSometimes: hit.every(isMixed), isMissing };
  }

  const total = (directive: Directive, outcome: Outcome): number =>
    clients.flatMap(({ id: client }) =>
      servers.filter(({ id: server }) => summary({ client, server }, directive).outcome === outcome),
    ).length;

  /** What another `Accept` header does to the pair. */
  function remedy(pair: Pair, directive: Directive) {
    const broken = rowsWith(pair, directive).filter((row) => !isRight(row));
    const uncured = broken.filter((row) => !row.remedy || !isRight(row.remedy));
    return {
      broken: broken.length,
      uncured: uncured.map((row) => ({ case: caseOf.get(row.case)!, after: row.remedy?.outcome ?? row.outcome })),
      worse: rowsOf(pair).flatMap(({ case: id, outcome, remedy: after }) =>
        after && isWorse(after, { outcome }) ? [{ case: caseOf.get(id)!, before: outcome, after: after.outcome }] : [],
      ),
    };
  }

  /** The pairs that work and share the client or the server with this one, by the name of the other half. */
  function alternatives(pair: Pair, directive: Directive) {
    const working = (others: { name: string; pair: Pair }[]) =>
      others.filter((one) => summary(one.pair, directive).outcome === 'works');
    return {
      withClient: working(servers.map(({ id, name }) => ({ name, pair: { ...pair, server: id } }))),
      withServer: working(clients.map(({ id, name }) => ({ name, pair: { ...pair, client: id } }))),
    };
  }

  return { summary, total, remedy, alternatives };
}

/** Counts queries. How many of the runs failed is said with each query. */
export function answer({ outcome, isSometimes, hit, rows, isMissing }: Summary): {
  verdict: string;
  why: string;
} {
  const where = rows.length > 1 ? `in ${hit.length} of ${rows.length} queries` : 'in the only query';
  const no = isSometimes ? 'Not always.' : 'No.';
  switch (outcome) {
    case 'works':
      return {
        verdict: 'Yes.',
        why: `Data shows early${rows.some(isMixed) ? ' in most runs' : ''}, and nothing is lost.`,
      };
    case 'whole':
      return { verdict: 'Safe, but no gain.', why: 'All data comes at once.' };
    case 'refused':
      return { verdict: no, why: `The client reports an error ${where}.` };
    case 'unfinished':
      return { verdict: 'Unknown.', why: 'The client did not finish in time.' };
    case 'wrong data':
      return { verdict: no, why: `${isMissing ? 'Fields go missing' : 'Data is lost'} ${where}, without an error.` };
  }
}
