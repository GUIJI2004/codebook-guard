import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decide } from '../src/desk.mjs';
import { collect } from '../src/trip.mjs';

const data = name => readFileSync(new URL('../data/' + name + '.json', import.meta.url));
const books = ['factory-a', 'factory-b'].map(file => JSON.parse(data(file)));
const pair = books.map(book => ({ book, evidence: { factory: book.factory } }));
const input = data('question');
const q = JSON.parse(input);

test('a partial return keeps original lot numbers and can change the next request', () => {
  const first = decide(pair, input, data('partial'));
  assert.deepEqual(first.supplied.oneTrip, [3]);
  assert.deepEqual(first.ifCountOffByOne.oneTrip, [2, 3]);
  const last = decide(pair, input, data('labels'));
  assert.deepEqual(last.supplied.oneTrip, []);
  assert.deepEqual(last.ifCountOffByOne.oneTrip, [1, 2]);
  assert.notEqual(last.returnSha256, first.returnSha256);
  assert.equal(last.ledgerSha256, first.ledgerSha256);
  assert.deepEqual(last.evidence, first.evidence);
  assert.equal(last.source, 'originals');
  assert.equal(decide(pair, input, data('copy')).supplied.action, 'CHECK_ORIGINALS');
});

test('a return is bound to the exact ledger, even when whitespace is the only change', () => {
  assert.throws(() => decide(pair, Buffer.concat([input, Buffer.from(' ')]), data('labels')), /Wrong ledger/);
  assert.throws(() => decide(pair, input, Buffer.from('null')));
  assert.throws(() => decide(pair, input, Buffer.from([0xff])));
});

test('ambiguous sender declarations and repeated count fields are rejected', () => {
  const sheet = data('labels').toString().replace('{', '{"sour\\u0063e":"copy",');
  assert.throws(() => decide(pair, input, Buffer.from(sheet)), /Duplicate/);
  const ledger = input.toString().replace('{', '{"aCount":[0,3],');
  assert.throws(() => decide(pair, Buffer.from(ledger)), /Duplicate/);
});

test('exact requests above 18 lots, including entirely uninspected lots', () => {
  const lots = ['1', ...Array(127).fill('9')];
  assert.deepEqual(collect({ ...q, lots }, books), [1]);
  assert.deepEqual(collect({ ...q, lots }, books, [[2, 'A']]), []);
  assert.deepEqual(collect({ ...q, lots, aCount: [0, 128] }, books), [1]);
  const all = Array(128).fill('1111');
  assert.equal(collect({ ...q, lots: all, aCount: [0, 128] }, books).length, 128);
});

test('work limits never turn an unresolved case into an empty list', () => {
  const lots = Array(129).fill('1');
  const ledger = { ...q, lots, aCount: [0, 129] };
  const result = decide(pair, Buffer.from(JSON.stringify(ledger))).supplied;
  assert.equal(result.oneTrip, null);
  assert.equal(result.result.label, 'ASK');
  assert.ok(result.question);
  assert.equal(collect(ledger, books, [[1, 'B']]).length, 128);
  assert.deepEqual(collect({ ...ledger, aCount: [129, 129] }, books), []);
  const long = n => collect({ ...q, lots: ['1'.repeat(n)], aCount: [0, 1] }, books);
  assert.deepEqual(long(4096), [1]);
  assert.equal(long(4097), null);
});
