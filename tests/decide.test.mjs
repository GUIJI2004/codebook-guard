import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide } from '../src/decide.mjs';
import { prove } from '../src/proof.mjs';
import { joint, collect, minority } from '../src/joint.mjs';
import { exchange } from '../src/exchange.mjs';
import { grouped, reconcile } from '../src/report.mjs';
import { inspect } from '../src/inspect.mjs';

const read = (name) => JSON.parse(readFileSync(new URL('../' + name + '.json', import.meta.url)));
const books = ['factory-a', 'factory-b'].map((f) => read('data/' + f));
const dictionary = read('data/report-fields');
const run = (q, f = decide) => f(q, books, dictionary);
const example = (name) => read('reports/' + name);

test('decision evidence distinguishes conflicts, counts and opposite examples', () => {
  const q = example('overlap');
  const r = run(q, prove);
  assert.equal(r.status, 'IMPOSSIBLE');
  assert.equal(r.certificate.terms.length, 3);
  // Each lot appears twice, so for every permitted A count the
  // combined total must be twice that count. The reports sum to three.
  assert.deepEqual(
    r.certificate.terms.map((t) => t.sign),
    [1, 1, 1],
  );
  assert.equal(r.certificate.lower, 3);
  assert.equal(r.certificate.upper, 3);
  for (const k of [1, 2]) assert.notEqual(k * 2, r.certificate.lower);
  assert.equal(run(example('certain')).status, 'CERTAIN');
  assert.equal(run(example('possible')).supporting, '1');
  assert.equal(run(example('wrong-field')).basis, 'CONTRADICTION');
  assert.equal(run(example('dense')).basis, 'PAIR');
});

test('component count includes uninspected and sender-independent lots', () => {
  const x = example('possible');
  x.ledger.lots = ['1', '10', '9', '00', '1', '11', '9', '10'];
  x.claims[0].lots = [1, 2, 3, 4];
  x.claims[1].lots = [2, 5, 6];
  x.claims[2].lots = [1, 4, 8];
  for (let k = 1; k < 8; k++) {
    x.ledger.aCount = [k - 1, k + 1];
    const a = run(x, grouped),
      b = run(x, reconcile);
    assert.equal(a.status, b.status);
    assert.equal(a.supporting, b.supporting);
    assert.equal(a.assignments, b.assignments);
  }
});

test('split counting respects rounded percentages, multiplicity and a count interval', () => {
  const x = example('certain');
  x.ledger.lots = ['1'.repeat(80), '0'.repeat(60), '19', '10', '111', '9'];
  x.ledger.aCount = [1, 5];
  for (const r of x.claims) r.lots = [1, 2, 3, 4, 5, 6];
  for (let v = 0; v <= 100; v++) {
    x.claims[0].value = v;
    x.claims[1].value = v;
    const a = run(x, joint),
      b = run(x, reconcile);
    if (a.status === 'INDETERMINATE') continue;
    assert.equal(a.status, b.status);
    assert.equal(a.supporting, b.supporting);
  }
});

test('all 128 labels can be irrelevant, regardless of the search limit', () => {
  const q = example('gap');
  q.ledger.lots = Array(128).fill('10');
  q.ledger.aCount = [0, 128];
  const r = run(q);
  assert.equal(r.status, 'CERTAIN');
  assert.equal(r.supporting, String(2n ** 128n));
});

test('a fixed-count search never reports infeasibility on failure', () => {
  const x = example('overlap');
  x.ledger.aCount = [1, 1];
  assert.equal(run(x, exchange).status, 'INDETERMINATE');
  x.ledger.aCount = [0, 3];
  assert.equal(run(x, exchange).status, 'INDETERMINATE');
});

test('undefined values and repeated keys are still input errors', () => {
  const x = example('certain');
  x.ledger.lots = ['9', '1'];
  const invalid = (s) => inspect(Buffer.from(s), { books, dictionary }, decide).status;
  assert.equal(invalid(JSON.stringify(x)), 'INVALID');
  assert.equal(invalid('{"ledger":0,"ledger":1}'), 'INVALID');
});

test('retrieval answers the conjunction with any complete minimum choice', () => {
  const q = example('possible');
  q.ledger.aCount = [2, 2];
  const r = run(q, collect);
  assert.deepEqual(r.pickup, { state: 'EXACT', minimum: 1, options: [[2]] });
  for (const letter of ['A', 'B']) {
    const x = run({ ...q, confirmed: [[2, letter]] }, collect);
    assert.equal(x.status, letter === 'B' ? 'CERTAIN' : 'IMPOSSIBLE');
  }
});

test('fully returned labels leave one world and detect inconsistent ledgers', () => {
  const x = example('possible');
  const all = [...'ABA'].map((letter, i) => [i + 1, letter]);
  const result = run({ ...x, confirmed: all }, collect);
  assert.equal(result.witness, 'ABA');
  assert.equal(result.supporting, '1');
  for (const labels of [
    [
      [1, 'A'],
      [1, 'B'],
    ],
    [[1, 'X']],
    [[0, 'B']],
    [
      [1, 'A'],
      [2, 'A'],
      [3, 'A'],
    ],
  ]) {
    const o = inspect(
      Buffer.from(JSON.stringify({ ...x, confirmed: labels })),
      { books, dictionary },
      collect,
    );
    assert.equal(o.status, 'INVALID');
  }
});

