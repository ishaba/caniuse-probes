import type { Case } from '../cases.ts';
import type { Row } from './data.ts';
import type { Directive } from './results.ts';

/** Where other people described the same failure, or one with the same cause. */
export interface Report {
  /** Repository and number, as GitHub writes them. */
  name: string;
  date: string;
  says: string;
}

interface Place extends Partial<Pick<Row, 'client' | 'server'>> {
  directive?: Directive;
  case?: Case['id'];
}

const REPORTS: [Place, Report][] = [
  [
    { server: 'hot-chocolate', directive: 'stream' },
    {
      name: 'ChilliCream/graphql-platform#11241',
      date: 'December 2026',
      says: 'the same result. The open pull request ChilliCream/graphql-platform#10438 adds support for @stream.',
    },
  ],
  [
    { client: 'apollo-2022', server: 'hot-chocolate', case: 'defer-list-label' },
    {
      name: 'ChilliCream/graphql-platform#10349',
      date: 'September 2026',
      says: 'the error that this query ends in when the 2022 format is asked for by its other name.',
    },
  ],
  [
    { client: 'apollo-v0.2', server: 'hot-chocolate', case: 'defer-overlap' },
    {
      name: 'apollographql/apollo-kotlin#6979',
      date: 'July 2026',
      says: 'a similar loss in another client, when the server puts late data into the first part.',
    },
  ],
  [
    { client: 'apollo-v0.2', server: 'hot-chocolate', case: 'defer-overlap' },
    {
      name: 'ChilliCream/graphql-platform#10042',
      date: 'July 2026',
      says: 'may late data come in the first part? The Hot Chocolate side says the draft allows it. An Apollo developer asks if both projects mean the same format by v0.2.',
    },
  ],
  [
    { client: 'urql', server: 'apollo-server' },
    {
      name: 'urql-graphql/urql#2995',
      date: 'March 2023',
      says: 'the same pair with older versions. It also needed another header.',
    },
  ],
];

export const reportsOn = (row: Row, directive: Directive): Report[] =>
  row.outcome === 'works'
    ? []
    : REPORTS.filter(([place]) =>
        Object.entries(place).every(([key, value]) => value === { ...row, directive }[key as keyof Place]),
      ).map(([, report]) => report);

/** GitHub leads from the address of an issue to a pull request with that number. */
export const urlOf = (name: string): string => `https://github.com/${name.replace('#', '/issues/')}`;
