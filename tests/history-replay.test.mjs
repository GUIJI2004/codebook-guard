import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

test('rebuild both amendments and replay all three historical searches from disk', () => {
  const script = resolve(import.meta.dirname, '../scripts/history.mjs');
  const read = JSON.parse(execFileSync(process.execPath, [script, '--json', '--rebuild'], {
    encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'],
  }));
  assert.equal(read.through, 4);
  assert.deepEqual(Object.values(read.cards).map(c => c.passed), [2, 1, 1]);
  assert.equal(new Set(Object.values(read.cards).map(c => c.receipt)).size, 3);
  assert.deepEqual(read.results.map(r => [r.order, r.action]), [
    ['Dock-12', 'REOPEN'], ['Dock-15', 'UPDATE_REFERENCE'], ['Dock-16', 'NO_RULE'],
    ['Dock-09', 'ASK_DAY'], ['Dock-20', 'UNCHANGED'], ['Dock-14', 'UPDATE_REFERENCE'],
  ]);
});
