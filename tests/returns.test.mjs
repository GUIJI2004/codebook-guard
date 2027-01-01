import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyReturn } from '../src/returns.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const books = ['factory-a', 'factory-b'].map(read);
const shipment = read('question');
const copy = read('copy');
const run = (record, ledger = shipment) => applyReturn(ledger, books, record);

test('the third label from a copy needs a check, even with a matching ledger digest', () => {
  assert.equal(run(read('labels')).result.label, 'BELOW');
  const before = run(copy);
  assert.equal(before.result.label, 'ASK');
  assert.equal(before.action, 'CHECK_ORIGINALS');
  assert.deepEqual(before.recheck, [3]);
  const after = run(read('rechecked'));
  assert.equal(after.result.label, 'MEETS');
  assert.equal(after.action, 'SETTLED');
  assert.equal(after.copyConsistent, false);
  assert.equal(run({ ...copy, rechecked: [[3, 'B']] }).result.label, 'BELOW');
  assert.equal(run(copy, { ...shipment, aCount: [0, 2] }).action, 'GET_MORE_LABELS');
});

test('a count contradiction can be resolved with one original', () => {
  const impossible = { ...copy, labels: [[1, 'B'], [2, 'B'], [3, 'B']] };
  const res = run(impossible);
  assert.equal(res.copyConsistent, false);
  assert.deepEqual(res.recheck, [3]);
  assert.equal(run({ ...impossible, rechecked: [[3, 'B']] }).result.label, 'BELOW');
});

test('do not infer a source, silently relax an error budget or accept a mixed-up recheck', () => {
  for (const patch of [
    { source: undefined }, { source: 'originals' }, { maxErrors: 2 }, { rechecked: [[2, 'B']] },
    { labels: [[2, 'B'], [2, 'B']] }, { labels: [[0, 'A']] }, { labels: [] },
    { rechecked: [[3, 'A'], [3, 'B']] }, { labels: [[1, 'A'], [2, 'A'], [3, 'A']] },
    { labels: [[1, 'B'], [3, 'B']], rechecked: [[1, 'A'], [3, 'A']] },
  ]) assert.throws(() => run({ ...copy, ...patch }));
});

test('limit: swapping two labels can preserve the count and reverse the verdict', () => {
  const oppositeLots = { ...shipment, lots: ['1', '0'] };
  const typed = { ...copy, labels: [[1, 'A'], [2, 'B']] };
  const originals = { ...read('labels'), labels: [[1, 'B'], [2, 'A']] };
  assert.equal(run(typed, oppositeLots).result.label, 'MEETS');
  assert.equal(run(originals, oppositeLots).result.label, 'BELOW');
});
