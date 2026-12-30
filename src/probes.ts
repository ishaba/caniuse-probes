// "yes" needs a response that only a server with the feature can give: being ignored is not support.
import { createHash } from 'node:crypto';
import type { Answer } from './http.ts';
import { send } from './http.ts';
import { same } from './verdict.ts';
import type { Part } from './wire.ts';
import { FORMATS, assemble, errorsOf, formatOf, isCutOff, splitParts } from './wire.ts';

export interface Probe {
  verdict: 'yes' | 'no' | 'partial' | 'error';
  detail?: string;
  evidence: string;
}

const JSON_TYPE = 'application/json';
const RESPONSE_TYPE = 'application/graphql-response+json';

const summary = (r: Answer): string => `${r.status} ${r.type.split(';')[0]} ${r.text.replace(/\s+/g, ' ').slice(0, 220)}`;
const verdict = (ok: unknown, r: Answer, detail?: string): Probe => ({
  verdict: ok ? 'yes' : 'no',
  ...(ok && detail ? { detail } : {}),
  evidence: summary(r),
});
/** The probes look for one exact shape and treat anything else as "no", so the answers stay untyped here. */
type Loose = Omit<Answer, 'json'> & { json?: any };
const ask = (url: string, options: Parameters<typeof send>[1]): Promise<Loose> => send(url, options);
const query = (url: string, q: string, extra: { method?: string; accept?: string } = {}): Promise<Loose> =>
  ask(url, { body: { query: q }, ...extra });

const ITEMS = [{ id: '1' }, { id: '2' }, { id: '3' }];
const INCREMENTAL = {
  defer: {
    query: '{ hello ... @defer { slow } }',
    data: { hello: 'world', slow: 'late' },
    isEarly: (first: unknown) => same(first, { hello: 'world' }),
  },
  stream: {
    query: '{ items @stream(initialCount: 1) { id } }',
    data: { items: ITEMS },
    // A server may send more than `initialCount` at once, but not the whole list.
    isEarly: (first: unknown) => [1, 2].some((count) => same(first, { items: ITEMS.slice(0, count) })),
  },
};
/** Supported means: some documented `Accept` gives a part of the data first, and exactly the right data at the end. */
async function incremental(url: string, feature: keyof typeof INCREMENTAL): Promise<Probe> {
  const { query, data, isEarly } = INCREMENTAL[feature];
  const formats: string[] = [];
  let shown: Answer | undefined;
  for (const [asked, accept] of Object.entries(FORMATS)) {
    const answer = await ask(url, { body: { query }, accept: `${accept}, ${JSON_TYPE};q=0.1` });
    if (!formats.length) shown = answer;
    if (answer.status >= 400) continue;
    const parts = readable(answer);
    if (!parts || isCutOff(parts) || parts.some((part) => errorsOf(part).length)) continue;
    if (!isEarly(assemble(parts.slice(0, 1))) || !same(assemble(parts), data)) continue;
    shown = answer;
    const answered = formatOf(parts);
    formats.push(answered === asked || asked === 'unnamed' ? `${asked}: ${answered}` : `${asked}: answers in ${answered}`);
  }
  return { verdict: formats.length ? 'yes' : 'no', ...(formats.length ? { detail: formats.join(', ') } : {}), evidence: shown ? summary(shown) : '' };
}
/** Undefined when the reference client cannot make sense of the response: that is not support either. */
function readable({ type, text }: Answer): Part[] | undefined {
  try {
    const parts = splitParts(type, text);
    assemble(parts);
    return parts;
  } catch {
    return undefined;
  }
}

