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
    { source: undefined }, { source: 'originals' }, { maxErrors: 3 }, { maxErrors: '2' }, { maxErrors: undefined }, { rechecked: [[2, 'B']] },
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

test('a declared two-error budget catches a count-preserving swap', () => {
  const ledger = { ...shipment, lots: ['1', '0'] };
  const sheet = { ...copy, labels: [[1, 'A'], [2, 'B']], maxErrors: 2 };
  const check = run(sheet, ledger);
  assert.equal(check.action, 'CHECK_ORIGINALS');
  assert.equal(check.result.label, 'ASK');
  assert.deepEqual(check.recheck, [1]);
  for (const [f, verdict] of [['A', 'MEETS'], ['B', 'BELOW']]) {
    const checked = run({ ...sheet, rechecked: [[1, f]] }, ledger);
    assert.equal(checked.action, 'SETTLED');
    assert.equal(checked.result.label, verdict);
  }
});

test('two corrected entries can point in the same direction', () => {
  const ledger = { ...shipment, lots: ['11', '1', '1'], aCount: [2, 2] };
  const sheet = { ...copy, labels: [[2, 'B'], [3, 'B'], [1, 'B']], maxErrors: 2 };
  const check = run(sheet, ledger);
  assert.equal(check.copyConsistent, false);
  assert.deepEqual(check.recheck, [1]);
  assert.equal(run({ ...sheet, rechecked: [[1, 'A']] }, ledger).result.label, 'MEETS');
  assert.equal(run({ ...sheet, rechecked: [[1, 'B']] }, ledger).result.label, 'BELOW');
  assert.throws(() => run({ ...sheet, rechecked: [[1, 'B'], [2, 'B']] }, ledger));
});

test('a copy may lack information even after checking every copied value', () => {
  const sheet = { ...copy, maxErrors: 2, labels: [[1, 'B']], rechecked: [[1, 'B']] };
  const incomplete = run(sheet);
  assert.equal(incomplete.action, 'GET_MORE_LABELS');
  assert.equal(incomplete.result.label, 'ASK');
  assert.equal(incomplete.recheck, null);
});
