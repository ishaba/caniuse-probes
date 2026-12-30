import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { makeSchema } from './schema.mjs';
const server = new ApolloServer({
  schema: makeSchema({ incremental: true }),
  allowBatchedHttpRequests: true,
  introspection: true, // off by default when NODE_ENV=production
  parseOptions: { experimentalFragmentArguments: true },
  logger: { debug() {}, info() {}, warn() {}, error() {} },
});
await startStandaloneServer(server, { listen: { port: +process.env.PORT, host: '127.0.0.1' } });
