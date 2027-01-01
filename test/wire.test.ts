import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Part } from '../src/wire.ts';
import { assemble, errorsOf, formatOf, splitParts } from '../src/wire.ts';

const late: Part[] = [
  { data: { nested: { ok: 'fine' } }, pending: [{ id: '0', path: ['nested'] }], hasNext: true },
  { incremental: [{ id: '0', data: { slow: 'late' } }], completed: [{ id: '0' }], hasNext: false },
];

test('the 2022 and the v0.2 formats give the same data', () => {
  const old: Part[] = [
    { data: { nested: { ok: 'fine' } }, hasNext: true },
    { incremental: [{ path: ['nested'], data: { slow: 'late' } }], hasNext: false },
  ];
  assert.deepEqual(assemble(old), { nested: { ok: 'fine', slow: 'late' } });
  assert.deepEqual(assemble(late), assemble(old));
  assert.deepEqual([formatOf(old), formatOf(late)], ['v0.1', 'v0.2']);
});
test('the draft allows incremental data in the first part', () => {
  const [first, second] = late as [Part, Part];
  assert.deepEqual(assemble([{ ...first, ...second }]), { nested: { ok: 'fine', slow: 'late' } });
});
test('streamed items are appended in both formats', () => {
  const start = { data: { items: [1] }, hasNext: true };
  const ids = { ...start, pending: [{ id: '0', path: ['items'] }] };
  assert.deepEqual(assemble([ids, { incremental: [{ id: '0', items: [2, 3] }], hasNext: false }]), {
    items: [1, 2, 3],
  });
  assert.deepEqual(assemble([start, { incremental: [{ path: ['items', 1], items: [2, 3] }], hasNext: false }]), {
    items: [1, 2, 3],
  });
});
test('subPath leads deeper, and a patch adds to what is there', () => {
  const first: Part = { data: { nested: { deep: { ok: 'fine' } } }, pending: [{ id: '0', path: ['nested'] }] };
  const right = { nested: { deep: { ok: 'fine', slow: 'late' } } };
  assert.deepEqual(assemble([first, { incremental: [{ id: '0', subPath: ['deep'], data: { slow: 'late' } }] }]), right);
  assert.deepEqual(assemble([first, { incremental: [{ id: '0', data: { deep: { slow: 'late' } } }] }]), right);
});
test('errors are found wherever the formats put them', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((message) => [{ message }]) as [
    { message: string }[],
    { message: string }[],
    { message: string }[],
  ];
  assert.deepEqual(
    errorsOf({ errors: a, incremental: [{ id: '0', errors: b }], completed: [{ id: '0', errors: c }] }),
    [...a, ...b, ...c],
  );
});
test('an index says where a streamed item belongs, in any order and more than once', () => {
  const item = (index: number, value: number) => ({
    incremental: [{ path: ['items', index], items: [value] }],
    hasNext: true,
  });
  assert.deepEqual(assemble([{ data: { items: [1] } }, item(2, 3), item(1, 2), item(1, 2)]), { items: [1, 2, 3] });
});
test('a nested patch may stand before the one that creates its parent', () => {
  const part: Part = {
    incremental: [
      { id: '1', data: { slow: 'late' } },
      { id: '0', data: { nested: { ok: 'fine' } } },
    ],
  };
  const first: Part = {
    data: {},
    pending: [
      { id: '0', path: [] },
      { id: '1', path: ['nested'] },
    ],
  };
  assert.deepEqual(assemble([first, part]), { nested: { ok: 'fine', slow: 'late' } });
});
test('a patch without a place is an error, not a guess', () => {
  const first: Part = { data: { hello: 'world', items: [1] } };
  for (const patch of [
    { id: 'unknown', data: { slow: 'late' } },
    { data: { slow: 'late' } },
    { path: ['nowhere'], data: { slow: 'late' } },
    { path: ['hello', 0], items: ['x'] },
    { path: ['items'], items: [2] },
  ])
    assert.throws(() => assemble([first, { incremental: [patch] }]), /patch|no place/);
});
test('only complete parts are read while the body is arriving', () => {
  const type = 'multipart/mixed; boundary="-"';
  const part = '\r\n---\r\ncontent-type: application/json\r\n\r\n{"data":{"a":1}}';
  assert.equal(splitParts(type, part.slice(2, -4), false).length, 0);
  assert.equal(splitParts(type, `${part}\r\n--`, false).length, 0);
  assert.equal(splitParts(type, `${part}\r\n---`, false).length, 1);
  assert.equal(splitParts(type, part).length, 1);
});
test('a boundary look-alike inside a string does not split the part', () => {
  const body =
    '\r\n---\r\ncontent-type: application/json\r\n\r\n{"data":{"text":"a\\r\\n--- b"},"hasNext":false}\r\n-----\r\n';
  assert.deepEqual(splitParts('multipart/mixed; boundary="-"', body), [
    { data: { text: 'a\r\n--- b' }, hasNext: false },
  ]);
});
