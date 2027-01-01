import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applyReturn } from '../src/returns.mjs';

const data = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const books = ['factory-a', 'factory-b'].map(data);
const ledger = data('question');
const example = data('swap');

test('BBA survives a count check but two positions can be transposed', () => {
  const swap = data('swap');
  const run = sheet => applyReturn(ledger, books, sheet);
  assert.equal(run({ ...swap, maxErrors: 1 }).result.label, 'MEETS');
  const report = run(swap);
  assert.equal(report.copyConsistent, true);
  assert.equal(report.result.label, 'ASK');
  assert.deepEqual(report.recheck, [3]);
  assert.equal(run(data('checked-swap')).result.label, 'BELOW');
  assert.deepEqual(run({ ...swap, labels: [...swap.labels].reverse() }), report);
});

test('all copies and partial rechecks agree with direct projection, including impossible ones', () => {
  const lots = ['11', '099', '1', '00'];
  const n = lots.join('').replaceAll('9', '').length;
  const numbers = lots.map((_, i) => i + 1);
  const choices = Array.from({ length: 2 ** lots.length }, (_, x) =>
    numbers.filter(i => (x >> (i - 1)) & 1));
  const worlds = choices.map(fromA => {
    const letters = numbers.map(i => fromA.includes(i) ? 'A' : 'B');
    let total = 0;
    lots.forEach((lot, i) => {
      for (const c of lot) total += Number(c === (letters[i] === 'A' ? '1' : '0'));
    });
    return { count: fromA.length, letters, total, pass: total / n >= 0.75 };
  });
  const view = (w, ids) => ids.map(i => w.letters[i - 1]).join('');
  const pairs = (w, ids) => ids.map(i => [i, w.letters[i - 1]]);
  for (const aCount of [[2, 2], [1, 3]]) {
    const q = { ...ledger, lots, aCount };
    for (const typed of worlds) {
      const possible = worlds.filter(w => w.count >= aCount[0] && w.count <= aCount[1]
        && numbers.filter(i => w.letters[i - 1] !== typed.letters[i - 1]).length <= 2);
      for (const known of choices) {
        const instances = new Map(worlds.map(w => [view(w, known), w]));
        for (const [key, original] of instances) {
          const allowed = possible.filter(w => view(w, known) === key);
          const simulate = () => applyReturn(q, books, {
            ...example, labels: pairs(typed, numbers), rechecked: pairs(original, known),
          });
          if (!allowed.length) {
            assert.throws(simulate, /Inconsistent/);
            continue;
          }
          const { result, recheck } = simulate();
          const totals = allowed.map(w => w.total);
          assert.equal(result.lo, Math.min(...totals));
          assert.equal(result.hi, Math.max(...totals));
          const labels = new Set(allowed.map(w => w.pass ? 'MEETS' : 'BELOW'));
          assert.equal(result.label, labels.size === 1 ? [...labels][0] : 'ASK');
          const separates = ids => allowed.every(x => allowed.every(y =>
            x.pass === y.pass || view(x, ids) !== view(y, ids)));
          assert.ok(separates(recheck));
          assert.ok(recheck.every(id => !known.includes(id)));
          assert.ok(choices.every(ids => ids.length >= recheck.length || !separates(ids)));
        }
      }
    }
  }
});

test('18 copied entries are supported and 19 are out of scope', () => {
  for (const m of [18, 19]) {
    const lots = ['1', ...Array(m - 1).fill('9')];
    const labels = lots.map((_, i) => [i + 1, i ? 'B' : 'A']);
    const run = () => applyReturn({ ...ledger, lots }, books, { ...example, labels });
    if (m === 18) assert.deepEqual(run().recheck, [1]);
    else assert.throws(run, /18/);
  }
});
