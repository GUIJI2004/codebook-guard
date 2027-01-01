import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { solve } from '../src/bounds.mjs';
import { collect } from '../src/trip.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const books = ['factory-a', 'factory-b'].map(read);
const q = read('question');
const fill = (pairs, ledger = q) => solve(ledger.lots, ledger.aCount, books, ledger, pairs);

test('one trip and a return with the third label', () => {
  assert.deepEqual(collect(q, books), [3]);
  assert.equal(fill([[3, 'B']]).label, 'BELOW');
  assert.equal(fill([[3, 'A']]).label, 'MEETS');
  assert.equal(fill([[1, 'B']]).label, 'ASK');
  const relaxed = { ...q, aCount: [0, 2] };
  assert.equal(fill([[3, 'B']], relaxed).label, 'ASK');
  assert.deepEqual(collect(read('receiving'), books), []);
});

test('the ledger constrains sources even for entirely uninspected lots', () => {
  const lost = { ...q, lots: ['9', '1'] };
  assert.equal(fill([[1, 'A']], lost).label, 'BELOW');
  assert.equal(fill([[1, 'B']], lost).label, 'MEETS');
  assert.deepEqual(collect({ ...lost, aCount: [0, 2] }, books), [2]);
});

test('reject contradictory or malformed confirmations', () => {
  for (const pairs of [
    null, ['A'], [[1, 'A', 'B']], [[1, 'A'], [1, 'A']], [[2, 'B'], [2, 'A']],
    [['1', 'A']], [[4, 'A']], [[0, 'A']], [[1, '?']], [[1, 'A'], [3, 'A']],
    [[1, 'B'], [2, 'B'], [3, 'B']],
  ]) assert.throws(() => fill(pairs));
});

test('for each small ledger no shorter request distinguishes all opposite verdicts', () => {
  for (const lots of [['00', '0', '1'], ['9', '11', '01', '1'], ['0', '0', '0', '1', '111']]) {
    const m = lots.length;
    for (let lo = 0; lo <= m; lo++) {
      for (let hi = lo; hi <= m; hi++) {
        const ledger = { ...q, lots, aCount: [lo, hi] };
        const records = [];
        for (let mask = 0; mask < 2 ** m; mask++) {
          const labels = lots.map((_, i) => mask & (1 << i) ? 'A' : 'B');
          const k = labels.filter(f => f === 'A').length;
          if (k < lo || k > hi) continue;
          const p = lots.reduce((t, s, i) => t + s.split(labels[i] === 'A' ? '1' : '0').length - 1, 0);
          records.push({ mask, labels, pass: p / lots.join('').replaceAll('9', '').length >= 0.75 });
        }
        const request = collect(ledger, books);
        for (const r of records) {
          const pairs = request.map(i => [i, r.labels[i - 1]]);
          assert.equal(fill(pairs, ledger).label, r.pass ? 'MEETS' : 'BELOW');
        }
        for (let mask = 0; mask < 2 ** m; mask++) {
          if (mask.toString(2).replaceAll('0', '').length >= request.length) continue;
          assert.ok(records.some(a => records.some(b =>
            a.pass !== b.pass && (a.mask & mask) === (b.mask & mask))));
        }
      }
    }
  }
});

test('partial originals and fresh requests agree with a direct projection of every sender record', () => {
  // Independent of pass increments, sorted classes and bitset arithmetic.
  const lots = ['9011', '999', '1', '000', '01', '11', '0'];
  const n = lots.join('').replaceAll('9', '').length;
  const records = Array.from({ length: 2 ** lots.length }, (_, mask) => {
    const fromA = i => Boolean(mask & (1 << i));
    let count = 0, passes = 0;
    lots.forEach((s, i) => {
      if (fromA(i)) count++;
      for (const c of s) if (c === (fromA(i) ? '1' : '0')) passes++;
    });
    return { mask, count, pass: passes / n >= 0.75 };
  });
  for (const fixed of [[], [[5, 'B']], [[2, 'A'], [6, 'A']], [[7, 'B'], [4, 'B'], [1, 'A']]]) {
    const known = fixed.reduce((s, [i]) => s | (1 << (i - 1)), 0);
    const value = fixed.reduce((s, [i, f]) => f === 'A' ? s | (1 << (i - 1)) : s, 0);
    for (let lo = 0; lo <= lots.length; lo++) {
      for (let hi = lo; hi <= lots.length; hi++) {
        const feasible = records.filter(r => lo <= r.count && r.count <= hi && (r.mask & known) === value);
        const request = () => collect({ ...q, lots, aCount: [lo, hi] }, books, fixed);
        if (!feasible.length) {
          assert.throws(request, /contradict/);
          continue;
        }
        const answer = request();
        const mask = answer.reduce((s, i) => s | (1 << (i - 1)), 0);
        assert.equal(mask & known, 0);
        const sufficient = subset => {
          const yes = new Set(feasible.filter(r => r.pass).map(r => r.mask & subset));
          return feasible.every(r => r.pass || !yes.has(r.mask & subset));
        };
        assert.ok(sufficient(mask));
        for (let subset = 0; subset < records.length; subset++) {
          const size = subset.toString(2).replaceAll('0', '').length;
          if (size < answer.length) assert.equal(sufficient(subset), false);
        }
      }
    }
  }
});
