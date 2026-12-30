import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { ConcreteRequest, GraphQLResponse, ReaderFragment, SelectorData, SingularReaderSelector } from 'relay-runtime';
import relayRuntime from 'relay-runtime';
import { cases } from '../../cases.ts';
import type { Observation, SeenError } from '../../verdict.ts';
import { FORMATS, isCutOff, splitParts } from '../../wire.ts';
import { collect, toSeen } from '../collect.ts';
import { artifactNames } from './names.ts';
import { relayPayloads } from './payloads.ts';

const { Environment, Network, Observable, RecordSource, Store, createOperationDescriptor, getSingularSelector } =
  relayRuntime;
const GENERATED = join(import.meta.dirname, 'generated/__generated__');

/** Relay's documented option for patches that leave out fields it already has. Its published types do not know it. */
const DEDUPLICATED = { deferDeduplicatedFields: true };

async function loadArtifacts(): Promise<Map<string, unknown>> {
  const artifacts = new Map<string, unknown>();
  for (const file of readdirSync(GENERATED))
    artifacts.set(file.split('.')[0] ?? file, ((await import(join(GENERATED, file))) as { default: unknown }).default);
  return artifacts;
}
let artifacts: Promise<Map<string, unknown>> | undefined;

/** What components would show: every fragment is read the way its component reads it, and skipped while incomplete. */
function readTree(
  environment: InstanceType<typeof Environment>,
  selector: SingularReaderSelector,
  known: Map<string, unknown>,
): SelectorData | undefined {
  const { data, isMissingData } = environment.lookup(selector);
  if (!data || isMissingData) return undefined;
  const open = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(open);
    if (!value || typeof value !== 'object') return value;
    const { __id, __fragments, __fragmentOwner, ...fields } = value as Record<string, unknown>;
    let result: Record<string, unknown> = Object.fromEntries(
      Object.entries(fields)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [key, open(item)]),
    );
    for (const name of Object.keys((__fragments as object | undefined) ?? {})) {
      const fragment = getSingularSelector(known.get(name) as ReaderFragment, value);
      const inner = fragment && readTree(environment, fragment as SingularReaderSelector, known);
      if (inner) result = merge(result, inner as Record<string, unknown>);
    }
    return result;
  };
  return open(data) as SelectorData;
}
function merge(a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> {
  const result = { ...a };
  for (const [key, value] of Object.entries(b)) {
    const old = result[key];
    result[key] =
      old && value && typeof old === 'object' && typeof value === 'object' && !Array.isArray(value)
        ? merge(old as Record<string, unknown>, value as Record<string, unknown>)
        : value;
  }
  return result;
}

async function deliver(
  response: Response,
  request: ConcreteRequest,
  next: (payload: GraphQLResponse) => void,
): Promise<void> {
  const type = response.headers.get('content-type') ?? '';
  const toPayloads = relayPayloads(request);
  const decoder = new TextDecoder();
  let body = '';
  let delivered = 0;
  const deliverNew = (isWhole: boolean): void => {
    const parts = splitParts(type, body, isWhole);
    for (const part of parts.slice(delivered)) toPayloads(part).forEach(next);
    delivered = parts.length;
    if (isWhole && isCutOff(parts)) throw new Error('the response was cut off');
  };
  for await (const chunk of response.body ?? []) {
    body += decoder.decode(chunk as Uint8Array, { stream: true });
    deliverNew(false);
  }
  deliverNew(true);
}

export const relay =
  (customFetch: typeof fetch = fetch) =>
  async (url: string, query: string): Promise<Observation> => {
    const known = await (artifacts ??= loadArtifacts());
    const id = cases.find((one) => one.query === query)?.id;
    if (!id) throw new Error(`Relay can only run the compiled cases, not: ${query}`);
    const request = known.get(artifactNames(id).query) as ConcreteRequest;

    return collect((sink) => {
      const environment = new Environment({
        store: new Store(new RecordSource()),
        ...DEDUPLICATED,
        network: Network.create((params) =>
          Observable.create<GraphQLResponse>((out) => {
            const abort = new AbortController();
            customFetch(url, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: `${FORMATS['v0.1']}, application/json` },
              body: JSON.stringify({ query: params.text, operationName: params.name }),
              signal: abort.signal,
            })
              .then((response) => deliver(response, request, (payload) => out.next(payload)))
              .then(() => out.complete())
              .catch((error: unknown) => {
                if (!abort.signal.aborted) out.error(error as Error);
              });
            return () => abort.abort();
          }),
        ),
      });
      const operation = createOperationDescriptor(request, {});
      const show = (errors?: readonly SeenError[]): void =>
        sink.next({ data: readTree(environment, operation.fragment, known), errors });
      const subscription = environment.execute({ operation }).subscribe({
        next: (response) => show((response as { errors?: SeenError[] }).errors),
        error: (error: Error) => {
          show([toSeen(error)]);
          sink.done();
        },
        complete: () => {
          show();
          sink.done();
        },
      });
      return () => subscription.unsubscribe();
    });
  };
