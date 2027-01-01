import type { ConcreteRequest, GraphQLResponse } from 'relay-runtime';
import type { Part, Patch, Path } from '../../wire.ts';
import { at, placeOf } from '../../wire.ts';

/** The nodes of Relay's compiled query that matter here. Its own types are a union of some twenty kinds. */
interface Node {
  kind: string;
  name?: string;
  alias?: string | null;
  label?: string;
  selections?: readonly Node[] | null;
}

/** Field names from the root of the query to the fragment that carries this `@defer` label. */
function fragmentPlace(
  selections: readonly Node[],
  label: string,
  path: readonly string[] = [],
): readonly string[] | undefined {
  for (const node of selections) {
    if (node.kind === 'Defer' && node.label === label) return path;
    const inner = node.kind === 'LinkedField' ? [...path, node.alias ?? node.name ?? ''] : path;
    const found = fragmentPlace(node.selections ?? [], label, inner);
    if (found) return found;
  }
  return undefined;
}

/** Splits `['items', 0, 'nested']` after the field names in `names`, keeping list indexes with their field. */
function splitPath(path: Path, names: readonly string[]): [Path, Path] {
  let end = 0;
  for (const name of names) {
    if (path[end] !== name) throw new Error(`${JSON.stringify(path)} is outside of ${JSON.stringify(names)}`);
    end++;
    while (typeof path[end] === 'number') end++;
  }
  return [path.slice(0, end), path.slice(end)];
}

/**
 * Relay leaves the transport to the application. It wants one flat payload per patch, as servers sent before 2022, and
 * only at the path of the fragment itself; servers may send the fields of one fragment in several patches deeper down.
 */
export function relayPayloads(request: ConcreteRequest): (part: Part) => GraphQLResponse[] {
  const selections = request.operation.selections as unknown as readonly Node[];
  const pending = new Map<string, { path: Path; label?: string }>();
  const sizes = new Map<string, number>();
  let initial: unknown;

  const streamed = (patch: Patch, items: readonly unknown[], label: string | undefined): object[] => {
    const path = placeOf(patch, paths());
    const list = patch.id === undefined ? path.slice(0, -1) : path;
    const key = JSON.stringify(list);
    const start = patch.id === undefined ? Number(path.at(-1)) : (sizes.get(key) ?? sizeOf(at(initial, list)));
    sizes.set(key, start + items.length);
    return items.map((data, offset) => ({ data, label, path: [...list, start + offset] }));
  };
  const deferred = (patch: Patch, label: string | undefined): object => {
    const names = label === undefined ? undefined : fragmentPlace(selections, label);
    if (!names) throw new Error(`the query has no @defer labelled ${label}`);
    const [path, deeper] = splitPath(placeOf(patch, paths()), names);
    const data = deeper.reduceRight<unknown>((inner, key) => ({ [key]: inner }), patch.data);
    return { data, label, path };
  };
  const paths = (): Map<string, Path> => new Map([...pending].map(([id, { path }]) => [id, path]));

  return (part) => {
    for (const one of part.pending ?? []) pending.set(one.id, one);
    const payloads: Record<string, unknown>[] = [];
    if (initial === undefined) {
      initial = part.data ?? null;
      payloads.push({ data: part.data, ...(part.errors ? { errors: part.errors } : {}) });
    }
    for (const patch of part.incremental ?? []) {
      const label = patch.id === undefined ? patch.label : pending.get(patch.id)?.label;
      const own = patch.items ? streamed(patch, patch.items, label) : [deferred(patch, label)];
      payloads.push(...own.map((payload) => ({ ...payload, ...(patch.errors ? { errors: patch.errors } : {}) })));
    }
    const failed = (part.completed ?? []).flatMap((notice) => notice.errors ?? []);
    if (failed.length) throw new Error(`a deferred fragment failed as a whole: ${failed[0]?.message}`);
    return payloads.map(
      (payload, i) =>
        ({
          ...payload,
          extensions: { is_final: part.hasNext !== true && i === payloads.length - 1 },
        }) as unknown as GraphQLResponse,
    );
  };
}

function sizeOf(list: unknown): number {
  if (!Array.isArray(list)) throw new Error('streamed items for a list that is not there');
  return list.length;
}
