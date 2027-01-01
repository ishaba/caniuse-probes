// Deferred parts are named fragments, because Relay has no other way.

export interface Case {
  readonly id: string;
  readonly checks: string;
  readonly query: string;
  readonly directive: 'defer' | 'stream';
  /** The right answer, written by hand. A server has to give it without the directive before anything is measured. */
  readonly data: unknown;
  /** The part of `data` that is neither deferred nor streamed. A client may show this much early, and never less. */
  readonly first: unknown;
  readonly errorPaths?: readonly (readonly string[])[];
}

export const cases: readonly Case[] = [
  {
    id: 'defer-root',
    checks: 'one deferred fragment at the root',
    directive: 'defer',
    query: 'query Q { hello ...Late @defer } fragment Late on Query { slow }',
    data: { hello: 'world', slow: 'late' },
    first: { hello: 'world' },
  },
  {
    id: 'defer-object',
    checks: 'a deferred fragment inside an object',
    directive: 'defer',
    query: 'query Q { hello nested { ok ...Late @defer } } fragment Late on Nested { slow }',
    data: { hello: 'world', nested: { ok: 'fine', slow: 'late' } },
    first: { hello: 'world', nested: { ok: 'fine' } },
  },
  {
    id: 'defer-list',
    checks: 'a deferred fragment inside every item of a list',
    directive: 'defer',
    query: 'query Q { items { id ...Late @defer } } fragment Late on Item { slow }',
    data: {
      items: [
        { id: '1', slow: 'late 1' },
        { id: '2', slow: 'late 2' },
        { id: '3', slow: 'late 3' },
      ],
    },
    first: { items: [{ id: '1' }, { id: '2' }, { id: '3' }] },
  },
  {
    id: 'defer-list-label',
    checks: 'a labelled deferred fragment inside every item of a list (Relay labels every @defer)',
    directive: 'defer',
    query: 'query Q { items { id ...Late @defer(label: "late") } } fragment Late on Item { slow }',
    data: {
      items: [
        { id: '1', slow: 'late 1' },
        { id: '2', slow: 'late 2' },
        { id: '3', slow: 'late 3' },
      ],
    },
    first: { items: [{ id: '1' }, { id: '2' }, { id: '3' }] },
  },
  {
    id: 'defer-overlap',
    checks: 'the deferred fragment repeats fields that were already sent',
    directive: 'defer',
    query:
      'query Q { nested { ok deep { ok } } ...Late @defer } fragment Late on Query { nested { ok slow deep { ok slow } } }',
    data: { nested: { ok: 'fine', slow: 'late', deep: { ok: 'fine', slow: 'late' } } },
    first: { nested: { ok: 'fine', deep: { ok: 'fine' } } },
  },
  {
    id: 'defer-nested',
    checks: 'a deferred fragment inside a deferred fragment',
    directive: 'defer',
    query:
      'query Q { hello ...Outer @defer } fragment Outer on Query { slow nested { ok ...Inner @defer } } fragment Inner on Nested { slow }',
    data: { hello: 'world', slow: 'late', nested: { ok: 'fine', slow: 'late' } },
    first: { hello: 'world' },
  },
  {
    id: 'defer-two',
    checks: 'two labelled fragments in one query',
    directive: 'defer',
    query:
      'query Q { hello ...A @defer(label: "a") nested { ok ...B @defer(label: "b") } } fragment A on Query { slow } fragment B on Nested { slow }',
    data: { hello: 'world', slow: 'late', nested: { ok: 'fine', slow: 'late' } },
    first: { hello: 'world', nested: { ok: 'fine' } },
  },
  {
    id: 'defer-error',
    checks: 'a field fails inside the deferred fragment',
    directive: 'defer',
    query: 'query Q { hello ...Late @defer } fragment Late on Query { slow nested { ok boom } }',
    data: { hello: 'world', slow: 'late', nested: null },
    first: { hello: 'world' },
    errorPaths: [['nested', 'boom']],
  },
  {
    id: 'defer-off',
    checks: '@defer(if: false)',
    directive: 'defer',
    query: 'query Q { hello ...Late @defer(if: false) } fragment Late on Query { slow }',
    data: { hello: 'world', slow: 'late' },
    first: { hello: 'world', slow: 'late' },
  },
  {
    id: 'stream-list',
    checks: 'a list sent item by item',
    directive: 'stream',
    query: 'query Q { items @stream(initialCount: 1) { id } }',
    data: { items: [{ id: '1' }, { id: '2' }, { id: '3' }] },
    first: { items: [{ id: '1' }] },
  },
];

export const withoutDirectives = (query: string): string => query.replace(/\s*@(?:defer|stream)(?:\([^)]*\))?/g, '');
