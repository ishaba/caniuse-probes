import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Counts } from '../src/outcome.ts';
import { overall } from '../src/outcome.ts';
import type { Session } from '../src/sessions.ts';
import { SUITE, changes, current, pool } from '../src/sessions.ts';

const APOLLO = '@apollo/client';

/** A session of one query, by what its ten runs saw. */
function session(
  counts: Counts,
  { server = '16.8.3', client = '4.3.12', suite = 1, remedy = undefined as Counts | undefined } = {},
): Session {
  const seen = (all: Counts) => {
    const outcome = overall([all]);
    return { outcome, counts: all, ...(outcome === 'wrong data' ? { detail: 'ended with {}' } : {}) };
  };
  return {
    suite,
    date: '2026-12-31',
    node: 'v24',
    runs: 10,
    versions: { 'hot-chocolate': server, [APOLLO]: client },
    packages: {},
    wire: [],
    pairs: [
      {
        server: 'hot-chocolate',
        client: 'apollo-v0.2',
        case: 'defer-overlap',
        ...seen(counts),
        ...(remedy ? { remedy: seen(remedy) } : {}),
      },
    ],
  };
}
const CLEAN = { works: 10 };
const LOST = { works: 8, 'wrong data': 2 };
const verdictOf = (...sessions: Session[]) => {
  const { outcome, runs, sessions: all, seenIn } = pool(sessions)[0]!;
  return { outcome, runs, sessions: all, seenIn };
};

test('a session without the failure counts, and does not take back what was seen', () => {
  const wanted = { outcome: 'wrong data', runs: 30, sessions: 3, seenIn: 1 };
  assert.deepEqual(verdictOf(session(LOST), session(CLEAN), session(CLEAN)), wanted);
  assert.deepEqual(verdictOf(session(CLEAN), session(CLEAN), session(LOST)), wanted);
  assert.deepEqual(pool([session(LOST), session(CLEAN)])[0]!.counts, { works: 18, 'wrong data': 2 });
});
test('nothing is expected: without a failure in any session the pair works', () => {
  assert.equal(verdictOf(session(CLEAN), session(CLEAN)).outcome, 'works');
});
test('the state that was lost and the other header come from the session that saw the failure', () => {
  const [row] = pool([session(LOST, { remedy: { refused: 10 } }), session(CLEAN)]);
  assert.equal(row!.detail, 'ended with {}');
  assert.equal(row!.remedy?.outcome, 'refused');
});
for (const [what, next] of [
  ['server', { server: '16.9.0' }],
  ['client', { client: '4.4.0' }],
  ['suite', { suite: 2 }],
] as const)
  test(`a new version of the ${what} starts without a history, and the change is reported`, () => {
    const sessions = [session(LOST), session(CLEAN, next)];
    assert.deepEqual(verdictOf(...sessions), { outcome: 'works', runs: 10, sessions: 1, seenIn: 1 });
    const [change] = changes(sessions);
    assert.deepEqual([change!.before.outcome, change!.after.outcome], ['wrong data', 'works']);
  });
test('a clean session of the same versions is not reported as a change', () => {
  assert.deepEqual(changes([session(LOST), session(CLEAN)]), []);
});

test('lost data counts once, and early data is what most runs saw', () => {
  assert.equal(overall([{ works: 9, 'wrong data': 1 }, CLEAN, CLEAN]), 'wrong data');
  assert.equal(overall([{ works: 9, whole: 1 }]), 'works');
  assert.equal(overall([{ works: 1, whole: 9 }]), 'whole');
  assert.equal(overall([{ works: 5, whole: 5 }]), 'whole');
  assert.equal(overall([{ works: 4, whole: 6 }, CLEAN]), 'works');
});
for (const noise of ['refused', 'unfinished'] as const)
  test(`${noise}: what this machine may have caused counts if it lasts or comes back`, () => {
    const once = { works: 9, [noise]: 1 };
    assert.equal(overall([once]), noise);
    assert.equal(overall([once, CLEAN]), 'works');
    assert.equal(overall([once, CLEAN, once]), noise);
    assert.equal(overall([{ [noise]: 10 }]), noise);
    assert.equal(overall([{ [noise]: 10 }, { [noise]: 10 }]), noise);
  });
test('only sessions of the present suite count, and without one there is nothing to show', () => {
  assert.equal(current([session(LOST, { suite: SUITE + 1 }), session(CLEAN, { suite: SUITE })]).length, 1);
  assert.throws(() => current([session(LOST, { suite: SUITE + 1 })]), /no session of suite/);
});