export const probes: Record<string, (url: string) => Promise<Probe>> = {
  'graphql-response+json': async (url) => {
    const ok = await query(url, '{ hello }', { accept: RESPONSE_TYPE });
    const invalid = await query(url, '{ missing }', { accept: RESPONSE_TYPE });
    return verdict(
      ok.type.startsWith(RESPONSE_TYPE) && ok.json?.data?.hello === 'world' && invalid.status >= 400,
      ok,
    );
  },
  'http-query': async (url) => {
    const read = await query(url, '{ hello }', { method: 'QUERY' });
    const write = await query(url, 'mutation { bump }', { method: 'QUERY' });
    const refusesWrites = write.json?.data?.bump !== 1;
    return verdict(
      read.json?.data?.hello === 'world',
      read,
      refusesWrites ? undefined : 'also runs mutations',
    );
  },
  'http-batching': async (url) => {
    const body = [{ query: '{ hello }' }, { query: '{ a: hello }' }];
    const array = await ask(url, { body });
    if (Array.isArray(array.json) && array.json[0]?.data?.hello === 'world' && array.json[1]?.data?.a === 'world')
      return verdict(true, array, 'JSON array');
    // The proposal also allows a stream, where every result names the request it answers.
    const stream = await ask(url, { body, accept: 'application/jsonl' });
    const lines = stream.status < 400 ? stream.text.split('\n').filter((line) => line.trim() !== '') : [];
    const results = lines.map((line) => JSON.parse(line) as { requestIndex?: number; data?: Record<string, string> });
    const answered = (index: number, key: string): boolean =>
      results.some((result) => result.requestIndex === index && result.data?.[key] === 'world');
    return verdict(answered(0, 'hello') && answered(1, 'a'), stream, 'JSON Lines');
  },
  defer: (url) => incremental(url, 'defer'),
  stream: (url) => incremental(url, 'stream'),
  'on-error': async (url) => {
    // `nested` is nullable, so the default behaviour, HALT and NULL give three different answers.
    const q = '{ hello nested { ok boom } }';
    const asNull = await ask(url, { body: { query: q, onError: 'NULL' } });
    const halt = await ask(url, { body: { query: q, onError: 'HALT' } });
    const modes = [
      asNull.json?.data?.nested?.ok === 'fine' && asNull.json.data.nested.boom === null && 'NULL',
      halt.json?.data === null && halt.status < 400 && 'HALT',
    ].filter(Boolean);
    return {
      ...verdict(
        modes.length > 0,
        modes.length === 1 && modes[0] === 'HALT' ? halt : asNull,
        modes.join(', ') || undefined,
      ),
      ...(modes.length === 1 ? { verdict: 'partial' } : {}),
    };
  },
  'one-of': async (url) => {
    const one = await query(url, '{ find(by: { id: "1" }) }');
    const two = await query(url, '{ find(by: { id: "1", name: "x" }) }');
    return verdict(
      one.json?.data?.find === '1' && !two.json?.data?.find && two.json?.errors?.length > 0,
      two,
    );
  },
  'fragment-arguments': async (url) => {
    const r = await query(
      url,
      'query { ...F(v: "passed") } fragment F($v: String) on Query { echo(value: $v) }',
    );
    return verdict(r.json?.data?.echo === 'passed', r);
  },
  'executable-documents-descriptions': async (url) => {
    const r = await query(url, '"what it is for" query Described { hello }');
    return verdict(r.json?.data?.hello === 'world', r);
  },
  'empty-selection-sets': async (url) => {
    const r = await query(url, '{ nested {} }');
    return verdict(r.json?.data?.nested && Object.keys(r.json.data.nested).length === 0, r);
  },
  'automatic-persisted-queries': async (url) => {
    const q = `{ hello apq${Date.now()}: hello }`;
    const extensions = {
      persistedQuery: { version: 1, sha256Hash: createHash('sha256').update(q).digest('hex') },
    };
    const unknown = await ask(url, { body: { extensions } });
    await ask(url, { body: { query: q, extensions } });
    const known = await ask(url, { body: { extensions } });
    return verdict(!unknown.json?.data && known.json?.data?.hello === 'world', known);
  },
  'specified-by': async (url) => {
    const r = await query(url, '{ __type(name: "Url") { specifiedByURL } }');
    return verdict(r.json?.data?.__type?.specifiedByURL === 'https://url.example/spec', r);
  },
  'repeatable-directives': async (url) => {
    const r = await query(url, '{ __schema { directives { name isRepeatable } } }');
    return verdict(
      r.json?.data?.__schema?.directives?.some((d: { name: string; isRepeatable: boolean }) => d.name === 'tag' && d.isRepeatable),
      r,
    );
  },
  'deprecated-input-values': async (url) => {
    const r = await query(
      url,
      '{ __type(name: "Query") { fields { name args(includeDeprecated: true) { name isDeprecated } } } }',
    );
    return verdict(
      r.json?.data?.__type?.fields
        ?.find((f: { name: string }) => f.name === 'renamed')
        ?.args.some((a: { name: string; isDeprecated: boolean }) => a.name === 'old' && a.isDeprecated),
      r,
    );
  },
  capabilities: async (url) => {
    const r = await query(url, '{ __service { capabilities { identifier } } }');
    return verdict(Array.isArray(r.json?.data?.__service?.capabilities), r);
  },
};
