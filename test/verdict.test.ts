import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cases, withoutDirectives } from '../src/cases.ts';
import type { Expected, SeenError } from '../src/verdict.ts';
import { isWorse } from '../src/outcome.ts';
import { contains, judge, worst } from '../src/verdict.ts';

const expected: Expected = { data: { hello: 'world', slow: 'late' }, first: { hello: 'world' }, errorPaths: [] };
const withFieldError: Expected = {
  ...expected,
  data: { hello: 'world', nested: null },
  errorPaths: [['nested', 'boom']],
};
const boom: SeenError = { message: 'boom', path: ['nested', 'boom'] };
const right = { at: 100, data: expected.data, errors: [] };
const first = { at: 0, data: { hello: 'world' }, errors: [] };
const finished = (...snapshots: Parameters<typeof judge>[0]['snapshots']) => ({ snapshots, finished: true });
const outcome = (...args: Parameters<typeof judge>): string => judge(...args).outcome;

test('works: an early result, then the right data in any key order', () => {
  assert.equal(outcome(finished(first, { ...right, data: { slow: 'late', hello: 'world' } }), expected), 'works');
});
test('whole: the right data in one piece', () => {
  assert.equal(outcome(finished(right), expected), 'whole');
});
test('whole: nothing is early when both results come at once, or when the first one is empty', () => {
  assert.equal(outcome(finished({ ...first, at: 99 }, right), expected), 'whole');
  for (const data of [undefined, null, {}, { __typename: 'Query' }])
    assert.equal(outcome(finished({ ...first, data }, right), expected), 'whole');
});
test('refused: an error the plain query does not have, whatever the data is', () => {
  const error = { message: '406' };
  assert.equal(outcome(finished({ at: 0, data: undefined, errors: [error] }), expected), 'refused');
  assert.equal(outcome(finished(first, { ...right, errors: [error] }), expected), 'refused');
  assert.equal(outcome(finished({ ...first, errors: [error] }, right), expected), 'refused');
});
test('refused: an expected field error does not hide a broken connection or another field', () => {
  for (const news of [{ message: 'disconnect' }, { message: 'boom', path: ['hello'] }])
    assert.equal(outcome(finished({ ...first, errors: [boom, news] }), withFieldError), 'refused');
});
test('unfinished: the time ran out, whether or not the data is complete', () => {
  assert.equal(outcome({ snapshots: [first], finished: false }, expected), 'unfinished');
  assert.equal(outcome({ snapshots: [first, right], finished: false }, expected), 'unfinished');
  assert.equal(outcome({ snapshots: [], finished: false }, expected), 'unfinished');
});
test('wrong data: missing, misplaced, null or no data without an error', () => {
  assert.equal(outcome(finished(first), expected), 'wrong data');
  assert.equal(
    outcome(finished({ ...right, data: { hello: 'world', nested: { slow: 'late' } } }), expected),
    'wrong data',
  );
  assert.equal(outcome(finished({ ...right, data: { hello: 'world', slow: null } }), expected), 'wrong data');
  assert.equal(outcome(finished(), expected), 'wrong data');
  const missing = { ...expected, data: { hello: 'world', slow: null } };
  assert.equal(outcome(finished(first), missing), 'wrong data');
});
test('a field error has to be reported, and does not excuse missing data', () => {
  const data = withFieldError.data;
  assert.equal(outcome(finished({ at: 0, data, errors: [boom] }), withFieldError), 'whole');
  assert.equal(outcome(finished({ at: 0, data, errors: [] }), withFieldError), 'wrong data');
  assert.equal(outcome(finished({ ...first, errors: [boom] }), withFieldError), 'wrong data');
});
test('the lead ends with the first complete result, however often it is repeated', () => {
  const at = (...times: number[]) => finished(first, ...times.map((time) => ({ ...right, at: time })));
  assert.equal(outcome(at(1), expected), 'whole');
  assert.equal(outcome(at(1, 101), expected), 'whole');
  assert.equal(outcome(at(24, 500, 900), expected), 'whole');
  assert.equal(outcome(at(25), expected), 'works');
  assert.equal(outcome(at(100, 101), expected), 'works');
  assert.equal(outcome(finished({ ...right, at: 0 }, right), expected), 'whole');
});
test('wrong data: something wrong was shown before the end', () => {
  const before = (...early: unknown[]) =>
    judge(finished(...early.map((data, at) => ({ at, data, errors: [] })), right), expected);
  assert.equal(before({ hello: 'world' }).outcome, 'works');
  for (const early of [
    { hello: 'wrong' },
    { hello: 'world', slow: null },
    { hello: 'world', other: 1 },
    { slow: 'late' },
  ]) {
    assert.equal(before(early).outcome, 'wrong data');
    assert.equal(before({ hello: 'world' }, early).outcome, 'wrong data');
  }
  assert.match(before({ hello: 'wrong' }).detail ?? '', /^showed .*wrong.* before the end$/);
});
test('wrong data: what was shown disappears again', () => {
  for (const data of [first.data, {}, undefined])
    assert.equal(
      outcome(finished(first, { ...right, at: 50 }, { at: 60, data, errors: [] }, right), expected),
      'wrong data',
    );
});
test('wrong data: a field is missing for a while although it is not deferred', () => {
  assert.equal(outcome(finished(first, right), { ...expected, first: expected.data }), 'wrong data');
});
test('contains: only fields and the end of a list may be left out', () => {
  const whole = {
    list: [
      { id: 1, name: 'a' },
      { id: 2, name: null },
    ],
    none: null,
  };
  for (const part of [
    {},
    { list: [] },
    { list: [{ id: 1 }] },
    { list: [{}, { name: null }], none: null },
    { none: undefined, __typename: 'T' },
  ])
    assert.ok(contains(whole, part), JSON.stringify(part));
  for (const part of [
    null,
    { list: [{ id: 2 }] },
    { list: [{}, {}, {}] },
    { list: [, { id: 2 }] },
    { list: { 0: { id: 1 } } },
    { none: {} },
    { list: null },
  ])
    assert.ok(!contains(whole, part), JSON.stringify(part));
});
test('__typename is not data', () => {
  assert.equal(
    outcome(finished({ ...right, data: { hello: 'world', slow: 'late', __typename: 'Query' } }), expected),
    'whole',
  );
});
test('of several runs the most harmful one is reported', () => {
  const order = ['wrong data', 'refused', 'unfinished', 'whole', 'works'] as const;
  for (const [i, harm] of order.entries())
    assert.equal(
      worst(
        order
          .slice(i)
          .toReversed()
          .map((one) => ({ outcome: one })),
      ).outcome,
      harm,
    );
  assert.ok(isWorse({ outcome: 'wrong data' }, { outcome: 'refused' }));
  assert.ok(!isWorse({ outcome: 'works' }, { outcome: 'works' }));
});
test('the baseline query has no directives left', () => {
  assert.equal(
    withoutDirectives('{ a ...F @defer(label: "x") b @stream(initialCount: 1) { id } ...G @defer }'),
    '{ a ...F b { id } ...G }',
  );
  for (const { query } of cases) assert.doesNotMatch(withoutDirectives(query), /@/);
});
