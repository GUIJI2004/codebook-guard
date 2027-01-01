import assert from 'node:assert/strict';
import { readFile, mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { compose } from './composition.mjs';
import { replay, replayCard } from './replay.mjs';

// Recreate the composition from actual image bytes. Check aliases against
// the receiving manifest separately: a valid composition can cite other data.
export async function receiveReports(root) {
  const pair = await replay(root);
  const archive = join(root, 'report');
  const load = async name => JSON.parse(await readFile(join(archive, name), 'utf8'));
  const pin = await load('pin.json');
  const run = await mkdtemp(join(root, '.local', 'fields-'));
  const card = await replayCard(root, archive, pin, 'receiving report',
    'Receiving report fields', join(run, 'fields'));
  const { record, statement } = await compose(root, join(archive, 'files.v5'), run);
  assert.deepEqual(record, await load('composition.json'));
  assert.deepEqual(statement, await load('cited.json'));
  assert.equal(statement.attestationRoot, pin.attestationRoot);
  assert.equal(record.compositionRoot, pin.compositionRoot);
  assert.equal(record.host.stateRoot, pin.stateRoot);
  assert.equal(record.members.length, 2);
  for (const { book, evidence } of pair) {
    const alias = 'factory-' + book.factory.toLowerCase();
    const member = record.members.find(m => m.alias === alias);
    assert.ok(member && member.role === 'dependency');
    assert.equal(member.stateRoot, evidence.citation.pack.stateRoot);
    assert.equal(member.sha256, 'sha256-' + evidence.citation.pack.byteSha256);
    assert.equal(card.book.codebooks[book.factory], book.revision);
  }
  return {
    books: pair.map(x => x.book), dictionary: card.book,
    evidence: { factories: pair.map(x => x.evidence), dictionary: card.evidence, composition: statement },
  };
}
