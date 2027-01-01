import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkRegister, reviewOrders, spansAt } from '../src/history.mjs';

const read = file => JSON.parse(readFileSync(new URL('../history/' + file, import.meta.url)));
const register = read('register.json');
const orders = read('orders.json');
const loader = async v => ({ passed: v === '1' ? 2 : 1, receipt: register.pins[v].receipt });

test('separate the decision, the source, and a withdrawal', async () => {
  const reads = [];
  const { results } = await reviewOrders(register, orders, async v => {
    reads.push(v);
    return loader(v);
  });
  assert.deepEqual(reads, ['1', '2', '3']);
  assert.deepEqual(results.map(r => r.action), [
    'REOPEN', 'UPDATE_REFERENCE', 'NO_RULE', 'ASK_DAY', 'UNCHANGED', 'UPDATE_REFERENCE',
  ]);
  assert.deepEqual(results[5].after.spans.map(s => s.revision), ['2', '3']);
  assert.equal(results[2].after.spans[0].seq, 4);
  assert.equal(results[2].after.spans[0].revision, null);
  assert.equal(results[0].before.passed, 2);
  assert.equal(results[0].after.passed, 1);
});

test('independent daily scan agrees for every nonempty range and publication cutoff', () => {
  for (let fromDay = 1; fromDay <= 31; fromDay++) {
    for (let untilDay = fromDay + 1; untilDay <= 32; untilDay++) {
      for (let at = 1; at <= register.through; at++) {
        const spans = spansAt(register.notices, { fromDay, untilDay }, at);
        let cursor = fromDay;
        for (const s of spans) {
          assert.equal(s.fromDay, cursor);
          assert(s.untilDay > cursor);
          for (; cursor < s.untilDay; cursor++) {
            let last;
            for (const r of register.notices) {
              if (r.seq <= at && r.fromDay <= cursor && cursor < r.untilDay) last = r;
            }
            assert.equal(s.seq, last?.seq ?? null);
            assert.equal(s.revision, last?.revision ?? null);
          }
        }
        assert.equal(cursor, untilDay);
      }
    }
  }
});

test('a missing archive blocks only the orders that need it', async () => {
  const { results } = await reviewOrders(register, orders, v => v === '2' ? null : loader(v));
  assert.deepEqual(results.map(r => r.action), [
    'NEED_ARCHIVE', 'RESTORE_ORIGINAL', 'NO_RULE', 'NEED_ARCHIVE', 'UNCHANGED', 'RESTORE_ORIGINAL',
  ]);
  assert.deepEqual(results[0].after.need, ['2']);
  assert.equal(results[0].after.passed, undefined);
  assert.equal(results[1].after.passed, 1);
  assert.equal(results[2].before.passed, 1);
});

test('do not infer register completeness from whatever happens to be on disk', () => {
  const rows = register.notices;
  for (const notices of [rows.slice(0, 3), [rows[0], ...rows.slice(2)],
    [rows[0], rows[0], ...rows.slice(2)], [...rows].reverse(),
    [...rows.slice(0, 3), { ...rows[3], revision: undefined }]]) {
    assert.throws(() => checkRegister({ ...register, notices }));
  }
});

test('a recorded count must be reproducible before comparison', async () => {
  const { results } = await reviewOrders(register, [
    { ...orders[0], recordedPasses: 1 }, { ...orders[3], asOf: 2 },
  ], loader);
  assert.deepEqual(results.map(r => r.action), ['CHECK_RECORD', 'CHECK_RECORD']);
  // A3 gives exactly the same pass count as A2, but was not yet published.
  const swapped = { ...orders[1], recordedReceipts: [register.pins['3'].receipt] };
  const wrong = await reviewOrders(register, [swapped], loader);
  assert.equal(wrong.results[0].action, 'CHECK_RECORD');
  await assert.rejects(reviewOrders(register, [orders[0], orders[0]], loader), /unique/);
  await assert.rejects(reviewOrders(register, [{ ...orders[0], asOf: 5 }], loader), /Cutoff/);
  await assert.rejects(reviewOrders(register, orders, async () => ({ passed: 1, receipt: 'other' })));
});
