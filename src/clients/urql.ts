import * as released from '@urql/core';
import type { Observation, SeenError } from '../verdict.ts';
import { collect, toSeen } from './collect.ts';

export type ClientModule = Pick<typeof released, 'Client' | 'fetchExchange'>;

const errorsOf = (error: released.CombinedError | undefined): readonly SeenError[] => {
  if (!error) return [];
  return error.networkError ? [toSeen(error)] : error.graphQLErrors;
};

export const urql =
  (customFetch: typeof fetch = fetch, { Client, fetchExchange }: ClientModule = released) =>
  (url: string, query: string): Promise<Observation> =>
    collect((sink) => {
      const client = new Client({
        url,
        // No cache, so that the result shows what urql made of the response.
        exchanges: [fetchExchange],
        preferGetMethod: false,
        fetch: customFetch,
      });
      const { unsubscribe } = client.query(query, {}).subscribe((result) => {
        sink.next({ data: result.data, errors: errorsOf(result.error) });
        if (!result.hasNext) sink.done();
      });
      return unsubscribe;
    });
