import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildCard, retrieve, exportSearch } from '../src/build.mjs';
import { compose } from '../src/composition.mjs';

const root = resolve(import.meta.dirname, '..');
const tmp = join(root, '.local');
await mkdir(tmp, { recursive: true });
const run = await mkdtemp(join(tmp, 'report-'));
const dict = JSON.parse(await readFile(join(root, 'data/report-fields.json'), 'utf8'));
const query = 'receiving report';
const pack = await buildCard(run, 'Receiving report fields\n' + JSON.stringify(dict, null, 2) + '\n');
const { search, chunk } = await retrieve(pack.configPath, query);
assert.equal(chunk.content.split('\n\n').slice(1).join('\n\n'), pack.card.trimEnd());
const { output } = await exportSearch(run, pack, search.hits[0], query);
const { record, statement } = await compose(root, join(output, 'files.v5'), run);
for (const name of ['files.v5', 'policy.json']) {
  assert.deepEqual(await readFile(join(output, name)), await readFile(join(root, 'report', name)));
}
const archived = async name => JSON.parse(await readFile(join(root, 'report', name), 'utf8'));
assert.deepEqual(record, await archived('composition.json'));
assert.deepEqual(statement, await archived('cited.json'));
assert.deepEqual(await archived('pin.json'), {
  sha256: pack.sha256, stateRoot: pack.stateRoot,
  compositionRoot: record.compositionRoot, attestationRoot: statement.attestationRoot,
});
console.log('Report dictionary rebuilt and replayed. Both source images cited.');
