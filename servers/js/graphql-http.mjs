// Not listed on caniuse. It implements the released HTTP spec and nothing else, so it is the negative control.
import { createServer } from 'node:http';
import { createHandler } from 'graphql-http/lib/use/http';
import { makeSchema } from './schema.mjs';
createServer(createHandler({ schema: makeSchema() })).listen(+process.env.PORT, '127.0.0.1');
