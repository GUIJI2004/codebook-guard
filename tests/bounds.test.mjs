import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { solve } from '../src/bounds.mjs';

const read = name => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const books = [read('factory-a'), read('factory-b')];
const assumptions = { closedPair: true, pureLots: true };
const run = (lots, range) => solve(lots, range, books, assumptions);

test('a count can settle the aggregate without identifying the lots', () => {
  const ledger = read('receiving');
  const { lots, aCount } = ledger;
  assert.equal(run(lots, [0, lots.length]).label, 'ASK');
  assert.deepEqual(solve(lots, aCount, books, ledger),
    { lo: 1, hi: 2, n: 3, label: 'BELOW', low: 'BA', high: 'AB' });
  const split = run(['111', '000'], [1, 1]);
  assert.deepEqual([split.label, split.lo, split.hi], ['ASK', 0, 6]);
});

test('the threshold includes equality, and a missing count can reverse a decision', () => {
  const lots = Array(4).fill('119');
  const exact = run(lots, [3, 3]);
  const slack = run(lots, [2, 4]);
  assert.deepEqual([exact.lo, exact.hi, exact.n, exact.label], [6, 6, 8, 'MEETS']);
  assert.deepEqual([slack.lo, slack.hi, slack.n, slack.label], [4, 8, 8, 'ASK']);
});

test('reject unsupported assumptions, undefined rates and malformed records', () => {
  for (const ctx of [{}, { ...assumptions, pureLots: false }, { ...assumptions, closedPair: false }]) {
    assert.throws(() => solve(['0'], [0, 1], books, ctx), /Unsupported/);
  }
  for (const range of [[0, 2], [1, 0], [0, 0.5], [-1, 1], [, 1], null]) {
    assert.throws(() => run(['0'], range), /Invalid ledger/);
  }
  for (const lots of [[], [''], ['0', , '1'], [0], ['2'], ['9']]) {
    assert.throws(() => run(lots, [0, 0]), /lot|Unknown status|No inspected/);
  }
  assert.throws(() => solve(['1'], [0, 1], [books[0]], assumptions), /Incomplete/);
  const changed = { ...books[1], codes: { 9: 'pass' } };
  assert.throws(() => solve(['9'], [0, 1], [books[0], changed], assumptions), /denominator/);
});

// Independent oracle for the published pair. Read digits directly and visit
// every assignment, including ties and lots that contain only uninspected rows.
function enumerate(lots) {
  const assignments = [];
  for (let mask = 0; mask < 2 ** lots.length; mask++) {
    let labels = '', passed = 0, count = 0;
    for (const [i, lot] of lots.entries()) {
      const isA = Boolean(mask & (1 << i));
      labels += isA ? 'A' : 'B';
      if (isA) count++;
      for (const digit of lot) if (digit === (isA ? '1' : '0')) passed++;
    }
    assignments.push({ labels, passed, count });
  }
  return assignments;
}

test('all extrema, decisions and witness assignments agree with enumeration', () => {
  const alphabet = ['9', '0', '11', '019', '0010'];
  const decisions = new Set();
  let comparisons = 0;
  function visit(lots) {
    const m = lots.length;
    if (m < 4) for (const item of alphabet) visit([...lots, item]);
    const n = lots.join('').replaceAll('9', '').length;
    if (!n) return;
    const assignments = enumerate(lots);
    for (let a = 0; a <= m; a++) {
      for (let b = a; b <= m; b++) {
        const valid = assignments.filter(x => a <= x.count && x.count <= b);
        const passes = valid.map(x => x.passed);
        const label = passes.every(x => x / n >= 0.75) ? 'MEETS'
          : passes.every(x => x / n < 0.75) ? 'BELOW' : 'ASK';
        const r = run(lots, [a, b]);
        assert.deepEqual([r.lo, r.hi, r.n, r.label], [Math.min(...passes), Math.max(...passes), n, label]);
        assert.ok(valid.some(x => x.labels === r.low && x.passed === r.lo));
        assert.ok(valid.some(x => x.labels === r.high && x.passed === r.hi));
        decisions.add(label);
        comparisons++;
      }
    }
  }
  visit([]);
  assert.equal(decisions.size, 3);
  assert.equal(comparisons, 4 * 3 + 24 * 6 + 124 * 10 + 624 * 15);
});
