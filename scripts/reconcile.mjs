import assert from 'node:assert/strict';
import { openSync, readSync, closeSync, fstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { receiveReports } from '../src/report-pack.mjs';
import { collect } from '../src/joint.mjs';
import { decide } from '../src/decide.mjs';
import { seek } from '../src/witness.mjs';
import { inspect } from '../src/inspect.mjs';
import { retests } from '../src/retests.mjs';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const examples = ['gap', 'overlap', 'possible', 'certain', 'wrong-field', 'omitted'];
const modes = new Map([
  ['--retests', [retests, 'complete lot, independent live tests, numeric YIELD only']],
  ['--collect', [collect, 'trusted originals, whole report only']],
  ['--pair', [seek, 'opposite examples only, no counts']],
  ['--decide', [decide, 'whole report only, evidence identified per result']],
]);
const mode = modes.get(args[0]);
if (mode) args.shift();
if (mode && !args.length) throw new Error('Provide at least one report');
const [solve, scope] = mode ?? [undefined, 'ledger-compatible sender assignments, not probabilities'];
const check = !mode && args.length === 1 && args[0] === '--check';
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
  return inspect(bytes, archive, solve);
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
} else console.log(JSON.stringify({ scope, evidence: archive.evidence, results }, null, 2));
