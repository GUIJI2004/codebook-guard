import assert from 'node:assert/strict';
import { openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { receiveReports } from '../src/report-pack.mjs';
import { collect } from '../src/joint.mjs';
import { decide } from '../src/decide.mjs';
import { seek } from '../src/witness.mjs';
import { inspect } from '../src/inspect.mjs';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const examples = ['gap', 'overlap', 'possible', 'certain', 'wrong-field', 'omitted'];
const pair = args[0] === '--pair';
const decision = args[0] === '--decide';
const pickup = args[0] === '--collect';
if (pair || decision || pickup) args.shift();
if ((pair || decision || pickup) && !args.length) throw new Error('Provide at least one report');
const check = !pickup && !decision && !pair && args.length === 1 && args[0] === '--check';
const files =
  args.length && !check ? args : examples.map((name) => resolve(root, 'reports', name + '.json'));
if (files.length > 64) throw new Error('Use up to 64 reports per invocation');
// Do not forward input or paths to a search. Reuse only this invocation's
// successfully checked archive. A pack error stops the whole batch.
const archive = await receiveReports(root);
const results = files.map((file) => {
  let bytes, fd;
  try {
    fd = openSync(file, 'r');
    if (!fstatSync(fd).isFile()) return { status: 'INVALID', reason: 'Expected a file' };
    const buffer = Buffer.alloc(131073);
    let n = 0;
    while (n < buffer.length) {
      const used = readSync(fd, buffer, n, buffer.length - n, null);
      if (!used) break;
      n += used;
    }
    if (n === buffer.length) return { status: 'INVALID', reason: 'Input exceeds 128 KiB' };
    bytes = buffer.subarray(0, n);
  } catch {
    return { status: 'INVALID', reason: 'Unreadable input' };
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
  return inspect(bytes, archive, pickup ? collect : pair ? seek : decision ? decide : undefined);
});
if (results.some((r) => ['INVALID', 'INDETERMINATE'].includes(r.status))) process.exitCode = 2;
if (check) {
  assert.deepEqual(
    results.map((r) => [r.status, r.supporting, r.assignments]),
    [
      ['IMPOSSIBLE', '0', '3'],
      ['IMPOSSIBLE', '0', '6'],
      ['POSSIBLE', '1', '6'],
      ['CERTAIN', '1', '1'],
      ['IMPOSSIBLE', '0', '1'],
      ['IMPOSSIBLE', '0', '3'],
    ],
  );
  assert.equal(results[1].conflicts.length, 1);
  assert.equal(results[1].review.length, 3);
  for (const [i, r] of results.entries())
    console.log(examples[i], r.status, r.supporting + '/' + r.assignments);
} else
  console.log(
    JSON.stringify(
      {
        scope: pickup
          ? 'trusted originals, whole report only'
          : decision
            ? 'whole report only, evidence identified per result'
            : pair
              ? 'opposite examples only, no counts'
              : 'ledger-compatible sender assignments, not probabilities',
        evidence: archive.evidence,
        results,
      },
      null,
      2,
    ),
  );
