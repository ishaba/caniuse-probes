import { EITHER, FORMATS, RENAMED } from '../wire.ts';
import type { Observation } from '../verdict.ts';
import { apollo } from './apollo.ts';
import { relay } from './relay/index.ts';
import { urql } from './urql.ts';

export type Run = (url: string, query: string) => Promise<Observation>;
interface ClientSpec {
  readonly name: string;
  readonly package: string;
  readonly setup: string;
  /** As documented, nothing added. */
  readonly run: Run;
  /** The same client with another `Accept`, for pairs that do not work out of the box. */
  readonly remedy: { readonly accept: string; readonly run: Run };
}

const JSON_TYPES = 'application/graphql-response+json,application/json';
// Both stay under 128 characters: a browser asks a server of another origin for permission before it sends a longer one.
const OLD_FORMAT = `${RENAMED},${FORMATS['v0.1']},application/json`;
const BOTH_FORMATS = `${EITHER},${JSON_TYPES}`;

const accepting =
  (accept: string): typeof fetch =>
  (url, options) => {
    const headers = new Headers(options?.headers);
    headers.set('accept', accept);
    return fetch(url, { ...options, headers });
  };
const withRemedy = (client: (customFetch?: typeof fetch) => Run, accept: string) => ({
  run: client(),
  remedy: { accept, run: client(accepting(accept)) },
});

export const clients = {
  urql: {
    name: 'urql',
    package: '@urql/core',
    setup: 'fetchExchange only, no cache',
    ...withRemedy(urql, BOTH_FORMATS),
  },
  'apollo-2022': {
    name: 'Apollo Client, 2022 format',
    package: '@apollo/client',
    setup: "incrementalHandler: new Defer20220824Handler(), fetchPolicy: 'no-cache'",
    ...withRemedy((customFetch) => apollo('v0.1', customFetch), OLD_FORMAT),
  },
  'apollo-v0.2': {
    name: 'Apollo Client, v0.2 format',
    package: '@apollo/client',
    setup: "incrementalHandler: new GraphQL17Alpha9Handler(), fetchPolicy: 'no-cache'",
    ...withRemedy((customFetch) => apollo('v0.2', customFetch), `${FORMATS['v0.2']},${JSON_TYPES}`),
  },
  relay: {
    name: 'Relay',
    package: 'relay-runtime',
    setup:
      'a network layer written for this suite, which asks for both formats and converts them for Relay; deferDeduplicatedFields: true',
    ...withRemedy(relay, OLD_FORMAT),
  },
} as const satisfies Record<string, ClientSpec>;

export type ClientId = keyof typeof clients;
export const clientIds = Object.keys(clients) as ClientId[];
