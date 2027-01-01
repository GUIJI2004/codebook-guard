import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildCard, retrieve, exportSearch } from '../src/build.mjs';

import { assess } from '../src/assess.mjs';
import { solve } from '../src/bounds.mjs';

const root = resolve(import.meta.dirname, '..');
const read = file => readFile(file, 'utf8');
const query = 'inspection status';

async function build(factory, dir) {
  const book = JSON.parse(await read(join(root, 'data', 'factory-' + factory.toLowerCase() + '.json')));
  const card = 'Inspection status codebook\n' + JSON.stringify(book, null, 2) + '\n';
  return buildCard(dir, card);
}

async function verify(factory, dir) {
  const pack = await build(factory, dir);
  const { search, chunk } = await retrieve(pack.configPath, query);
  const hit = search.hits[0];
  assert.equal(hit.match, 'all');
  assert.equal(hit.stateRoot, pack.stateRoot);
  assert.equal(chunk.stateRoot, pack.stateRoot);
  assert.equal(chunk.objectId, hit.objectId);
  assert.equal(chunk.imageId, hit.imageId);
  const card = chunk.content.split('\n\n').slice(1).join('\n\n');
  assert.equal(card, pack.card.trimEnd(), 'Incomplete or different codebook');
  const book = JSON.parse(card.slice(card.indexOf('\n') + 1));

  const { verification, output } = await exportSearch(dir, pack, hit, query);
  for (const name of ['files.v5', 'policy.json']) {
    const archived = await readFile(join(root, 'evidence', factory, name));
    const rebuilt = await readFile(join(output, name));
    assert.ok(rebuilt.equals(archived), factory + ': rebuilt ' + name + ' differs from archive');
  }
  console.log(factory + ' | search replayed and cited | ' + hit.receiptId);
  return { verification, book };
}

if (process.argv.length > 3) throw new Error('Usage: node scripts/verify.mjs [ledger.json]');
const ledger = JSON.parse(await read(process.argv[2] ?? join(root, 'data/receiving.json')));
const manifest = JSON.parse(await read(join(root, 'data/manifest.json')));
const batch = await readFile(join(root, 'data/batch.csv'));
await mkdir(join(root, '.local'), { recursive: true });
const run = await mkdtemp(join(root, '.local', 'run-'));
const a = await verify('A', join(run, 'A'));
const b = await verify('B', join(run, 'B'));
for (const [factory, correct, swapped, passed] of [['A', a, b, 2], ['B', b, a, 1]]) {
  const result = assess(batch, manifest, factory, correct);
  assert.deepEqual(result, { passed, failed: 3 - passed, uninspected: 1, rate: passed / 3 });
  assert.throws(() => assess(batch, manifest, factory, swapped), /Codebook pin mismatch/);
  console.log(factory + ' | ' + result.passed + '/3 passed | swapped codebook rejected');
}
// Use only the two cards retrieved and pinned above. The new ledger is
// supplied by the receiver and is outside the scope of the search receipts.
const books = [a.book, b.book];
const result = solve(ledger.lots, ledger.aCount, books, ledger);
const unrestricted = solve(ledger.lots, [0, ledger.lots.length], books, ledger);
console.log('At least 75% of inspected products passing?');
console.log(JSON.stringify({ unrestricted, withLedger: result }, null, 2));
console.log('Local artifacts: ' + run);
