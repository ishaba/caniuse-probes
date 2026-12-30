// The schema is the same file for every server in every language, so a difference in the answer is a difference in the
// server.
import { readFileSync } from 'node:fs';
import { buildSchema, version } from 'graphql';

const major = Number(version.split('.')[0]);
const sdl = readFileSync(process.env.SCHEMA, 'utf8');
const incrementalDirectives = `
  directive @defer(if: Boolean! = true, label: String) on FRAGMENT_SPREAD | INLINE_FRAGMENT
  directive @stream(if: Boolean! = true, label: String, initialCount: Int! = 0) on FIELD
`;
const later = (value) => new Promise((resolve) => setTimeout(resolve, 100, value));
const ids = ['1', '2', '3'];

const resolvers = {
  Query: {
    hello: () => 'world',
    echo: (_, { value }) => value,
    slow: () => later('late'),
    nested: () => ({}),
    items:
      major < 17
        ? () => ids.map((id) => ({ id }))
        : async function* () {
            for (const id of ids) yield await later({ id });
          },
    find: (_, { by }) => by.id ?? by.name,
    renamed: (_, args) => args.new ?? args.old,
    url: () => 'https://example.com',
  },
  Item: { slow: ({ id }) => later(`late ${id}`) },
  Nested: {
    ok: () => 'fine',
    boom: () => {
      throw new Error('boom');
    },
    slow: () => later('late'),
    deep: () => ({}),
  },
  Mutation: { bump: () => 1 },
};

export function makeSchema({ incremental } = {}) {
  const schema = buildSchema(sdl + (incremental ? incrementalDirectives : ''));
  for (const [type, fields] of Object.entries(resolvers))
    for (const [field, resolve] of Object.entries(fields))
      schema.getType(type).getFields()[field].resolve = resolve;
  return schema;
}
