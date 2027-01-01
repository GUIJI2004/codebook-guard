import assert from 'node:assert/strict';
import { writeFile, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

export async function compose(root, image, dir) {
  const cli = join(root, 'node_modules/@knolo/cli/bin/knolo.mjs');
  const invoke = (...args) => execFileSync(process.execPath, [cli, ...args],
    { cwd: root, timeout: 30000, encoding: 'utf8' });
  const input = join(dir, 'members.json');
  const out = join(dir, 'composition');
  const attestation = join(dir, 'cited.json');
  const members = ['A', 'B'].map(f => ({
    alias: 'factory-' + f.toLowerCase(), kind: 'v5-image', path: join(root, 'evidence', f, 'files.v5'),
  }));
  await writeFile(input, JSON.stringify({ format: 'composition-members-1', version: 1, members }));
  const create = invoke('compose', 'create', '--members', input, '--host', image, '--out', out);
  const verified = invoke('compose', 'verify', out, '--require-material');
  const cite = invoke('attest', 'create', '--composition', out, '--subject', 'composition',
    '--statement', 'cited', '--out', attestation);
  const checked = invoke('attest', 'verify', attestation, '--composition', out, '--content-only');
  assert.equal(verified.trim(), 'VERIFIED');
  assert.equal(checked.trim(), 'VERIFIED');
  const record = JSON.parse(await readFile(join(out, 'composition.json'), 'utf8'));
  const statement = JSON.parse(await readFile(attestation, 'utf8'));
  assert.equal(record.compositionRoot, create.split('\n')[0].trim());
  assert.equal(statement.attestationRoot, cite.trim());
  assert.equal(statement.statement, 'cited');
  assert.equal(statement.compositionRoot, record.compositionRoot);
  return { record, statement };
}
