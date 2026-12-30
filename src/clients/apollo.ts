import { ApolloClient, CombinedGraphQLErrors, HttpLink, InMemoryCache } from '@apollo/client';
import { Defer20220824Handler, GraphQL17Alpha9Handler } from '@apollo/client/incremental';
import { parse } from 'graphql';
import type { Observation, SeenError } from '../verdict.ts';
import { collect, toSeen } from './collect.ts';

const HANDLERS = { 'v0.1': Defer20220824Handler, 'v0.2': GraphQL17Alpha9Handler };

const errorsOf = (error: unknown): readonly SeenError[] => {
  if (!error) return [];
  return CombinedGraphQLErrors.is(error) ? error.errors : [toSeen(error)];
};

export const apollo =
  (format: keyof typeof HANDLERS, customFetch: typeof fetch = fetch) =>
  (url: string, query: string): Promise<Observation> =>
    collect((sink) => {
      const client = new ApolloClient({
        link: new HttpLink({ uri: url, fetch: customFetch }),
        cache: new InMemoryCache(),
        incrementalHandler: new HANDLERS[format](),
      });
      // No cache, so that the result shows what the incremental handler made of the response.
      const subscription = client
        .watchQuery({ query: parse(query), fetchPolicy: 'no-cache', errorPolicy: 'all' })
        .subscribe((result) => {
          if (result.dataState === 'empty' && result.loading) return;
          sink.next({ data: result.data, errors: errorsOf(result.error) });
          if (!result.loading) sink.done();
        });
      return () => {
        subscription.unsubscribe();
        client.stop();
      };
    });
