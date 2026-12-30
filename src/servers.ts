/** Versions are exact, because a result without a version is worthless. */
export interface ServerSpec {
  readonly name: string;
  readonly runtime: 'node' | 'dotnet' | 'java';
  readonly path: string;
  readonly version: string;
  readonly package?: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  /** Not on caniuse: supports nothing new on purpose, so a probe that says "yes" here is broken. */
  readonly control?: true;
  readonly buildVersionProperty?: string;
}

const graphql = '17.2.0';

export const servers = {
  'graphql-yoga': {
    name: 'GraphQL Yoga',
    runtime: 'node',
    path: '/graphql',
    package: 'graphql-yoga',
    version: '6.2.1',
    dependencies: { graphql, '@graphql-yoga/plugin-defer-stream': '4.2.1', '@graphql-yoga/plugin-apq': '4.2.1' },
  },
  'apollo-server': {
    name: 'Apollo Server',
    runtime: 'node',
    path: '/',
    package: '@apollo/server',
    version: '6.0.1',
    dependencies: { graphql },
  },
  mercurius: {
    name: 'Mercurius',
    runtime: 'node',
    path: '/graphql',
    package: 'mercurius',
    version: '16.14.3',
    dependencies: { graphql, fastify: '5.12.10' },
  },
  'hot-chocolate': {
    name: 'Hot Chocolate',
    runtime: 'dotnet',
    path: '/graphql',
    version: '16.8.3',
    buildVersionProperty: 'HotChocolateVersion',
  },
  'spring-graphql': {
    name: 'Spring for GraphQL',
    runtime: 'java',
    path: '/graphql',
    version: '2.1.1',
    buildVersionProperty: 'spring-graphql.version',
  },
  'graphql-http': {
    name: 'graphql-http',
    runtime: 'node',
    path: '/',
    package: 'graphql-http',
    version: '1.23.3',
    dependencies: { graphql },
    control: true,
  },
} as const satisfies Record<string, ServerSpec>;

export type ServerId = keyof typeof servers;
export const serverIds = Object.keys(servers) as ServerId[];
export const specOf = (id: ServerId): ServerSpec => servers[id];

/** `hot-chocolate@15.1.23` measures a version other than the pinned one. */
export function parseTarget(argument: string): [ServerId, { version?: string }] {
  const [id, version] = argument.split('@') as [ServerId, string | undefined];
  if (!serverIds.includes(id)) throw new Error(`unknown server ${id}, there are: ${serverIds.join(', ')}`);
  return [id, version ? { version } : {}];
}
