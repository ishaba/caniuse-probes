/** The 2022 format is also known as `incremental v0.1`. */
export const FORMATS = {
  'v0.2': 'multipart/mixed;incrementalSpec=v0.2',
  'v0.1': 'multipart/mixed;deferSpec=20220824',
  unnamed: 'multipart/mixed',
} as const;
/** Hot Chocolate knows the 2022 format by this name only. */
export const RENAMED = 'multipart/mixed;incrementalSpec=v0.1';
/** For a client that reads both formats. */
export const EITHER = `${FORMATS['v0.2']},${FORMATS['v0.1']}`;
export type Asked = keyof typeof FORMATS;
export type Answered = 'v0.2' | 'v0.1' | 'older' | 'whole';

type Json = Record<string, unknown>;
export type Path = readonly (string | number)[];
interface WireError {
  message: string;
  path?: Path;
}
export interface Patch {
  id?: string;
  label?: string;
  path?: Path;
  subPath?: Path;
  data?: Json | null;
  items?: unknown[] | null;
  errors?: WireError[];
}
export interface Part {
  data?: Json | null;
  path?: Path;
  errors?: WireError[];
  pending?: { id: string; path: Path; label?: string }[];
  incremental?: Patch[];
  completed?: { id: string; errors?: WireError[] }[];
  hasNext?: boolean;
}

const isMultipart = (contentType: string): boolean => contentType.toLowerCase().startsWith('multipart/');

/** With `isWhole: false` the body is still arriving, and its last section is left out: it may be cut anywhere. */
export function splitParts(contentType: string, body: string, isWhole = true): Part[] {
  if (!isMultipart(contentType)) return isWhole ? [JSON.parse(body) as Part] : [];
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1] ?? '-';
  return `\r\n${body}`
    .split(`\r\n--${boundary}`)
    .slice(1, isWhole ? undefined : -1)
    .filter((section) => !section.startsWith('--'))
    .map((section) => section.slice(section.indexOf('\r\n\r\n') + 4).trim())
    .filter((json) => json !== '')
    .map((json) => JSON.parse(json) as Part);
}

export function formatOf(parts: readonly Part[]): Answered {
  if (parts.some((part) => part.pending || part.completed || part.incremental?.some((patch) => patch.id)))
    return 'v0.2';
  if (parts.some((part) => part.incremental)) return 'v0.1';
  return parts.some((part) => part.path) ? 'older' : 'whole';
}

export const errorsOf = (part: Part): WireError[] => [
  ...(part.errors ?? []),
  ...(part.incremental ?? []).flatMap((patch) => patch.errors ?? []),
  ...(part.completed ?? []).flatMap((notice) => notice.errors ?? []),
];

/** A response that stops before the server has said that nothing follows was cut off. */
export const isCutOff = (parts: readonly Part[]): boolean => parts.length === 0 || parts.at(-1)?.hasNext === true;

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function deepMerge(into: Json, from: Json): void {
  for (const [key, value] of Object.entries(from)) {
    const old = into[key];
    if (isObject(old) && isObject(value)) deepMerge(old, value);
    else into[key] = value;
  }
}

export function at(root: unknown, path: Path): unknown {
  let here = root;
  for (const key of path) here = (here as Record<string | number, unknown> | null | undefined)?.[key];
  return here;
}

/** False when the place does not exist (yet). */
function apply(root: Json, { id, items, data }: Patch, path: Path): boolean {
  if (items) {
    const list = at(root, id === undefined ? path.slice(0, -1) : path);
    if (!Array.isArray(list)) return false;
    // The older formats name the index of the first item, v0.2 only the list.
    const start = id === undefined ? Number(path.at(-1)) : list.length;
    if (!Number.isInteger(start)) return false;
    for (const [offset, item] of items.entries()) list[start + offset] = item;
    return true;
  }
  if (!data) return true;
  const target = at(root, path);
  const parent = at(root, path.slice(0, -1));
  if (isObject(target)) deepMerge(target, structuredClone(data));
  // Before 2022 a streamed item came as `data` with its own index.
  else if (target === undefined && Array.isArray(parent)) parent[Number(path.at(-1))] = structuredClone(data);
  else return false;
  return true;
}

/**
 * The reference client: it tells a server that sent wrong data from a client that merged right data wrongly.
 * It throws on a patch it cannot place, because a guess would hide the server's mistake.
 */
export function assemble(parts: readonly Part[]): Json | null {
  const root = structuredClone(parts[0]?.data ?? null);
  if (!root) return root;
  const pending = new Map<string, Path>();
  for (const [index, part] of parts.entries()) {
    for (const { id, path } of part.pending ?? []) pending.set(id, path);
    let waiting = part.incremental ?? (index > 0 && part.path ? [part as Patch] : []);
    // Hot Chocolate may list a nested patch before the one that creates its parent.
    while (waiting.length) {
      const left = waiting.filter((patch) => !apply(root, patch, placeOf(patch, pending)));
      if (left.length === waiting.length) throw new Error(`no place for ${JSON.stringify(left[0])}`);
      waiting = left;
    }
  }
  return root;
}

export function placeOf({ id, path, subPath }: Patch, pending: ReadonlyMap<string, Path>): Path {
  if (id === undefined) {
    if (!path) throw new Error('a patch with neither id nor path');
    return path;
  }
  const start = pending.get(id);
  if (!start) throw new Error(`a patch for ${id}, which was never pending`);
  return [...start, ...(subPath ?? [])];
}
