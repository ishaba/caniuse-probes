import Fastify from 'fastify';
import mercurius from 'mercurius';
import { version } from 'graphql';
import { makeSchema } from './schema.mjs';
const app = Fastify();
app.register(mercurius, {
  schema: makeSchema(),
  allowBatchedQueries: true,
  persistedQueryProvider: mercurius.persistedQueryDefaults.automatic(),
  graphql: { parseOptions: { experimentalFragmentArguments: true } },
  ...(version.startsWith('17') ? { defer: true } : {}),
});
await app.listen({ port: +process.env.PORT, host: '127.0.0.1' });