test('rounding can hide a change of sender even when the two contributions differ', () => {
  const x = example('certain');
  x.ledger.lots = ['1'.repeat(120), '1', '0', '9'.repeat(200)];
  x.ledger.aCount = [2, 2];
  x.claims = [{ id: 'share', field: 'SHARE', lots: [1, 2, 3, 4], value: 37 }];
  const r = run(x, collect);
  assert.equal(r.pickup.state, 'EXACT');
  assert.equal(r.status, 'POSSIBLE');
  for (const option of r.pickup.options) {
    for (const witness of [r.witness, r.counterexample]) {
      const confirmed = option.map((i) => [i, witness[i - 1]]);
      assert.equal(
        run({ ...x, confirmed }, collect).status,
        witness === r.witness ? 'CERTAIN' : 'IMPOSSIBLE',
      );
    }
  }
});

test('a fixed minority can be either factory, including an empty target reading', () => {
  const x = example('gap');
  x.ledger.lots = Array(48).fill('1');
  x.claims[0].lots = Array.from({ length: 24 }, (_, j) => j + 1);
  for (const k of [0, 1, 6, 7, 41, 42, 47, 48]) {
    x.ledger.aCount = [k, k];
    for (const v of [0, 3, 21, 24, 25]) {
      x.claims[0].value = v;
      assert.equal(run(x, minority).supporting, run(x, reconcile).supporting);
    }
  }
});

test('repeated columns in an 80-lot report have two entire classes to omit', () => {
  const x = example('gap');
  x.ledger.lots = Array(80).fill('1');
  x.ledger.aCount = [6, 6];
  x.claims[0].lots = Array.from({ length: 40 }, (_, i) => i + 1);
  const r = run(x, collect);
  const block = x.claims[0].lots;
  assert.equal(r.status, 'POSSIBLE');
  assert.equal(r.supporting, String(9880n * 9880n));
  assert.equal(r.pickup.minimum, 40);
  assert.deepEqual(
    r.pickup.options.map((g) => g[0]).sort((a, b) => a - b),
    [1, 41],
  );
  const confirmed = block.map((i) => [i, i <= 3 ? 'A' : 'B']);
  assert.equal(run({ ...x, confirmed }, collect).status, 'CERTAIN');
});

test('the three collection examples preserve the original lot numbering', () => {
  assert.deepEqual(run(example('collect'), collect).pickup.options, [[2]]);
  assert.equal(run(example('returned'), collect).status, 'CERTAIN');
  assert.equal(run(example('contradicted'), collect).status, 'IMPOSSIBLE');
});

test('compressed counting preserves repeated rounded fields on 128 lots', () => {
  const x = example('gap');
  x.ledger.lots = Array(128).fill('110');
  x.ledger.aCount = [64, 64];
  x.claims = [
    { id: 'rate', field: 'YIELD', lots: Array.from({ length: 64 }, (_, i) => i + 1), value: 50 },
  ];
  const r = run(x, collect);
  assert.equal(r.status, 'POSSIBLE');
  assert.equal(r.pickup.minimum, 64);
  assert.equal(r.pickup.options.length, 2);
  for (const w of [r.witness, r.counterexample]) {
    const confirmed = r.pickup.options[0].map((i) => [i, w[i - 1]]);
    assert.equal(
      run({ ...x, confirmed }, collect).status,
      w === r.witness ? 'CERTAIN' : 'IMPOSSIBLE',
    );
  }
});

test('under a free count an irrelevant group can stay entirely unobserved', () => {
  const x = example('gap');
  x.ledger.lots = Array(80).fill('1');
  x.ledger.aCount = [0, 80];
  x.claims[0].lots = Array.from({ length: 40 }, (_, i) => 2 * i + 1);
  x.claims[0].value = 1;
  const r = run(x, collect);
  assert.equal(r.supporting, String(40n * 2n ** 40n));
  assert.deepEqual(r.pickup.options, [x.claims[0].lots]);
});

test('a swap cover certifies the dense pickup without claiming a count', () => {
  const x = example('dense');
  const r = run(x, collect);
  assert.equal(r.basis, 'SWAP_COVER');
  assert.equal(r.status, 'POSSIBLE');
  assert.equal(r.supporting, undefined);
  assert.equal(r.assignments, undefined);
  const ids = x.ledger.lots.map((_, i) => i);
  const good = w => x.claims.every(c => c.field === 'GOOD' && c.lots.reduce((t, i) =>
    t + (w[i - 1] === 'A' ? x.ledger.lots[i - 1].length : 0), 0) === c.value);
  const swap = (word, i, j) => {
    const copy = [...word];
    [copy[i], copy[j]] = [copy[j], copy[i]];
    return copy.join('');
  };
  // Directly replay every pair on this all-ones example. Lots 17 and 24
  // have the same length and occur in exactly the same reports.
  assert.ok(x.ledger.lots.every(s => /^1+$/.test(s)));
  assert.equal(x.ledger.lots[16], x.ledger.lots[23]);
  assert.ok(x.claims.every(c => c.lots.includes(17) === c.lots.includes(24)));
  const words = r.certificate.examples.flatMap(w => [w, swap(w, 16, 23)]);
  for (const w of words) {
    assert.match(w, /^[AB]{48}$/);
    assert.equal(w.split('A').length - 1, 19);
    assert.ok(good(w));
  }
  for (const i of ids) for (const j of ids) if (i < j) {
    assert.equal(words.some(w => !good(swap(w, i, j))), !(i === 16 && j === 23));
  }
  assert.equal(r.pickup.minimum, 46);
  assert.deepEqual(r.pickup.options, [ids.map(i => i + 1).filter(i => i !== 17 && i !== 24)]);
  for (const w of [r.witness, r.counterexample]) {
    const confirmed = r.pickup.options[0].map(i => [i, w[i-1]]);
    assert.equal(run({ ...x, confirmed }, collect).status,
      w === r.witness ? 'CERTAIN' : 'IMPOSSIBLE');
  }
});
