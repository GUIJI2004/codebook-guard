import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildCard, exportSearch, retrieve } from '../src/build.mjs';
import { replayCard } from '../src/replay.mjs';
import { reviewOrders } from '../src/history.mjs';

const root = resolve(import.meta.dirname, '..');
const history = join(root, 'history');
const options = new Set(process.argv.slice(2));
assert([...options].every(x => ['--json', '--rebuild'].includes(x)), 'Use --json or --rebuild');
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const register = await read(join(history, 'register.json'));
const orders = await read(join(history, 'orders.json'));
const batch = await readFile(join(root, 'data', 'batch.csv'));
assert.equal(createHash('sha256').update(batch).digest('hex'), register.batchSha256);
const [header, ...rows] = new TextDecoder('utf-8', { fatal: true }).decode(batch)
  .trimEnd().split(/\r?\n/);
assert.equal(header, 'product_id,status');
assert(rows.length && rows.every(s => /^\d{3},[019]$/.test(s)));
assert.equal(new Set(rows.map(s => s.slice(0, 3))).size, rows.length);
const statuses = rows.map(s => s.at(-1));
await mkdir(join(root, '.local'), { recursive: true });
const run = await mkdtemp(join(root, '.local', 'history-'));
const query = 'inspection status';

async function rebuild(dir, revision, pin) {
  const scratch = join(run, 'build-' + revision);
  const text = await readFile(join(dir, 'codebook.txt'), 'utf8');
  const pack = await buildCard(scratch, text);
  assert.equal(pack.sha256, pin.sha256);
  assert.equal(pack.stateRoot, pin.stateRoot);
  const { search } = await retrieve(pack.configPath, query);
  const { output } = await exportSearch(scratch, pack, search.hits[0], query);
  for (const name of ['files.v5', 'policy.json']) {
    assert.deepEqual(await readFile(join(output, name)), await readFile(join(dir, name)));
  }
}

async function load(revision) {
  const dir = revision === '1' ? join(root, 'evidence', 'A') : join(history, 'A' + revision);
  const pin = register.pins[revision];
  try {
    for (const file of ['files.v5', 'policy.json', 'receipt.json', 'verify.json', 'cite.json']) {
      await readFile(join(dir, file));
    }
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const { book, evidence } = await replayCard(root, dir, pin, query,
    'Inspection status codebook', join(run, 'audit-' + revision));
  assert.equal(book.factory, register.factory);
  assert.equal(book.revision, revision);
  assert.equal(book.field, 'status');
  assert.deepEqual([book.codes['0'], book.codes['1']].sort(), ['fail', 'pass']);
  assert.equal(book.codes['9'], 'uninspected');
  if (options.has('--rebuild') && revision !== '1') await rebuild(dir, revision, pin);
  return {
    passed: statuses.filter(s => book.codes[s] === 'pass').length,
    receipt: evidence.receiptId, objectId: evidence.objectId, stateRoot: pin.stateRoot,
  };
}

const review = await reviewOrders(register, orders, load);
if (options.has('--json')) console.log(JSON.stringify(review, null, 2));
else {
  const show = result => result.state === 'COUNT' ? String(result.passed) : result.state;
  console.log('Order    Passes then -> at notice ' + review.through + '   Action');
  for (const { order, before, after, action } of review.results) {
    console.log(order, (show(before) + ' -> ' + show(after)).padEnd(26), action);
  }
  for (const [version, card] of Object.entries(review.cards)) {
    console.log('A' + version, card.receipt, card.stateRoot);
  }
}
if (review.results.some(x => ['RESTORE_ORIGINAL', 'CHECK_RECORD', 'NEED_ARCHIVE'].includes(x.action))) {
  process.exitCode = 2;
}
