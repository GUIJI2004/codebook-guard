import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plan } from '../src/plan.mjs';

const read = file => JSON.parse(readFileSync(new URL('../data/' + file + '.json', import.meta.url)));
const books = ['factory-a', 'factory-b'].map(read);
const ledger = read('question');

test('a one-product lot settles the decision when the largest lot might not', () => {
  const { question } = plan(ledger, books);
  assert.equal(question.lotNumber, 3);
  assert.equal(question.settlesEitherWay, true);
  assert.deepEqual(question.ifA, { lo: 4, hi: 4, n: 4, label: 'MEETS', low: 'BBA', high: 'BBA' });
  assert.deepEqual(question.ifB, { lo: 1, hi: 2, n: 4, label: 'BELOW', low: 'ABB', high: 'BAB' });
  const relaxed = plan({ ...ledger, aCount: [0, 2] }, books);
  assert.equal(relaxed.question.settlesEitherWay, false);
  assert.equal(plan(read('receiving'), books).question, null);
});

test('no advice when model assumptions fail', () => {
  for (const patch of [{ pureLots: false }, { closedPair: false }, { lots: ['9'] }, { aCount: [1, 4] }]) {
    assert.throws(() => plan({ ...ledger, ...patch }, books));
  }
});

// Each bit mask is a possible shipping record. Rank questions by explicitly
// grouping all records according to the sender at a given position.
function check(lots, range) {
  const n = lots.join('').replaceAll('9', '').length;
  const records = [];
  for (let mask = 0; mask < 2 ** lots.length; mask++) {
    const labels = lots.map((_, i) => (mask & (1 << i) ? 'A' : 'B')).join('');
    const count = labels.split('A').length - 1;
    if (count < range[0] || count > range[1]) continue;
    const passes = lots.reduce((p, s, i) => p + s.split(labels[i] === 'A' ? '1' : '0').length - 1, 0);
    records.push({ labels, passes });
  }
  function extrema(rows) {
    const counts = rows.map(x => x.passes);
    const lo = Math.min(...counts), hi = Math.max(...counts);
    const label = lo / n >= 0.75 ? 'MEETS' : hi / n < 0.75 ? 'BELOW' : 'ASK';
    return { lo, hi, label, rows };
  }
  const { result, question } = plan({ ...ledger, lots, aCount: range }, books);
  assert.equal(result.label, extrema(records).label);
  if (result.label !== 'ASK') return assert.equal(question, null);
  const options = lots.map((_, i) => {
    const pair = ['A', 'B'].map(f => extrema(records.filter(r => r.labels[i] === f)));
    const open = pair.filter(x => x.label === 'ASK').length;
    const width = Math.max(...pair.map(x => x.hi - x.lo));
    return { i, pair, open, width };
  });
  const best = options.sort((x, y) => x.open - y.open || x.width - y.width || x.i - y.i)[0];
  assert.equal(question.lotNumber, best.i + 1);
  assert.equal(question.settlesEitherWay, best.open === 0);
  for (const [i, r] of [question.ifA, question.ifB].entries()) {
    const { lo, hi, label, rows } = best.pair[i];
    assert.deepEqual([r.lo, r.hi, r.label, r.n], [lo, hi, label, n]);
    assert.ok(rows.some(x => x.labels === r.low && x.passes === lo));
    assert.ok(rows.some(x => x.labels === r.high && x.passes === hi));
  }
}

test('question ranking and conditional witnesses agree with all compatible records', () => {
  for (const lots of [
    ['0'], ['9', '119'], ['001', '19', '9'], ['10', '10', '1', '11'],
    ['1', '1', '1', '0', '000'], ['10', '99', '111', '00', '11', '1100'],
  ]) {
    for (let a = 0; a <= lots.length; a++) {
      for (let b = a; b <= lots.length; b++) check(lots, [a, b]);
    }
  }
});
