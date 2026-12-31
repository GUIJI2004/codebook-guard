import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { summarize } from '../src/quality.mjs';

function fixture(file) {
  return readFileSync(new URL('../data/' + file, import.meta.url), 'utf8');
}

const csv = fixture('batch.csv');
const a = JSON.parse(fixture('factory-a.json'));
const b = JSON.parse(fixture('factory-b.json'));
const header = 'product_id,status\n';

test('identical bytes have different pass rates under the two codebooks', () => {
  assert.deepEqual(summarize(csv, a), { passed: 2, failed: 1, uninspected: 1, rate: 2 / 3 });
  assert.deepEqual(summarize(csv, b), { passed: 1, failed: 2, uninspected: 1, rate: 1 / 3 });
});

test('the codebook supplies the mapping independently of the factory label', () => {
  const swapped = { ...a, codes: b.codes };
  assert.deepEqual(summarize(csv, swapped), summarize(csv, b));
});

test('an entirely uninspected batch has no rate while an all-fail batch has zero', () => {
  assert.deepEqual(summarize(header + '001,9\n002,9', a), {
    passed: 0, failed: 0, uninspected: 2, rate: null,
  });
  assert.equal(summarize(header + '001,0', a).rate, 0);
  assert.equal(summarize(header + '001,1', a).rate, 1);
});

test('CRLF and an optional final newline preserve the summary', () => {
  const windows = csv.trimEnd().replaceAll('\n', '\r\n');
  for (const text of [windows, windows + '\r\n']) {
    assert.deepEqual(summarize(text, a), summarize(csv, a));
  }
});

test('invalid rows stop the batch and identify the offending line', () => {
  assert.throws(() => summarize(csv + '005,2\n', a), /Unknown status at line 6/);
  assert.throws(() => summarize(csv + '004,0\n', a), /Duplicate product ID at line 6/);
  for (const row of ['1,0', '0001,1', '010,', '012, 0', '001,"1"', '001,1,0', '001,01', '\n']) {
    assert.throws(() => summarize(header + row, a), /Invalid batch row at line 2/);
  }
});

test('empty batches and changed headers are rejected', () => {
  assert.throws(() => summarize(null, a), /Expected CSV text/);
  assert.throws(() => summarize(header, a), /no rows/);
  assert.throws(() => summarize('status,product_id\n1,001', a), /header/);
});

test('unsupported codebooks and incomplete or ambiguous mappings are rejected', () => {
  for (const book of [null, {}, { ...a, revision: 1 }, { ...a, factory: 'C' }, { ...a, field: 'id' }]) {
    assert.throws(() => summarize(csv, book), /codebook/);
  }
  for (const codes of [null, { 0: 'pass' }, { ...a.codes, 0: 'pass' }, { ...a.codes, 9: 'fail' },
    { ...a.codes, 0: 'unknown' }, { ...a.codes, 2: 'pass' }]) {
    assert.throws(() => summarize(csv, { ...a, codes }), /Invalid status mapping/);
  }
});
