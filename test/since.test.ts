import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findChange, isOlder } from '../src/since.ts';

test('versions are compared as numbers', () => {
  assert.equal(isOlder('16.9.0', '16.10.0'), true);
  assert.equal(isOlder('16.10.0', '16.9.0'), false);
  assert.equal(isOlder('16.9.0', '16.9.0'), false);
});

test('finds the change wherever it is, and runs both of its neighbours', async () => {
  const releases = ['1', '2', '3', '4', '5', '6', '7'];
  for (let changed = 1; changed < releases.length; changed++) {
    const ran = new Set<string>();
    const change = await findChange(releases, async (release) => {
      ran.add(release);
      return Number(release) > changed;
    });
    assert.deepEqual(change, { last: String(changed), first: String(changed + 1) });
    assert.ok(ran.has(String(changed)) && ran.has(String(changed + 1)));
  }
});

test('reports no change instead of inventing one', async () => {
  assert.equal(await findChange(['1', '2', '3'], async () => 'yes'), undefined);
  assert.equal(await findChange(['1'], async () => 'yes'), undefined);
});
