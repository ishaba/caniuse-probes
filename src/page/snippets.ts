import type { ClientId } from '../clients/index.ts';

/** How an application sends another `Accept` header. `test/page.test.ts` runs this code. */
export function headerSnippet(client: ClientId, accept: string): string | undefined {
  // One type per line, so that the page does not scroll sideways.
  const types = accept.split(',').map((type) => `  '${type}',`);
  const header = ['const accept = [', ...types, "].join(',');"].join('\n');
  if (client === 'urql')
    return `${header}

new Client({
  url,
  exchanges,
  fetchOptions: { headers: { accept } },
});`;
  if (client === 'apollo-2022')
    return `// Hot Chocolate calls the 2022 format v0.1.
${header}

new HttpLink({
  uri: url,
  // \`headers\` is not enough: Apollo Client
  // puts its own format in front of it.
  fetch: (url, options) =>
    fetch(url, {
      ...options,
      headers: { ...options.headers, accept },
    }),
});`;
  return undefined;
}

/** How an application changes the format of Apollo Client. */
export function settingSnippet(client: ClientId): string | undefined {
  const handler = { 'apollo-2022': 'Defer20220824Handler', 'apollo-v0.2': 'GraphQL17Alpha9Handler' }[client as string];
  return (
    handler &&
    `import {
  ${handler},
} from '@apollo/client/incremental';

new ApolloClient({
  link,
  cache,
  incrementalHandler: new ${handler}(),
});`
  );
}
