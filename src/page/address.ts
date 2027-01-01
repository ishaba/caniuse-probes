import type { PageData } from './data.ts';
import type { Directive, Pair } from './results.ts';

/** What the reader is looking at. */
export interface Choice extends Pair {
  directive: Directive;
  /** One query of the pair, if the reader chose it. */
  query?: string | undefined;
}

export const FIRST: Choice = { client: 'apollo-2022', server: 'hot-chocolate', directive: 'defer' };

/** `#client+server`, and `+query` when a query was chosen or the directive is not `@defer`. */
export function toHash({ client, server, directive, query }: Choice, { cases }: PageData): string {
  const isDefault = directive === FIRST.directive;
  const last = query ?? (isDefault ? undefined : cases.find((one) => one.directive === directive)?.id);
  return `#${[client, server, ...(last ? [last] : [])].join('+')}`;
}

/** Nothing, if the hash does not name a pair: anybody can write anything into a link. */
export function fromHash(hash: string, { clients, servers, cases }: PageData): Choice | undefined {
  const [first, second, third] = hash.slice(1).replaceAll(/%2b/gi, '+').split('+');
  const client = clients.find(({ id }) => id === first)?.id;
  const server = servers.find(({ id }) => id === second)?.id;
  if (!client || !server) return undefined;
  const query = cases.find(({ id }) => id === third);
  return { client, server, directive: query?.directive ?? FIRST.directive, query: query?.id };
}
