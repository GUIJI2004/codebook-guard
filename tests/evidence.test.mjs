import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const root = resolve(import.meta.dirname, '..');
const read = (...parts) => readFileSync(join(root, ...parts));
const json = (...parts) => JSON.parse(read(...parts));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = json('data', 'manifest.json');
const readme = read('README.md').toString();

function run(action, factory, imageFactory) {
  const result = spawnSync(process.execPath, [
    join(root, 'node_modules/@knolo/cli/bin/knolo.mjs'), 'receipt', action,
    join(root, 'evidence', factory, 'receipt.json'),
    '--pack', join(root, 'evidence', imageFactory, 'files.v5'),
  ], { cwd: root, encoding: 'utf8', timeout: 30000 });
  if (result.error) throw result.error;
  return result;
}

test('the archive covers exactly the two declared factories', () => {
  assert.deepEqual(readdirSync(join(root, 'evidence')).sort(), ['A', 'B']);
  assert.deepEqual(manifest.deliveries.map(d => d.factory).sort(), ['A', 'B']);
  assert.equal(sha(read('data', 'batch.csv')), manifest.batchSha256);
});

for (const factory of ['A', 'B']) {
  test(factory + ' has a complete, redacted, replayable archive', () => {
    const dir = join('evidence', factory);
    assert.deepEqual(readdirSync(join(root, dir)).sort(),
      ['cite.json', 'files.v5', 'policy.json', 'receipt.json', 'verify.json']);
    const pin = manifest.deliveries.find(d => d.factory === factory);
    const expected = { byteSha256: pin.sha256, stateRoot: pin.stateRoot };
    const section = readme.split('### Factory ' + factory + '\n')[1]?.split('\n##')[0];
    assert.ok(section?.includes(pin.sha256) && section.includes(pin.stateRoot),
      'README must identify the correct factory pin');
    assert.equal(sha(read(dir, 'files.v5')), pin.sha256);
    const raw = read(dir, 'receipt.json');
    const bundle = JSON.parse(raw);
    assert.deepEqual(bundle.pack, expected);
    assert.deepEqual(bundle.policy, json(dir, 'policy.json'));
    assert.equal(bundle.redacted.caller, true);
    assert.equal(Object.hasOwn(bundle.receipt, 'caller'), false);
    assert.equal(bundle.receipt.query, 'inspection status');

    const verified = run('verify', factory, factory);
    assert.equal(verified.status, 0, verified.stderr);
    const output = JSON.parse(verified.stdout);
    assert.deepEqual(output, json(dir, 'verify.json'));
    assert.equal(output.ok, true);
    assert.equal(output.redactedCaller, true);
    assert.equal(output.integrity, 'record-and-replay');
    assert.equal(output.decision, 'allow');
    assert.equal(output.receiptId, bundle.receipt.receiptId);

    const cited = run('cite', factory, factory);
    assert.equal(cited.status, 0, cited.stderr);
    const citation = JSON.parse(cited.stdout);
    assert.deepEqual(citation, json(dir, 'cite.json'));
    assert.equal(citation.version, 'knolo-verified-answer-v1');
    assert.equal(citation.bundleSha256, 'sha256-' + sha(raw));
    assert.deepEqual(citation.pack, expected);
  });

  test(factory + ' receipt cannot be verified or cited with the other image', () => {
    const other = factory === 'A' ? 'B' : 'A';
    for (const action of ['verify', 'cite']) {
      const result = run(action, factory, other);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /pack byte digest mismatch/i);
      if (action === 'cite') assert.equal(result.stdout.trim(), '');
    }
  });
}
