import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { reconcile } from '../src/report.mjs';
import { seek } from '../src/witness.mjs';
import { inspect } from '../src/inspect.mjs';

const read = name => JSON.parse(readFileSync(new URL('../' + name + '.json', import.meta.url)));
const books = [read('data/factory-a'), read('data/factory-b')];
const dictionary = read('data/report-fields');
const example = name => read('reports/' + name);
const solve = x => reconcile(x, books, dictionary);
const run = name => solve(example(name));
const parse = text => inspect(Buffer.from(text), { books, dictionary });

test('inside both extrema, yet unreachable under the ledger', () => {
  const r = run('gap');
  assert.equal(r.status, 'IMPOSSIBLE');
  assert.equal(r.assignments, '3');
  assert.deepEqual(r.conflicts[0].rows, ['summary']);
  assert.ok([1, 2, 4].includes(r.review[0].exampleReadings[0].value));
  assert.equal(run('omitted').status, 'IMPOSSIBLE');
});

test('overlap needs all three claims, even though any two can hold together', () => {
  const r = run('overlap');
  assert.equal(r.supporting, '0');
  assert.equal(r.assignments, '6');
  assert.deepEqual(r.individual.map(x => x.supporting), ['4', '4', '4']);
  assert.equal(r.conflicts.length, 1);
  assert.deepEqual(r.conflicts[0].rows, ['dock', 'shift', 'sample']);
  assert.deepEqual(r.review.map(t => t.inspect), [['dock'], ['shift'], ['sample']]);
  for (const { omit, witness } of r.conflicts[0].relax) {
    for (const row of example('overlap').claims) {
      const count = row.lots.filter(i => witness[i - 1] === 'A').length;
      assert.equal(count === 1, row.id !== omit);
    }
  }
});

test('a supported report can still have a counterexample', () => {
  const r = run('possible');
  assert.equal(r.supporting, '1');
  assert.equal(r.witness, 'ABA');
  assert.ok(r.counterexample && r.counterexample !== r.witness);
  assert.deepEqual(r.review, []);
});

test('received field mapping determines the denominator and ties round upward', () => {
  assert.equal(run('certain').status, 'CERTAIN');
  assert.equal(run('wrong-field').status, 'IMPOSSIBLE');
  const alternate = structuredClone(dictionary);
  alternate.fields.SHARE = 'passed-over-inspected';
  assert.equal(reconcile(example('wrong-field'), books, alternate).status, 'CERTAIN');
  const input = example('wrong-field');
  input.ledger.lots = ['10000000'];
  input.claims[0].value = 13;
  assert.equal(solve(input).status, 'CERTAIN');
});

test('invalid claims, undefined yields and ambiguous JSON stay outside the model', () => {
  for (const f of [
    x => { x.ledger.pureLots = false; },
    x => { x.ledger.lots = ['999']; },
    x => { x.ledger.lots = ['10x']; },
    x => { x.ledger.lots = ['9', '1']; },
    x => { x.claims[1].id = x.claims[0].id; },
    x => { x.claims[0].field = 'toString'; },
    x => { x.claims[0].lots = [1, 1]; },
    x => { x.claims[0].lots = [0]; },
    x => { x.claims[0].value = -1; },
    x => { x.claims[0].extra = 0; },
    x => { x.ledger.lots = ['1'.repeat(4097)]; },
  ]) {
    const x = example('certain');
    f(x);
    assert.equal(parse(JSON.stringify(x)).status, 'INVALID');
  }
  const text = JSON.stringify(example('certain'));
  assert.equal(parse(text).status, 'CERTAIN');
  assert.match(parse(text.replace('"value":67', '"v\\u0061lue":5,"value":67')).reason, /Repeated/);
  for (const bad of ['67.000000000000001', '6.7e1', '9007199254740993']) {
    assert.equal(parse(text.replace('67', bad)).status, 'INVALID');
  }
  assert.equal(parse(Buffer.from([0xff])).status, 'INVALID');
  assert.equal(parse(' '.repeat(131073)).status, 'INVALID');
  assert.throws(() => inspect(Buffer.from(text), { books, dictionary: {} }), /Unsupported/);
});

test('128 equivalent lots retain multiplicity and a budget cutoff never means impossible', () => {
  const x = example('gap');
  x.ledger.lots = Array(128).fill('01');
  x.ledger.aCount = [0, 128];
  const r = solve(x);
  assert.equal(r.supporting, String(2n ** 128n));
  assert.equal(r.status, 'CERTAIN');
  assert.deepEqual(reconcile(x, books, dictionary, 1), { status: 'INDETERMINATE', reason: 'STATE_LIMIT' });
});

test('eight interleaved rows count independent choices and restore original lot order', () => {
  const x = example('gap');
  x.ledger.lots = Array(96).fill('1');
  x.ledger.aCount = [0, 96];
  x.claims = Array.from({ length: 8 }, (_, i) => ({
    id: 'r' + i, field: 'GOOD', value: 6, lots: Array.from({ length: 12 }, (_, j) => i + j * 8 + 1),
  }));
  const r = solve(x);
  assert.equal(r.supporting, String(924n ** 8n));
  for (const row of x.claims) assert.equal(row.lots.filter(i => r.witness[i - 1] === 'A').length, 6);
});

test('direct enumeration checks all satisfied subsets and minimum review options', () => {
  for (let n = 3; n <= 8; n++) {
    const x = example('gap');
    x.ledger.lots = Array(n).fill('1');
    x.ledger.aCount = [0, n];
    x.claims = Array.from({ length: n }, (_, i) => ({
      id: 'r' + i, field: 'GOOD', value: 1, lots: [1 + i, 1 + ((i + 1) % n)],
    }));
    const bad = Array.from({ length: 2 ** n }, (_, w) => x.claims.filter(row =>
      row.lots.filter(i => w & (1 << (i - 1))).length !== 1).map(row => row.id));
    const r = solve(x);
    assert.equal(r.supporting, String(bad.filter(b => b.length === 0).length));
    if (n % 2) {
      const cost = Math.min(...bad.map(b => b.length));
      assert.deepEqual(new Set(r.review.map(v => v.inspect.join())),
        new Set(bad.filter(b => b.length === cost).map(b => b.join())));
      assert.deepEqual(r.conflicts.map(c => c.rows), [x.claims.map(c => c.id)]);
    } else assert.deepEqual(r.conflicts, []);
  }
});

test('opposite witnesses survive an independent recount of all products', () => {
  const x = example('dense');
  assert.equal(solve(x).status, 'INDETERMINATE');
  const r = seek(x, books, dictionary);
  assert.equal(r.status, 'POSSIBLE');
  assert.equal(r.supporting, undefined);
  for (const [w, ok] of [[r.witness, true], [r.counterexample, false]]) {
    assert.equal(w.length, x.ledger.lots.length);
    assert.equal(w.split('A').length - 1, x.ledger.aCount[0]);
    assert.equal(x.claims.every(row =>
      row.lots.reduce((s, i) => s + (w[i - 1] === 'A' ? x.ledger.lots[i - 1].length : 0), 0)
      === row.value), ok);
  }
  assert.equal(seek(example('overlap'), books, dictionary).status, 'INDETERMINATE');
});
