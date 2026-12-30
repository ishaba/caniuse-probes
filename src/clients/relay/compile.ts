// Relay runs compiled queries only, so the shared cases are compiled for it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cases } from '../../cases.ts';
import { MODULE, artifactNames } from './names.ts';

const ROOT = join(import.meta.dirname, '../../..');
const SOURCE = 'src/clients/relay/generated';

/** Relay wants every name to start with the name of the module it lives in, and it writes defer labels itself. */
function toRelay(id: string, query: string): string {
  const names = artifactNames(id);
  const renamed = query
    .replace('query Q', `query ${names.query}`)
    .replace(/\.\.\.(\w+)/g, (_, name: string) => `...${names.fragment(name)}`)
    .replace(/fragment (\w+)/g, (_, name: string) => `fragment ${names.fragment(name)}`)
    .replace(/label: "\w+"/g, '')
    .replaceAll('()', '');
  return renamed
    .split(/(?=fragment )/)
    .map((definition) => `graphql\`${definition.trim()}\`;`)
    .join('\n');
}

mkdirSync(join(ROOT, SOURCE), { recursive: true });
writeFileSync(
  join(ROOT, SOURCE, `${MODULE}.js`),
  `import { graphql } from 'relay-runtime';\n${cases.map(({ id, query }) => toRelay(id, query)).join('\n')}\n`,
);
// The compiler has to know the directives; servers declare them on their own.
writeFileSync(
  join(ROOT, SOURCE, 'schema.graphql'),
  `${readFileSync(join(ROOT, 'servers/schema.graphql'), 'utf8')}
directive @defer(if: Boolean! = true, label: String) on FRAGMENT_SPREAD | INLINE_FRAGMENT
directive @stream(if: Boolean! = true, label: String, initialCount: Int! = 0) on FIELD
`,
);
writeFileSync(
  join(ROOT, SOURCE, 'relay.config.json'),
  JSON.stringify({
    src: '.',
    schema: 'schema.graphql',
    language: 'javascript',
    eagerEsModules: true,
    customScalarTypes: { Url: 'string' },
  }),
);
execFileSync(join(ROOT, 'node_modules/.bin/relay-compiler'), ['relay.config.json'], {
  cwd: join(ROOT, SOURCE),
  stdio: 'inherit',
});
