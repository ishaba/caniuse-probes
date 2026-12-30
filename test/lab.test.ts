import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildIfChanged, lock } from '../src/lab.ts';

test('a folder in use is refused, and a lock left by a dead process is not', (context) => {
  const dir = mkdtempSync(join(tmpdir(), 'lock-'));
  context.after(() => rmSync(dir, { recursive: true }));
  const unlock = lock(dir);
  assert.throws(() => lock(dir), /in use by process/);
  unlock();
  writeFileSync(join(dir, '.lock'), '999999999');
  lock(dir)();
});

test('a missing build tool is named', (context) => {
  const dir = mkdtempSync(join(tmpdir(), 'tool-'));
  context.after(() => rmSync(dir, { recursive: true }));
  assert.throws(() => buildIfChanged('no-such-tool', [], dir, {}), /no-such-tool was not found/);
});
