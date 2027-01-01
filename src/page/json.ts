export type Json = null | string | number | boolean | Json[] | { [key: string]: Json };
export type Box = Json[] | { [key: string]: Json };

export const isBox = (value: Json): value is Box => value !== null && typeof value === 'object';

export const pathTo = (parent: string, key: string, isItem: boolean): string => {
  if (isItem) return `${parent}[${key}]`;
  return parent ? `${parent}.${key}` : key;
};

/** Every plain value by its path: `{ a: [{ b: 1 }] }` becomes `{ 'a[0].b': 1 }`. */
export function leaves(value: Json, path = ''): Record<string, Json> {
  if (!isBox(value)) return { [path]: value };
  return Object.assign(
    {},
    ...Object.entries(value).map(([key, child]) => leaves(child, pathTo(path, key, Array.isArray(value)))),
  );
}

/** `got`, plus the fields that only `right` has. */
export function fillIn(right: Json, got: Json): Json {
  if (Array.isArray(right) && Array.isArray(got)) {
    const longest = Math.max(right.length, got.length);
    return Array.from({ length: longest }, (_, i) => fillInEntry(right[i], got[i]));
  }
  if (!isBox(right) || !isBox(got) || Array.isArray(right) || Array.isArray(got)) return got;
  const keys = new Set([...Object.keys(right), ...Object.keys(got)]);
  return Object.fromEntries([...keys].map((key) => [key, fillInEntry(right[key], got[key])]));
}

function fillInEntry(right: Json | undefined, got: Json | undefined): Json {
  if (got === undefined) return right ?? null;
  return right === undefined ? got : fillIn(right, got);
}
