import { createServer } from 'node:http';
import { createYoga } from 'graphql-yoga';
import { makeSchema } from './schema.mjs';
const plugins = [];
for (const [pkg, name] of [
  ['@graphql-yoga/plugin-defer-stream', 'useDeferStream'],
  ['@graphql-yoga/plugin-apq', 'useAPQ'],
]) {
  try {
    plugins.push((await import(pkg))[name]());
  } catch (e) {
    // An older Yoga does not export what today's plugin imports, and then it does not have the feature either.
    if (!(e instanceof SyntaxError)) throw e;
    console.error(`without ${pkg}: ${e.message}`);
  }
}
const yoga = createYoga({
  schema: makeSchema(),
  batching: true,
  plugins,
  logging: false,
  maskedErrors: false,
  parserAndValidationCache: false,
});
createServer(yoga).listen(+process.env.PORT, '127.0.0.1');
