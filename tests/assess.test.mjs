import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { assess } from '../src/assess.mjs';

const load = name => readFileSync(new URL('../data/' + name, import.meta.url));
const manifest = JSON.parse(load('manifest.json'));
const batch = load('batch.csv');
const book = JSON.parse(load('factory-a.json'));
const { sha256, stateRoot } = manifest.deliveries[0];
// Unit test doubles only. npm run verify exercises the real CLI and MCP.
const verification = {
  ok: true, integrity: 'record-and-replay', decision: 'allow', byteSha256: sha256, stateRoot,
};
const evidence = { verification, book };

test('requires a unique delivery and identical batch bytes', () => {
  assert.throws(() => assess(batch, manifest, 'C', evidence), /ambiguous factory/);
  const duplicate = { ...manifest, deliveries: [...manifest.deliveries, manifest.deliveries[0]] };
  assert.throws(() => assess(batch, duplicate, 'A', evidence), /ambiguous factory/);
  assert.throws(() => assess(Buffer.concat([batch, batch]), manifest, 'A', evidence), /Batch bytes/);
});

test('requires successful verification, replay and authorization', () => {
  for (const change of [{ok: false}, {decision: 'deny'}, {integrity: 'record'}]) {
    assert.throws(() => assess(batch, manifest, 'A', {
      book, verification: { ...verification, ...change },
    }), /replayed search/);
  }
});

test('checks both pin components and the codebook metadata', () => {
  for (const change of [{byteSha256: 'other'}, {stateRoot: 'other'}]) {
    assert.throws(() => assess(batch, manifest, 'A', {
      book, verification: { ...verification, ...change },
    }), /pin mismatch/);
  }
  for (const change of [{factory: 'B'}, {revision: '2'}]) {
    assert.throws(() => assess(batch, manifest, 'A', {
      verification, book: { ...book, ...change },
    }), /factory or revision mismatch/);
  }
});
